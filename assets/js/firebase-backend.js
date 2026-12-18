/* ============================================================================
   Firebase backend adapter (Auth + Firestore + Cloud Functions).
   Mirrors the exact API of store.js (demo mode) so the UI code is identical.

   Security model:
   - ALL money mutations (activating a code, crediting commissions, withdrawals,
     upgrades, admin approvals) run inside Cloud Functions with the Admin SDK.
   - Firestore rules block clients from writing wallets, sales, ledger entries
     and other members' data. Clients only read what belongs to them.
   Requires: SETUP.md steps (Firebase project, rules deploy, functions deploy).
   ========================================================================== */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, updateProfile, deleteUser,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import {
  getFirestore, doc, getDoc, collection, query, where, getDocs,
} from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-functions.js';
import { FIREBASE_CONFIG, FUNCTIONS_REGION } from './config.js';
import { normalizeCode } from './domain.js';

export async function create() {
  const app = initializeApp(FIREBASE_CONFIG);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const fns = getFunctions(app, FUNCTIONS_REGION);

  const callFns = {
    activateCode: httpsCallable(fns, 'activateCode'),
    generateCodes: httpsCallable(fns, 'generateCodes'),
    submitUpgrade: httpsCallable(fns, 'submitUpgrade'),
    requestWithdrawal: httpsCallable(fns, 'requestWithdrawal'),
    adminAction: httpsCallable(fns, 'adminAction'),
  };

  async function call(name, data = {}) {
    try {
      const res = await callFns[name](data);
      return res.data;
    } catch (err) {
      // Functions throw HttpsError messages; surface them like demo-mode errors.
      const msg = String(err?.message || 'Something went wrong.');
      throw new Error(msg.replace(/^Firebase:\s*/i, '').replace(/^functions\/[a-z-]+\s*/i, '').trim());
    }
  }

  const toMillis = (v) => {
    if (!v) return 0;
    if (typeof v === 'string') return new Date(v).getTime();
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (v.seconds) return v.seconds * 1000;
    return new Date(v).getTime();
  };
  const toIso = (v) => (v ? new Date(toMillis(v)).toISOString() : null);

  async function docsWhere(col, field, value) {
    const snap = await getDocs(query(collection(db, col), where(field, '==', value)));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  async function getSettings() {
    const snap = await getDoc(doc(db, 'settings', 'app'));
    const s = snap.exists() ? snap.data() : {};
    return {
      brandName: s.brandName || 'AI SkillHub',
      upiId: s.upiId || '',
      payeeName: s.payeeName || 'AI SkillHub',
      supportWhatsapp: s.supportWhatsapp || '',
      adminEmails: s.adminEmails || [],
      maxUnusedCodes: s.maxUnusedCodes || 25,
      qrUrl: s.qrUrl || '',
    };
  }

  async function currentProfile() {
    // On a page reload Firebase restores the saved session asynchronously;
    // wait for that before deciding whether anyone is signed in.
    if (typeof auth.authStateReady === 'function') {
      try { await auth.authStateReady(); } catch { /* treat as signed out */ }
    }
    const u = auth.currentUser;
    if (!u) return null;
    const snap = await getDoc(doc(db, 'users', u.uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (d.status === 'blocked') return null;
    return { id: u.uid, ...d, joinedAt: toIso(d.joinedAt), role: d.role || 'user' };
  }

  const api = {
    mode: 'firebase',

    async settings() { return getSettings(); },

    auth: {
      async signup({ code, name, email, mobile, password, utr }) {
        const cleanCode = normalizeCode(code);
        // Validate before creating an auth account, so most mistakes never create a user.
        const pre = await getDoc(doc(db, 'codes', cleanCode));
        if (!pre.exists()) throw new Error('That access code does not exist. Check for typos.');
        if (pre.data().isUsed) throw new Error('This access code has already been used.');

        const cred = await createUserWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
        try {
          await updateProfile(cred.user, { displayName: name.trim() });
          const data = await call('activateCode', { code: cleanCode, name: name.trim(), mobile, utr: utr || '' });
          return data.user;
        } catch (err) {
          try { await deleteUser(cred.user); } catch { /* ignore */ }
          throw err;
        }
      },

      async login({ identifier, password }) {
        const id = String(identifier || '').trim();
        let email = id.toLowerCase();
        if (!email.includes('@')) {
          const phone = id.replace(/\D/g, '');
          const mSnap = await getDoc(doc(db, 'mobiles', phone));
          if (!mSnap.exists()) throw new Error('No account found with those details.');
          email = mSnap.data().email;
        }
        try {
          await signInWithEmailAndPassword(auth, email, password);
        } catch (err) {
          const code = err?.code || '';
          if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found')) {
            throw new Error('Incorrect email/mobile or password.');
          }
          throw new Error('Could not log in. Please try again.');
        }
        const profile = await currentProfile();
        if (!profile) {
          const uid = auth.currentUser?.uid;
          await signOut(auth);
          let exists = false;
          if (uid) { try { exists = (await getDoc(doc(db, 'users', uid))).exists(); } catch { exists = false; } }
          throw new Error(exists
            ? 'This account is blocked. Contact support.'
            : 'Account setup is incomplete. Please sign up again with an access code.');
        }
        return profile;
      },

      async logout() { await signOut(auth); },

      async current() { return currentProfile(); },

      onChange(fn) { onAuthStateChanged(auth, () => fn()); },
    },

    async dashboard() {
      const user = await currentProfile();
      if (!user) throw new Error('Not signed in.');
      const uid = user.id;
      const [sold, passive, bought, ledgerRaw, codesRaw, withdrawalsRaw, paymentsRaw, teamRaw, settings] = await Promise.all([
        docsWhere('sales', 'sellerId', uid),
        docsWhere('sales', 'uplineId', uid),
        docsWhere('sales', 'buyerId', uid),
        docsWhere('ledger', 'userId', uid),
        docsWhere('codes', 'ownerId', uid),
        docsWhere('withdrawals', 'userId', uid),
        docsWhere('payments', 'userId', uid),
        docsWhere('users', 'referredBy', uid),
        getSettings(),
      ]);

      const byId = new Map();
      for (const s of [...sold, ...passive, ...bought]) byId.set(s.id, s);
      const sales = [...byId.values()].map((s) => ({ ...s, at: toIso(s.at) })).sort((a, b) => b.at.localeCompare(a.at));
      const ledger = ledgerRaw.map((l) => ({ ...l, at: toIso(l.at) })).sort((a, b) => b.at.localeCompare(a.at));
      const codes = codesRaw.map((c) => ({ ...c, id: c.code, createdAt: toIso(c.createdAt), usedAt: toIso(c.usedAt) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const withdrawals = withdrawalsRaw.map((w) => ({ ...w, requestedAt: toIso(w.requestedAt), processedAt: toIso(w.processedAt) }))
        .sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
      const payments = paymentsRaw.map((p) => ({ ...p, at: toIso(p.at), processedAt: toIso(p.processedAt) }))
        .sort((a, b) => b.at.localeCompare(a.at));

      const l2BySeller = {};
      for (const s of passive) l2BySeller[s.sellerId] = (l2BySeller[s.sellerId] || 0) + (s.l2 || 0);
      const team = teamRaw.map((u) => ({
        id: u.id, name: u.name, plan: u.plan, joinedAt: toIso(u.joinedAt), earnedForMe: l2BySeller[u.id] || 0,
      })).sort((a, b) => (b.joinedAt || '').localeCompare(a.joinedAt || ''));

      const totals = {
        l1: sold.reduce((n, s) => n + (s.l1 || 0), 0),
        l2: passive.reduce((n, s) => n + (s.l2 || 0), 0),
        bonus: ledger.filter((l) => l.type === 'bonus').reduce((n, l) => n + (l.amount || 0), 0),
        salesCount: sold.length,
      };

      return {
        user: { ...user, wallet: user.wallet || { available: 0, pending: 0, lifetimeEarned: 0 }, counters: user.counters || {} },
        sales, ledger, codes, withdrawals, payments, team, totals, settings,
      };
    },

    async generateCodes(planId, qty = 1) {
      const data = await call('generateCodes', { planId, qty });
      return data.codes || [];
    },

    async submitUpgrade(targetPlan, utr) {
      const data = await call('submitUpgrade', { targetPlan, utr });
      return data.payment;
    },

    async requestWithdrawal({ amount, upiId }) {
      const data = await call('requestWithdrawal', { amount, upiId });
      return data.withdrawal;
    },

    admin: {
      async _action(action, payload = {}) {
        return call('adminAction', { action, ...payload });
      },

      async stats() {
        const data = await api.admin._action('stats');
        return data.stats;
      },

      async users() {
        const data = await api.admin._action('users');
        return data.users;
      },

      async payments() {
        const data = await api.admin._action('payments');
        return data.payments;
      },

      async approvePayment(id) {
        const data = await api.admin._action('approvePayment', { id });
        return data.payment;
      },

      async rejectPayment(id, reason) {
        const data = await api.admin._action('rejectPayment', { id, reason });
        return data.payment;
      },

      async withdrawals() {
        const data = await api.admin._action('withdrawals');
        return data.withdrawals;
      },

      async markWithdrawalPaid(id, ref) {
        const data = await api.admin._action('markWithdrawalPaid', { id, ref });
        return data.withdrawal;
      },

      async rejectWithdrawal(id, reason) {
        const data = await api.admin._action('rejectWithdrawal', { id, reason });
        return data.withdrawal;
      },

      async codes() {
        const data = await api.admin._action('codes');
        return data.codes;
      },

      async createCodes({ planId, qty, ownerId = null }) {
        const data = await api.admin._action('createCodes', { planId, qty, ownerId });
        return data.codes;
      },

      async revokeCode(codeId) {
        await api.admin._action('revokeCode', { id: codeId });
        return true;
      },

      async setPlan(userId, planId) {
        const data = await api.admin._action('setPlan', { userId, planId });
        return data.user;
      },

      async setBlocked(userId, blocked) {
        const data = await api.admin._action('setBlocked', { userId, blocked });
        return data.user;
      },

      async settings() {
        const data = await api.admin._action('settings');
        return data.settings;
      },

      async saveSettings(patch) {
        const data = await api.admin._action('saveSettings', { patch });
        return data.settings;
      },

      async ledger(limit = 200) {
        const data = await api.admin._action('ledger', { limit });
        return data.ledger;
      },

      async sales(limit = 200) {
        const data = await api.admin._action('sales', { limit });
        return data.sales;
      },
    },
  };

  return api;
}
