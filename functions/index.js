/* ============================================================================
   AI SkillHub — Cloud Functions (Firebase Functions v2, Node 20, ESM)

   Every money movement lives here, server-side, inside Firestore transactions:
     activateCode      → signup with access code, credits L1 + L2 + bonuses
     generateCodes     → seller creates one-time codes
     submitUpgrade     → member submits UTR for a plan upgrade
     requestWithdrawal → member requests a UPI payout
     adminAction       → admin approvals, payouts, codes, users, settings

   Deploy:  firebase deploy --only functions
   (See SETUP.md. Region is asia-south1 — keep it in sync with config.js.)
   ========================================================================== */

import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { setGlobalOptions } from 'firebase-functions/v2';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as domain from './domain.js';

initializeApp();
const db = getFirestore();
setGlobalOptions({ region: 'asia-south1', maxInstances: 10 });

const nowIso = () => new Date().toISOString();
const digits = (v) => String(v || '').replace(/\D/g, '');
const rupees = (n) => Math.round(Number(n) || 0);
const settingsRef = db.doc('settings/app');
const S = (path) => db.doc(path);

async function getSettings() {
  const snap = await settingsRef.get();
  return snap.exists ? snap.data() : {};
}
async function getUser(uid) {
  const snap = await S(`users/${uid}`).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}
async function requireUser(request) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Please log in first.');
  const user = await getUser(request.auth.uid);
  if (!user) throw new HttpsError('not-found', 'Account not found. Please activate with an access code.');
  if (user.status === 'blocked') throw new HttpsError('permission-denied', 'This account is blocked. Contact support.');
  return user;
}
async function requireAdmin(request) {
  const user = await requireUser(request);
  if (user.role !== 'admin') throw new HttpsError('permission-denied', 'Admin access only.');
  return user;
}

/** Ledger entry doc ref + data (write happens inside a transaction/batch). */
function ledgerEntry(userId, type, amount, label, ref) {
  return {
    ref: db.collection('ledger').doc(),
    data: { userId, type, amount: rupees(amount), label, ref: ref || null, at: nowIso() },
  };
}

/** Writes a ledger entry with the wallet balance *after* the credit was applied. */
function creditWrites(tx, userId, amount, type, label, ref, balanceAfter) {
  const entry = ledgerEntry(userId, type, amount, label, ref);
  entry.data.balanceAfter = rupees(balanceAfter);
  tx.set(entry.ref, entry.data);
}

/* ============================================================== ACTIVATION */

