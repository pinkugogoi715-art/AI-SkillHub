/* ============================================================================
   Demo / offline backend — localStorage based.
   Implements the exact same API as the Firebase backend so the UI never cares
   which one is running. Perfect for showing the product before you spend a
   rupee, and for testing the money rules.
   ========================================================================== */

import {
  PLANS, PLAN_IDS, LIMITS, plan, commissionForSale, bonusAwards,
  upgradeCost, withdrawalTerms, monthKey, daysBetween, newAccessCode,
  normalizeCode, rupees, isAdminEmail,
} from './domain.js';

const DB_KEY = 'aiskillhub.db.v1';
const SESSION_KEY = 'aiskillhub.session.v1';
const SCHEMA = 1;

/* ------------------------------------------------------------------ utils */

const now = () => new Date().toISOString();
const uid = (p = 'id') => `${p}_${(crypto.randomUUID?.() || Math.random().toString(36).slice(2)).replace(/-/g, '').slice(0, 12)}`;

function readDB() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (!raw) return null;
    const db = JSON.parse(raw);
    return db.schema === SCHEMA ? db : null;
  } catch {
    return null;
  }
}

function writeDB(db) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

async function hashPassword(password, salt) {
  const bytes = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function randomSalt() {
  const b = new Uint8Array(8);
  crypto.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const digits = (v) => String(v || '').replace(/\D/g, '');

/* ------------------------------------------------------------- seed data */

function emptyDB() {
  return {
    schema: SCHEMA,
    users: {},
    codes: {},
    sales: [],
    ledger: [],
    withdrawals: [],
    payments: [],
    settings: {
      brandName: 'AI SkillHub',
      upiId: 'aiskillhub@upi',
      payeeName: 'AI SkillHub',
      supportWhatsapp: '919000000000',
      adminEmails: ['admin@aiskillhub.in'],
      maxUnusedCodes: LIMITS.maxUnusedCodes,
      commissionHoldHours: 0,
      demoMode: true,
    },
    seq: 0,
  };
}

/* --------------------------------------------------------------- backend */

export async function create() {
  let db = readDB();
  if (!db) {
    db = emptyDB();
    await seed(db);
    writeDB(db);
  }

  const listeners = new Set();
  const emit = () => { for (const fn of listeners) fn(); };

  function save() { writeDB(db); emit(); }

  function session() { return localStorage.getItem(SESSION_KEY) || null; }
  function setSession(id) {
    if (id) localStorage.setItem(SESSION_KEY, id);
    else localStorage.removeItem(SESSION_KEY);
    emit();
  }

  function publicUser(u) {
    if (!u) return null;
    const { passwordHash, salt, ...rest } = u;
    return rest;
  }

  function userById(id) { return id ? db.users[id] || null : null; }

  function pushLedger(userId, type, amount, label, ref = null) {
    const u = db.users[userId];
    if (!u) return;
    const entry = {
      id: uid('led'),
      userId,
      type,
      amount: rupees(amount),
      label,
      ref,
      at: now(),
      balanceAfter: u.wallet.available,
    };
    db.ledger.push(entry);
    return entry;
  }

  function credit(userId, amount, type, label, ref) {
    const u = db.users[userId];
    if (!u || !amount) return;
    u.wallet.available = rupees(u.wallet.available + amount);
    u.wallet.lifetimeEarned = rupees(u.wallet.lifetimeEarned + amount);
    pushLedger(userId, type, amount, label, ref);
  }

  /* ------------------------------------------------------------ activation */

  function activate(codeDoc, buyer) {
    const owner = userById(codeDoc.ownerId);
    const split = commissionForSale({
      sellerPlan: owner ? owner.plan : null,
      soldPlan: codeDoc.plan,
      hasUpline: Boolean(owner && owner.referredBy),
    });

    const saleId = uid('sale');
    const at = now();

    const user = {
      id: uid('usr'),
      name: buyer.name,
      email: buyer.email.toLowerCase(),
      mobile: digits(buyer.mobile),
      plan: codeDoc.plan,
      role: isAdminEmail(buyer.email, db.settings) ? 'admin' : 'user',
      status: 'active',
      referredBy: owner ? owner.id : null,
      referredByCode: codeDoc.code,
      joinedAt: at,
      wallet: { available: 0, pending: 0, lifetimeEarned: 0 },
      counters: { monthKey: monthKey(), salesThisMonth: 0, salesTotal: 0, firstSaleAt: null },
      bonuses: {},
      passwordHash: buyer.passwordHash,
      salt: buyer.salt,
    };
    db.users[user.id] = user;

    codeDoc.isUsed = true;
    codeDoc.usedBy = user.id;
    codeDoc.usedAt = at;

    db.sales.push({
      id: saleId,
      code: codeDoc.code,
      plan: codeDoc.plan,
      price: split.price,
      buyerId: user.id,
      buyerName: user.name,
      sellerId: owner ? owner.id : null,
      sellerName: owner ? owner.name : 'Admin (direct)',
      sellerPlan: owner ? owner.plan : null,
      uplineId: owner && owner.referredBy ? owner.referredBy : null,
      l1: split.l1,
      l2: split.l2,
      adminNet: split.adminNet,
      utr: buyer.utr || null,
      at,
    });

    if (owner) {
      credit(owner.id, split.l1, 'commission_l1', `Direct sale · ${plan(codeDoc.plan).name}`, saleId);

      // seller counters + bonuses
      const mk = monthKey();
      if (owner.counters.monthKey !== mk) {
        owner.counters.monthKey = mk;
        owner.counters.salesThisMonth = 0;
      }
      owner.counters.salesThisMonth += 1;
      owner.counters.salesTotal += 1;
      if (!owner.counters.firstSaleAt) owner.counters.firstSaleAt = at;

      const awards = bonusAwards({
        planId: owner.plan,
        salesThisMonth: owner.counters.salesThisMonth,
        salesTotal: owner.counters.salesTotal,
        daysSinceJoin: daysBetween(owner.joinedAt, at),
      });
      owner.bonuses[mk] = owner.bonuses[mk] || [];
      for (const award of awards) {
        owner.bonuses[mk].push(award.label);
        credit(owner.id, award.amount, 'bonus', award.label, saleId);
      }

      if (split.l2 && owner.referredBy) {
        credit(owner.referredBy, split.l2, 'commission_l2', `Passive · ${owner.name}`, saleId);
      }
    }

    return user;
  }

  /* --------------------------------------------------------------- seeding */

  async function makeUser({ id, name, email, mobile, password, salt: givenSalt }) {
    const salt = givenSalt || randomSalt();
    return { id, name, email, mobile, passwordHash: await hashPassword(password, salt), salt };
  }

  async function seed(d) {
    const adminSalt = randomSalt();
    const admin = {
      id: 'usr_admin',
      name: 'Founder (Admin)',
      email: 'admin@aiskillhub.in',
      mobile: '9000000000',
      plan: 'P3',
      role: 'admin',
      status: 'active',
      referredBy: null,
      referredByCode: null,
      joinedAt: now(),
      wallet: { available: 0, pending: 0, lifetimeEarned: 0 },
      counters: { monthKey: monthKey(), salesThisMonth: 0, salesTotal: 0, firstSaleAt: null },
      bonuses: {},
      passwordHash: await hashPassword('admin@123', adminSalt),
      salt: adminSalt,
    };
    d.users[admin.id] = admin;

    const riya = await makeUser({
      id: 'usr_riya', name: 'Riya Sharma', email: 'seller@demo.in', mobile: '9000000001',
      password: 'demo@123',
    });
    const riyaUser = {
      id: riya.id, name: riya.name, email: riya.email, mobile: riya.mobile,
      plan: 'P2', role: 'user', status: 'active',
      referredBy: admin.id, referredByCode: null,
      joinedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 40).toISOString(),
      wallet: { available: 0, pending: 0, lifetimeEarned: 0 },
      counters: { monthKey: monthKey(), salesThisMonth: 0, salesTotal: 0, firstSaleAt: null },
      bonuses: {}, passwordHash: riya.passwordHash, salt: riya.salt,
    };
    d.users[riyaUser.id] = riyaUser;

    const arjun = await makeUser({
      id: 'usr_arjun', name: 'Arjun Verma', email: 'arjun@demo.in', mobile: '9000000002',
      password: 'demo@123',
    });
    d.users[arjun.id] = {
      id: arjun.id, name: arjun.name, email: arjun.email, mobile: arjun.mobile,
      plan: 'P1', role: 'user', status: 'active',
      referredBy: riyaUser.id, referredByCode: null,
      joinedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 20).toISOString(),
      wallet: { available: 0, pending: 0, lifetimeEarned: 0 },
      counters: { monthKey: monthKey(), salesThisMonth: 0, salesTotal: 0, firstSaleAt: null },
      bonuses: {}, passwordHash: arjun.passwordHash, salt: arjun.salt,
    };

    const addCode = (ownerId, planId, used = false) => {
      let code = newAccessCode(planId);
      while (d.codes[code]) code = newAccessCode(planId);
      d.codes[code] = {
        id: code, code, plan: planId,
        ownerId, ownerName: ownerId ? d.users[ownerId].name : 'Admin',
        isUsed: used, usedBy: null, usedAt: null, createdAt: now(),
      };
      return d.codes[code];
    };

    // Riya's live codes (one per package) — these work immediately in the demo.
    addCode(riyaUser.id, 'P1');
    addCode(riyaUser.id, 'P2');
    addCode(riyaUser.id, 'P3');
    addCode(arjun.id, 'P1');

    // A little history so the dashboard isn't empty.
    const history = [
      { code: 'AI1-DEMO1', plan: 'P1', owner: riyaUser.id, days: 26, buyer: 'Neha Gupta', email: 'neha@demo.in' },
      { code: 'AI3-DEMO2', plan: 'P3', owner: riyaUser.id, days: 18, buyer: 'Karan Mehta', email: 'karan@demo.in' },
      { code: 'AI2-DEMO3', plan: 'P2', owner: riyaUser.id, days: 9, buyer: 'Sana Ali', email: 'sana@demo.in' },
      { code: 'AI1-DEMO4', plan: 'P1', owner: arjun.id, days: 6, buyer: 'Rohit Das', email: 'rohit@demo.in' },
      { code: 'AI1-DEMO5', plan: 'P1', owner: riyaUser.id, days: 3, buyer: 'Priya Nair', email: 'priya@demo.in' },
    ];

    const salt = randomSalt();
    const passwordHash = await hashPassword('demo@123', salt);

    for (const h of history) {
      const codeDoc = {
        id: h.code, code: h.code, plan: h.plan,
        ownerId: h.owner, ownerName: d.users[h.owner].name,
        isUsed: false, usedBy: null, usedAt: null,
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * (h.days + 2)).toISOString(),
      };
      d.codes[h.code] = codeDoc;
      const user = activate(codeDoc, {
        name: h.buyer, email: h.email, mobile: `90000000${Math.floor(Math.random() * 90 + 10)}`,
        passwordHash, salt, utr: null,
      });
      user.joinedAt = new Date(Date.now() - 1000 * 60 * 60 * 24 * h.days).toISOString();
      // backdate the sale + ledger for a realistic demo
      const sale = d.sales[d.sales.length - 1];
      sale.at = user.joinedAt;
      for (const entry of d.ledger) if (entry.ref === sale.id) entry.at = user.joinedAt;
    }

    // Riya's demo plan is Pro; make sure a P2 upgrade payment is visible.
    d.payments.push({
      id: 'pay_demo1',
      userId: riyaUser.id,
      userName: riyaUser.name,
      kind: 'upgrade',
      fromPlan: 'P1',
      toPlan: 'P2',
      amount: upgradeCost('P1', 'P2'),
      utr: '4512 7788 9012',
      status: 'approved',
      at: new Date(Date.now() - 1000 * 60 * 60 * 24 * 30).toISOString(),
      processedAt: new Date(Date.now() - 1000 * 60 * 60 * 24 * 29).toISOString(),
    });
  }

  /* ------------------------------------------------------------------ API */

  const api = {
    mode: 'demo',

    async settings() { return { ...db.settings }; },

    auth: {
      async signup({ code, name, email, mobile, password, utr }) {
        const key = normalizeCode(code);
        const codeDoc = db.codes[key];
        if (!codeDoc) throw new Error('That access code does not exist. Check for typos.');
        if (codeDoc.isUsed) throw new Error('This access code has already been used.');
        if (!name || name.trim().length < 2) throw new Error('Please enter your full name.');
        if (!/^\S+@\S+\.\S+$/.test(String(email || '').trim())) throw new Error('Enter a valid email address.');
        if (digits(mobile).length !== 10) throw new Error('Enter a valid 10-digit mobile number.');
        if (String(password || '').length < LIMITS.minPassword) throw new Error(`Password needs at least ${LIMITS.minPassword} characters.`);
        const mail = email.trim().toLowerCase();
        if (Object.values(db.users).some((u) => u.email === mail)) throw new Error('An account with this email already exists.');
        if (Object.values(db.users).some((u) => u.mobile === digits(mobile))) throw new Error('An account with this mobile already exists.');

        const salt = randomSalt();
        const passwordHash = await hashPassword(password, salt);
        const user = activate(codeDoc, { name: name.trim(), email: mail, mobile, passwordHash, salt, utr });
        save();
        setSession(user.id);
        return publicUser(user);
      },

      async login({ identifier, password }) {
        const id = String(identifier || '').trim().toLowerCase();
        const phone = digits(identifier);
        const user = Object.values(db.users).find(
          (u) => u.email === id || (phone.length === 10 && u.mobile === phone),
        );
        if (!user) throw new Error('No account found with those details.');
        if (user.status === 'blocked') throw new Error('This account is blocked. Contact support.');
        const hash = await hashPassword(password, user.salt);
        if (hash !== user.passwordHash) throw new Error('Incorrect password.');
        setSession(user.id);
        return publicUser(user);
      },

      async logout() { setSession(null); },

      async current() {
        const u = userById(session());
        if (!u || u.status === 'blocked') return null;
        return publicUser(u);
      },

      onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    },

    async dashboard() {
      const me = userById(session());
      if (!me) throw new Error('Not signed in.');
      const sales = db.sales.filter((s) => s.sellerId === me.id || s.buyerId === me.id || s.uplineId === me.id)
        .sort((a, b) => b.at.localeCompare(a.at));
      const ledger = db.ledger.filter((l) => l.userId === me.id)
        .sort((a, b) => b.at.localeCompare(a.at));
      const codes = Object.values(db.codes).filter((c) => c.ownerId === me.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const withdrawals = db.withdrawals.filter((w) => w.userId === me.id)
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
      const payments = db.payments.filter((p) => p.userId === me.id)
        .sort((a, b) => b.at.localeCompare(a.at));
      const team = Object.values(db.users).filter((u) => u.referredBy === me.id)
        .map((u) => ({
          id: u.id, name: u.name, plan: u.plan, joinedAt: u.joinedAt,
          earnedForMe: db.sales.filter((s) => s.sellerId === u.id).reduce((n, s) => n + s.l2, 0),
        }));
      const l1 = db.sales.filter((s) => s.sellerId === me.id).reduce((n, s) => n + s.l1, 0);
      const l2 = db.sales.filter((s) => s.uplineId === me.id).reduce((n, s) => n + s.l2, 0);
      const bonus = db.ledger.filter((l) => l.userId === me.id && l.type === 'bonus')
        .reduce((n, l) => n + l.amount, 0);

      return {
        user: publicUser(me),
        sales,
        ledger,
        codes,
        withdrawals,
        payments,
        team,
        totals: { l1, l2, bonus, salesCount: db.sales.filter((s) => s.sellerId === me.id).length },
      };
    },

    async generateCodes(planId, qty = 1) {
      const me = userById(session());
      if (!me) throw new Error('Not signed in.');
      if (!PLANS[planId]) throw new Error('Unknown package.');
      const count = Math.max(1, Math.min(LIMITS.maxCodesPerRequest, Number(qty) || 1));
      const unused = Object.values(db.codes).filter((c) => c.ownerId === me.id && !c.isUsed).length;
      const limit = db.settings.maxUnusedCodes || LIMITS.maxUnusedCodes;
      if (unused + count > limit) {
        throw new Error(`You can hold ${limit} unused codes at a time. You have ${unused}.`);
      }
      const created = [];
      for (let i = 0; i < count; i += 1) {
        let code = newAccessCode(planId);
        while (db.codes[code]) code = newAccessCode(planId);
        db.codes[code] = {
          id: code, code, plan: planId,
          ownerId: me.id, ownerName: me.name,
          isUsed: false, usedBy: null, usedAt: null, createdAt: now(),
        };
        created.push(db.codes[code]);
      }
      save();
      return created;
    },

    async submitUpgrade(targetPlan, utr) {
      const me = userById(session());
      if (!me) throw new Error('Not signed in.');
      if (!PLANS[targetPlan]) throw new Error('Unknown package.');
      const cost = upgradeCost(me.plan, targetPlan);
      if (!cost) throw new Error('That is not an upgrade from your current plan.');
      if (String(utr || '').replace(/\D/g, '').length < 6) throw new Error('Enter the 12-digit UTR / reference number from your UPI app.');
      const pending = db.payments.find((p) => p.userId === me.id && p.status === 'pending');
      if (pending) throw new Error('You already have a payment awaiting verification.');
      const payment = {
        id: uid('pay'), userId: me.id, userName: me.name,
        kind: 'upgrade', fromPlan: me.plan, toPlan: targetPlan,
        amount: cost, utr: String(utr).trim(), status: 'pending', at: now(), processedAt: null,
      };
      db.payments.push(payment);
      save();
      return payment;
    },

    async requestWithdrawal({ amount, upiId }) {
      const me = userById(session());
      if (!me) throw new Error('Not signed in.');
      const amt = rupees(amount);
      const terms = withdrawalTerms(me.plan, amt);
      if (amt < terms.min) throw new Error(`Minimum withdrawal on your plan is ₹${terms.min}.`);
      if (amt > me.wallet.available) throw new Error('Amount is more than your available balance.');
      if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(String(upiId || '').trim())) throw new Error('Enter a valid UPI ID (e.g. name@okaxis).');

      me.wallet.available = rupees(me.wallet.available - amt);
      me.wallet.pending = rupees(me.wallet.pending + amt);
      const w = {
        id: uid('wd'), userId: me.id, userName: me.name, plan: me.plan,
        amount: amt, feePct: terms.feePct, fee: terms.fee, net: terms.net,
        upiId: String(upiId).trim(), status: 'pending', requestedAt: now(),
        processedAt: null, ref: null,
      };
      db.withdrawals.push(w);
      pushLedger(me.id, 'withdrawal_hold', -amt, `Withdrawal requested (₹${terms.net} payout)`, w.id);
      save();
      return w;
    },

    admin: {
      async stats() {
        const sales = db.sales;
        const grossRevenue = sales.reduce((n, s) => n + s.price, 0)
          + db.payments.filter((p) => p.status === 'approved').reduce((n, p) => n + p.amount, 0);
        const commissionPaid = db.ledger.filter((l) => l.type === 'commission_l1' || l.type === 'commission_l2')
          .reduce((n, l) => n + l.amount, 0);
        const bonusesPaid = db.ledger.filter((l) => l.type === 'bonus').reduce((n, l) => n + l.amount, 0);
        const cashOut = db.withdrawals.filter((w) => w.status === 'paid').reduce((n, w) => n + w.net, 0);
        const liability = Object.values(db.users).reduce((n, u) => n + u.wallet.available + u.wallet.pending, 0);
        const users = Object.values(db.users);
        return {
          grossRevenue,
          commissionPaid,
          bonusesPaid,
          cashOut,
          liability,
          adminNet: grossRevenue - commissionPaid - bonusesPaid,
          users: users.length,
          sellers: users.filter((u) => u.counters.salesTotal > 0).length,
          sales: sales.length,
          codesIssued: Object.keys(db.codes).length,
          codesUnused: Object.values(db.codes).filter((c) => !c.isUsed).length,
          pendingPayments: db.payments.filter((p) => p.status === 'pending').length,
          pendingWithdrawals: db.withdrawals.filter((w) => w.status === 'pending').length,
          byPlan: PLAN_IDS.reduce((acc, id) => {
            acc[id] = users.filter((u) => u.plan === id).length;
            return acc;
          }, {}),
        };
      },

      async users() {
        return Object.values(db.users)
          .sort((a, b) => b.joinedAt.localeCompare(a.joinedAt))
          .map((u) => ({
            ...publicUser(u),
            salesCount: db.sales.filter((s) => s.sellerId === u.id).length,
            referrals: Object.values(db.users).filter((x) => x.referredBy === u.id).length,
          }));
      },

      async payments(status = 'all') {
        return db.payments
          .filter((p) => status === 'all' || p.status === status)
          .sort((a, b) => b.at.localeCompare(a.at));
      },

      async approvePayment(id) {
        const p = db.payments.find((x) => x.id === id);
        if (!p) throw new Error('Payment not found.');
        if (p.status !== 'pending') throw new Error('Payment already processed.');
        p.status = 'approved';
        p.processedAt = now();
        const u = db.users[p.userId];
        if (u && p.kind === 'upgrade' && u.plan === p.fromPlan) u.plan = p.toPlan;
        save();
        return p;
      },

      async rejectPayment(id, reason = 'Not verified') {
        const p = db.payments.find((x) => x.id === id);
        if (!p) throw new Error('Payment not found.');
        p.status = 'rejected';
        p.reason = reason;
        p.processedAt = now();
        save();
        return p;
      },

      async withdrawals(status = 'all') {
        return db.withdrawals
          .filter((w) => status === 'all' || w.status === status)
          .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
      },

      async markWithdrawalPaid(id, ref) {
        const w = db.withdrawals.find((x) => x.id === id);
        if (!w) throw new Error('Withdrawal not found.');
        if (w.status !== 'pending') throw new Error('Already processed.');
        w.status = 'paid';
        w.ref = String(ref || '').trim() || null;
        w.processedAt = now();
        const u = db.users[w.userId];
        if (u) {
          u.wallet.pending = rupees(Math.max(0, u.wallet.pending - w.amount));
          pushLedger(u.id, 'withdrawal_paid', 0, `Withdrawal paid · ₹${w.net} sent to ${w.upiId}${w.fee ? ` (fee ₹${w.fee})` : ''}`, w.id);
        }
        save();
        return w;
      },

      async rejectWithdrawal(id, reason = 'Rejected by admin') {
        const w = db.withdrawals.find((x) => x.id === id);
        if (!w) throw new Error('Withdrawal not found.');
        if (w.status !== 'pending') throw new Error('Already processed.');
        w.status = 'rejected';
        w.reason = reason;
        w.processedAt = now();
        const u = db.users[w.userId];
        if (u) {
          u.wallet.pending = rupees(Math.max(0, u.wallet.pending - w.amount));
          u.wallet.available = rupees(u.wallet.available + w.amount);
          pushLedger(u.id, 'withdrawal_refund', w.amount, 'Withdrawal rejected — amount returned', w.id);
        }
        save();
        return w;
      },

      async codes() {
        return Object.values(db.codes).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      },

      async createCodes({ planId, qty = 1, ownerId = null }) {
        const count = Math.max(1, Math.min(50, Number(qty) || 1));
        const created = [];
        for (let i = 0; i < count; i += 1) {
          let code = newAccessCode(planId);
          while (db.codes[code]) code = newAccessCode(planId);
          db.codes[code] = {
            id: code, code, plan: planId,
            ownerId, ownerName: ownerId ? (db.users[ownerId]?.name || 'User') : 'Admin',
            isUsed: false, usedBy: null, usedAt: null, createdAt: now(),
          };
          created.push(db.codes[code]);
        }
        save();
        return created;
      },

      async revokeCode(codeId) {
        const c = db.codes[codeId];
        if (!c) throw new Error('Code not found.');
        if (c.isUsed) throw new Error('Used codes cannot be revoked.');
        delete db.codes[codeId];
        save();
        return true;
      },

      async setPlan(userId, planId) {
        const u = db.users[userId];
        if (!u || !PLANS[planId]) throw new Error('Invalid user or plan.');
        u.plan = planId;
        save();
        return publicUser(u);
      },

      async setBlocked(userId, blocked) {
        const u = db.users[userId];
        if (!u) throw new Error('User not found.');
        u.status = blocked ? 'blocked' : 'active';
        save();
        return publicUser(u);
      },

      async settings() { return { ...db.settings }; },

      async saveSettings(patch) {
        db.settings = { ...db.settings, ...patch };
        save();
        return { ...db.settings };
      },

      async ledger(limit = 100) {
        return db.ledger
          .slice()
          .sort((a, b) => b.at.localeCompare(a.at))
          .slice(0, limit)
          .map((l) => ({ ...l, userName: db.users[l.userId]?.name || '—' }));
      },

      async sales(limit = 100) {
        return db.sales.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit);
      },

      async reset() {
        localStorage.removeItem(DB_KEY);
        localStorage.removeItem(SESSION_KEY);
        location.reload();
      },
    },

    /** Demo-only helpers used by the login screen. */
    demo: {
      async hints() {
        const codes = Object.values(db.codes).filter((c) => !c.isUsed).slice(0, 3)
          .map((c) => ({ code: c.code, plan: c.plan, owner: c.ownerName }));
        return {
          codes,
          admin: { email: 'admin@aiskillhub.in', password: 'admin@123' },
          seller: { email: 'seller@demo.in', password: 'demo@123' },
        };
      },
    },
  };

  return api;
}