export const activateCode = onCall(async (request) => {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Please log in first.');
  const uid = request.auth.uid;
  const email = String(request.auth.token.email || '').toLowerCase();
  const codeId = domain.normalizeCode(request.data?.code);
  const name = String(request.data?.name || '').trim();
  const phone = digits(request.data?.mobile);
  const utr = String(request.data?.utr || '').trim().slice(0, 32) || null;

  if (!/^AI[123]-[A-Z0-9]{5}$/.test(codeId)) throw new HttpsError('invalid-argument', 'That access code is not valid. Check for typos.');
  if (name.length < 2) throw new HttpsError('invalid-argument', 'Please enter your full name.');
  if (phone.length !== 10) throw new HttpsError('invalid-argument', 'Enter a valid 10-digit mobile number.');
  if (!email) throw new HttpsError('invalid-argument', 'Your account needs an email address.');

  const at = nowIso();

  const result = await db.runTransaction(async (tx) => {
    const codeRef = S(`codes/${codeId}`);
    const buyerRef = S(`users/${uid}`);
    const mobileRef = S(`mobiles/${phone}`);
    const settingsSnap = await tx.get(settingsRef);
    const settings = settingsSnap.exists ? settingsSnap.data() : {};
    const codeSnap = await tx.get(codeRef);
    const buyerSnap = await tx.get(buyerRef);
    const mobileSnap = await tx.get(mobileRef);

    if (!codeSnap.exists) throw new HttpsError('not-found', 'That access code does not exist. Check for typos.');
    const code = codeSnap.data();
    if (code.isUsed) throw new HttpsError('failed-precondition', 'This access code has already been used.');
    if (buyerSnap.exists) throw new HttpsError('already-exists', 'This account is already activated.');
    if (mobileSnap.exists) throw new HttpsError('already-exists', 'An account with this mobile number already exists.');

    // Resolve seller + upline (reads only, before any write)
    let sellerRef = null;
    let seller = null;
    let uplineRef = null;
    let upline = null;
    if (code.ownerId) {
      sellerRef = S(`users/${code.ownerId}`);
      const ss = await tx.get(sellerRef);
      if (ss.exists) {
        seller = ss.data();
        if (seller.referredBy) {
          uplineRef = S(`users/${seller.referredBy}`);
          const us = await tx.get(uplineRef);
          if (us.exists) upline = us.data();
        }
      }
    }

    const split = domain.commissionForSale({
      sellerPlan: seller ? seller.plan : null,
      soldPlan: code.plan,
      hasUpline: Boolean(upline),
    });

    const adminEmails = (settings.adminEmails || []).map((e) => String(e).toLowerCase());
    const saleRef = db.collection('sales').doc();

    const userDoc = {
      name,
      email,
      mobile: phone,
      plan: code.plan,
      role: adminEmails.includes(email) ? 'admin' : 'user',
      status: 'active',
      referredBy: seller ? code.ownerId : null,
      referredByCode: code.code,
      joinedAt: at,
      wallet: { available: 0, pending: 0, lifetimeEarned: 0 },
      counters: { monthKey: domain.monthKey(), salesThisMonth: 0, salesTotal: 0, firstSaleAt: null },
      bonuses: {},
    };

    // ---- writes ----
    tx.create(buyerRef, userDoc);
    tx.set(mobileRef, { email, uid });
    tx.update(codeRef, { isUsed: true, usedBy: uid, usedAt: at });
    tx.set(saleRef, {
      code: code.code,
      plan: code.plan,
      price: split.price,
      buyerId: uid,
      buyerName: name,
      sellerId: seller ? code.ownerId : null,
      sellerName: seller ? (seller.name || '') : 'Admin (direct)',
      sellerPlan: seller ? seller.plan : null,
      uplineId: upline ? seller.referredBy : null,
      l1: split.l1,
      l2: split.l2,
      adminNet: split.adminNet,
      utr,
      at,
    });

    if (seller && sellerRef) {
      const wallet = { ...(seller.wallet || { available: 0, pending: 0, lifetimeEarned: 0 }) };
      wallet.available = rupees(wallet.available + split.l1);
      wallet.lifetimeEarned = rupees(wallet.lifetimeEarned + split.l1);
      creditWrites(tx, sellerRef.id, split.l1, 'commission_l1', `Direct sale · ${domain.plan(code.plan).name}`, saleRef.id, wallet.available);

      const counters = { ...(seller.counters || {}) };
      const mk = domain.monthKey();
      if (counters.monthKey !== mk) { counters.monthKey = mk; counters.salesThisMonth = 0; }
      counters.salesThisMonth = (counters.salesThisMonth || 0) + 1;
      counters.salesTotal = (counters.salesTotal || 0) + 1;
      if (!counters.firstSaleAt) counters.firstSaleAt = at;

      const bonuses = { ...(seller.bonuses || {}) };
      bonuses[mk] = [...(bonuses[mk] || [])];
      const awards = domain.bonusAwards({
        planId: seller.plan,
        salesThisMonth: counters.salesThisMonth,
        salesTotal: counters.salesTotal,
        daysSinceJoin: domain.daysBetween(seller.joinedAt, at),
      });
      for (const award of awards) {
        bonuses[mk].push(award.label);
        wallet.available = rupees(wallet.available + award.amount);
        wallet.lifetimeEarned = rupees(wallet.lifetimeEarned + award.amount);
        creditWrites(tx, sellerRef.id, award.amount, 'bonus', award.label, saleRef.id, wallet.available);
      }
      tx.update(sellerRef, { wallet, counters, bonuses });

      if (split.l2 && upline && uplineRef) {
        const uw = { ...(upline.wallet || { available: 0, pending: 0, lifetimeEarned: 0 }) };
        uw.available = rupees(uw.available + split.l2);
        uw.lifetimeEarned = rupees(uw.lifetimeEarned + split.l2);
        creditWrites(tx, uplineRef.id, split.l2, 'commission_l2', `Passive · ${seller.name || 'member'}`, saleRef.id, uw.available);
        tx.update(uplineRef, { wallet: uw });
      }
    }

    return { user: { id: uid, ...userDoc }, split };
  });

  return result;
});

/* ============================================================ ACCESS CODES */

export const generateCodes = onCall(async (request) => {
  const user = await requireUser(request);
  const planId = String(request.data?.planId || '');
  const count = Math.max(1, Math.min(domain.LIMITS.maxCodesPerRequest, Number(request.data?.qty) || 1));
  if (!domain.PLANS[planId]) throw new HttpsError('invalid-argument', 'Unknown package.');

  const settings = await getSettings();
  const limit = Number(settings.maxUnusedCodes) || domain.LIMITS.maxUnusedCodes;
  const unused = await db.collection('codes').where('ownerId', '==', user.id).where('isUsed', '==', false).get();
  if (unused.size + count > limit) {
    throw new HttpsError('resource-exhausted', `You can hold ${limit} unused codes at a time. You have ${unused.size}.`);
  }

  const created = [];
  for (let i = 0; i < count; i += 1) {
    let code = null;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const candidate = domain.newAccessCode(planId);
      // eslint-disable-next-line no-await-in-loop
      const existing = await S(`codes/${candidate}`).get();
      if (!existing.exists) { code = candidate; break; }
    }
    if (!code) throw new HttpsError('internal', 'Could not generate a unique code, please try again.');
    const doc = {
      code, plan: planId, ownerId: user.id, ownerName: user.name,
      isUsed: false, usedBy: null, usedAt: null, createdAt: nowIso(),
    };
    // eslint-disable-next-line no-await-in-loop
    await S(`codes/${code}`).set(doc);
    created.push({ id: code, ...doc });
  }
  return { codes: created };
});

/* ================================================================ UPGRADES */

export const submitUpgrade = onCall(async (request) => {
  const user = await requireUser(request);
  const targetPlan = String(request.data?.targetPlan || '');
  const utr = String(request.data?.utr || '').trim().slice(0, 32);
  if (!domain.PLANS[targetPlan]) throw new HttpsError('invalid-argument', 'Unknown package.');
  const amount = domain.upgradeCost(user.plan, targetPlan);
  if (!amount) throw new HttpsError('failed-precondition', 'That is not an upgrade from your current plan.');
  if (digits(utr).length < 6) throw new HttpsError('invalid-argument', 'Enter a valid UTR / reference number from your UPI app.');

  const pending = await db.collection('payments').where('userId', '==', user.id).where('status', '==', 'pending').limit(1).get();
  if (!pending.empty) throw new HttpsError('already-exists', 'You already have a payment awaiting verification.');

  const payment = {
    userId: user.id, userName: user.name, kind: 'upgrade',
    fromPlan: user.plan, toPlan: targetPlan, amount, utr,
    status: 'pending', at: nowIso(), processedAt: null,
  };
  const ref = await db.collection('payments').add(payment);
  return { payment: { id: ref.id, ...payment } };
});

/* ============================================================= WITHDRAWALS */

export const requestWithdrawal = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Please log in first.');
  const upiId = String(request.data?.upiId || '').trim();
  const amount = rupees(request.data?.amount);
  if (!/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) throw new HttpsError('invalid-argument', 'Enter a valid UPI ID (e.g. name@okaxis).');

  const withdrawal = await db.runTransaction(async (tx) => {
    const userRef = S(`users/${uid}`);
    const snap = await tx.get(userRef);
    if (!snap.exists) throw new HttpsError('not-found', 'Account not found.');
    const user = snap.data();
    if (user.status === 'blocked') throw new HttpsError('permission-denied', 'This account is blocked.');
    const terms = domain.withdrawalTerms(user.plan, amount);
    const wallet = { ...(user.wallet || { available: 0, pending: 0, lifetimeEarned: 0 }) };
    if (amount < terms.min) throw new HttpsError('failed-precondition', `Minimum withdrawal on your plan is ₹${terms.min}.`);
    if (amount > wallet.available) throw new HttpsError('failed-precondition', 'Amount is more than your available balance.');

    const ref = db.collection('withdrawals').doc();
    const w = {
      userId: uid, userName: user.name, plan: user.plan,
      amount, feePct: terms.feePct, fee: terms.fee, net: terms.net,
      upiId, status: 'pending', requestedAt: nowIso(), processedAt: null, ref: null,
    };
    wallet.available = rupees(wallet.available - amount);
    wallet.pending = rupees(wallet.pending + amount);
    const entry = ledgerEntry(uid, 'withdrawal_hold', -amount, `Withdrawal requested (₹${terms.net} payout)`, ref.id);
    entry.data.balanceAfter = wallet.available;
    tx.update(userRef, { wallet });
    tx.set(ref, w);
    tx.set(entry.ref, entry.data);
    return { id: ref.id, ...w };
  });

  return { withdrawal };
});

/* ================================================================== ADMIN */

export const adminAction = onCall(async (request) => {
  const admin = await requireAdmin(request);
  const { action } = request.data || {};
  const p = request.data || {};

  const pushLedger = (userId, type, amount, label, ref, balanceAfter) => {
    const e = ledgerEntry(userId, type, amount, label, ref);
    e.data.balanceAfter = balanceAfter;
    return e;
  };

  switch (action) {
    case 'stats': {
      const [salesSnap, ledgerSnap, wdSnap, paySnap, usersSnap] = await Promise.all([
        db.collection('sales').get(), db.collection('ledger').get(), db.collection('withdrawals').get(),
        db.collection('payments').get(), db.collection('users').get(),
      ]);
      const sales = salesSnap.docs.map((d) => d.data());
      const ledger = ledgerSnap.docs.map((d) => d.data());
      const withdrawals = wdSnap.docs.map((d) => d.data());
      const payments = paySnap.docs.map((d) => d.data());
      const users = usersSnap.docs.map((d) => d.data());
      const codesSnap = await db.collection('codes').get();
      const codes = codesSnap.docs.map((d) => d.data());

      const grossRevenue = sales.reduce((n, s) => n + (s.price || 0), 0)
        + payments.filter((x) => x.status === 'approved').reduce((n, x) => n + (x.amount || 0), 0);
      const commissionPaid = ledger.filter((l) => l.type === 'commission_l1' || l.type === 'commission_l2').reduce((n, l) => n + (l.amount || 0), 0);
      const bonusesPaid = ledger.filter((l) => l.type === 'bonus').reduce((n, l) => n + (l.amount || 0), 0);
      const cashOut = withdrawals.filter((w) => w.status === 'paid').reduce((n, w) => n + (w.net || 0), 0);
      const liability = users.reduce((n, u) => n + (u.wallet?.available || 0) + (u.wallet?.pending || 0), 0);
      const byPlan = { P1: 0, P2: 0, P3: 0 };
      for (const u of users) byPlan[u.plan] = (byPlan[u.plan] || 0) + 1;

      return {
        stats: {
          grossRevenue, commissionPaid, bonusesPaid, cashOut, liability,
          adminNet: grossRevenue - commissionPaid - bonusesPaid,
          users: users.length,
          sellers: users.filter((u) => (u.counters?.salesTotal || 0) > 0).length,
          sales: sales.length,
          codesIssued: codes.length,
          codesUnused: codes.filter((c) => !c.isUsed).length,
          pendingPayments: payments.filter((x) => x.status === 'pending').length,
          pendingWithdrawals: withdrawals.filter((w) => w.status === 'pending').length,
          byPlan,
        },
      };
    }

    case 'users': {
      const [uSnap, sSnap] = await Promise.all([db.collection('users').get(), db.collection('sales').get()]);
      const users = uSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const sales = sSnap.docs.map((d) => d.data());
      return {
        users: users
          .map((u) => ({
            ...u,
            salesCount: sales.filter((s) => s.sellerId === u.id).length,
            referrals: users.filter((x) => x.referredBy === u.id).length,
          }))
          .sort((a, b) => String(b.joinedAt).localeCompare(String(a.joinedAt))),
      };
    }

    case 'payments': {
      const snap = await db.collection('payments').get();
      return { payments: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.at).localeCompare(String(a.at))) };
    }

    case 'approvePayment': {
      const payment = await db.runTransaction(async (tx) => {
        const payRef = S(`payments/${p.id}`);
        const paySnap = await tx.get(payRef);
        if (!paySnap.exists) throw new HttpsError('not-found', 'Payment not found.');
        const pay = paySnap.data();
        if (pay.status !== 'pending') throw new HttpsError('failed-precondition', 'Payment already processed.');
        const userRef = S(`users/${pay.userId}`);
        const userSnap = await tx.get(userRef);
        const processedAt = nowIso();
        tx.update(payRef, { status: 'approved', processedAt, processedBy: admin.id });
        if (userSnap.exists && pay.kind === 'upgrade') {
          const u = userSnap.data();
          if (u.plan === pay.fromPlan) tx.update(userRef, { plan: pay.toPlan, upgradedAt: processedAt });
        }
        return { id: p.id, ...pay, status: 'approved', processedAt };
      });
      return { payment };
    }

    case 'rejectPayment': {
      const pay = await db.runTransaction(async (tx) => {
        const payRef = S(`payments/${p.id}`);
        const snap = await tx.get(payRef);
        if (!snap.exists) throw new HttpsError('not-found', 'Payment not found.');
        const d = snap.data();
        if (d.status !== 'pending') throw new HttpsError('failed-precondition', 'Payment already processed.');
        const processedAt = nowIso();
        const reason = String(p.reason || 'Not verified').slice(0, 200);
        tx.update(payRef, { status: 'rejected', reason, processedAt });
        return { id: p.id, ...d, status: 'rejected', reason, processedAt };
      });
      return { payment: pay };
    }

    case 'withdrawals': {
      const snap = await db.collection('withdrawals').get();
      return { withdrawals: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.requestedAt).localeCompare(String(a.requestedAt))) };
    }

    case 'markWithdrawalPaid': {
      const ref = String(p.ref || '').trim().slice(0, 64) || null;
      const withdrawal = await db.runTransaction(async (tx) => {
        const wRef = S(`withdrawals/${p.id}`);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists) throw new HttpsError('not-found', 'Withdrawal not found.');
        const w = wSnap.data();
        if (w.status !== 'pending') throw new HttpsError('failed-precondition', 'Already processed.');
        const userRef = S(`users/${w.userId}`);
        const userSnap = await tx.get(userRef);
        const processedAt = nowIso();
        tx.update(wRef, { status: 'paid', ref, processedAt, processedBy: admin.id });
        if (userSnap.exists) {
          const wallet = { ...(userSnap.data().wallet || { available: 0, pending: 0, lifetimeEarned: 0 }) };
          wallet.pending = rupees(Math.max(0, (wallet.pending || 0) - w.amount));
          tx.update(userRef, { wallet });
          const e = pushLedger(w.userId, 'withdrawal_paid', 0, `Withdrawal paid · ₹${w.net} sent to ${w.upiId}${w.fee ? ` (fee ₹${w.fee})` : ''}`, p.id, wallet.available);
          tx.set(e.ref, e.data);
        }
        return { id: p.id, ...w, status: 'paid', ref, processedAt };
      });
      return { withdrawal };
    }

    case 'rejectWithdrawal': {
      const withdrawal = await db.runTransaction(async (tx) => {
        const wRef = S(`withdrawals/${p.id}`);
        const wSnap = await tx.get(wRef);
        if (!wSnap.exists) throw new HttpsError('not-found', 'Withdrawal not found.');
        const w = wSnap.data();
        if (w.status !== 'pending') throw new HttpsError('failed-precondition', 'Already processed.');
        const userRef = S(`users/${w.userId}`);
        const userSnap = await tx.get(userRef);
        const processedAt = nowIso();
        const reason = String(p.reason || 'Rejected by admin').slice(0, 200);
        tx.update(wRef, { status: 'rejected', reason, processedAt, processedBy: admin.id });
        if (userSnap.exists) {
          const wallet = { ...(userSnap.data().wallet || { available: 0, pending: 0, lifetimeEarned: 0 }) };
          wallet.pending = rupees(Math.max(0, (wallet.pending || 0) - w.amount));
          wallet.available = rupees((wallet.available || 0) + w.amount);
          tx.update(userRef, { wallet });
          const e = pushLedger(w.userId, 'withdrawal_refund', w.amount, 'Withdrawal rejected — amount returned', p.id, wallet.available);
          tx.set(e.ref, e.data);
        }
        return { id: p.id, ...w, status: 'rejected', reason, processedAt };
      });
      return { withdrawal };
    }

    case 'codes': {
      const snap = await db.collection('codes').get();
      return { codes: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) };
    }

    case 'createCodes': {
      const planId = String(p.planId || '');
      const count = Math.max(1, Math.min(50, Number(p.qty) || 1));
      if (!domain.PLANS[planId]) throw new HttpsError('invalid-argument', 'Unknown package.');
      let ownerId = p.ownerId || null;
      let ownerName = 'Admin';
      if (ownerId) {
        const owner = await getUser(ownerId);
        if (!owner) throw new HttpsError('not-found', 'Member not found.');
        ownerName = owner.name;
      }
      const settings = await getSettings();
      const limit = Number(settings.maxUnusedCodes) || domain.LIMITS.maxUnusedCodes;
      if (ownerId) {
        const unused = await db.collection('codes').where('ownerId', '==', ownerId).where('isUsed', '==', false).get();
        if (unused.size + count > limit) throw new HttpsError('resource-exhausted', `This member already holds ${unused.size} unused codes (limit ${limit}).`);
      }
      const created = [];
      for (let i = 0; i < count; i += 1) {
        let code = null;
        for (let attempt = 0; attempt < 8; attempt += 1) {
          const candidate = domain.newAccessCode(planId);
          // eslint-disable-next-line no-await-in-loop
          const existing = await S(`codes/${candidate}`).get();
          if (!existing.exists) { code = candidate; break; }
        }
        if (!code) throw new HttpsError('internal', 'Could not generate a unique code.');
        const doc = { code, plan: planId, ownerId, ownerName, isUsed: false, usedBy: null, usedAt: null, createdAt: nowIso() };
        // eslint-disable-next-line no-await-in-loop
        await S(`codes/${code}`).set(doc);
        created.push({ id: code, ...doc });
      }
      return { codes: created };
    }

    case 'revokeCode': {
      const ref = S(`codes/${p.id}`);
      const snap = await ref.get();
      if (!snap.exists) throw new HttpsError('not-found', 'Code not found.');
      if (snap.data().isUsed) throw new HttpsError('failed-precondition', 'Used codes cannot be revoked.');
      await ref.delete();
      return { ok: true };
    }

    case 'setPlan': {
      if (!domain.PLANS[p.planId]) throw new HttpsError('invalid-argument', 'Unknown package.');
      const ref = S(`users/${p.userId}`);
      const snap = await ref.get();
      if (!snap.exists) throw new HttpsError('not-found', 'Member not found.');
      await ref.update({ plan: p.planId, planChangedByAdminAt: nowIso() });
      return { user: { id: snap.id, ...snap.data(), plan: p.planId } };
    }

    case 'setBlocked': {
      const ref = S(`users/${p.userId}`);
      const snap = await ref.get();
      if (!snap.exists) throw new HttpsError('not-found', 'Member not found.');
      if (snap.data().role === 'admin') throw new HttpsError('failed-precondition', 'Admin accounts cannot be blocked here.');
      const status = p.blocked ? 'blocked' : 'active';
      await ref.update({ status });
      return { user: { id: snap.id, ...snap.data(), status } };
    }

    case 'settings': {
      return { settings: { brandName: 'AI SkillHub', ...(await getSettings()) } };
    }

    case 'saveSettings': {
      const patch = p.patch || {};
      const allowed = {};
      for (const key of ['brandName', 'upiId', 'payeeName', 'supportWhatsapp', 'adminEmails', 'maxUnusedCodes', 'qrUrl']) {
        if (key in patch) allowed[key] = key === 'maxUnusedCodes' ? Math.max(1, Math.min(200, Number(patch[key]) || 25)) : patch[key];
      }
      if (allowed.upiId !== undefined && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(String(allowed.upiId))) {
        throw new HttpsError('invalid-argument', 'Enter a valid UPI ID for the platform (e.g. brand@okaxis).');
      }
      await settingsRef.set(allowed, { merge: true });
      return { settings: { ...(await getSettings()) } };
    }

    case 'ledger': {
      const limit = Math.max(1, Math.min(500, Number(p.limit) || 200));
      const snap = await db.collection('ledger').limit(limit).get(); // small scale; sorted below
      const usersSnap = await db.collection('users').get();
      const names = Object.fromEntries(usersSnap.docs.map((d) => [d.id, d.data().name]));
      return {
        ledger: snap.docs.map((d) => ({ id: d.id, ...d.data(), userName: names[d.data().userId] || '—' }))
          .sort((a, b) => String(b.at).localeCompare(String(a.at)))
          .slice(0, limit),
      };
    }

    case 'sales': {
      const limit = Math.max(1, Math.min(500, Number(p.limit) || 200));
      const snap = await db.collection('sales').get();
      return { sales: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit) };
    }

    default:
      throw new HttpsError('invalid-argument', `Unknown admin action: ${action}`);
  }
});
