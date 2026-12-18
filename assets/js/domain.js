/* ============================================================================
   AI SkillHub — domain rules (single source of truth)
   Every rupee in the business plan is encoded here, once. Both the browser app
   and the Cloud Functions import this file, so commissions can never drift.
   ========================================================================== */

export const BRAND = 'AI SkillHub';

export const PLANS = {
  P1: {
    id: 'P1',
    code: 'AI1',
    name: 'AI Training 1',
    tier: 'Starter',
    price: 499,
    tagline: 'Beginner & student',
    pitch: 'Learn the AI tools that replace a whole team.',
    features: [
      'ChatGPT, Gemini & Canva essentials',
      'Prompt writing fundamentals',
      '20+ starter prompt templates',
      'Lifetime access + updates',
    ],
  },
  P2: {
    id: 'P2',
    code: 'AI2',
    name: 'AI Training 2',
    tier: 'Pro',
    price: 699,
    tagline: 'Creator & freelancer',
    pitch: 'Turn AI into content you can sell every week.',
    features: [
      'Everything in Starter',
      'AI video & image generation',
      'Faceless reels + voiceover & editing',
      '100+ prompt library',
      'Ready-made promo kit',
    ],
    popular: true,
  },
  P3: {
    id: 'P3',
    code: 'AI3',
    name: 'AI Training 3',
    tier: 'Master',
    price: 999,
    tagline: 'Serious earner & agency',
    pitch: 'Build AI products, land clients, keep 0% fees.',
    features: [
      'Everything in Pro',
      'AI automation & mini web-app building',
      'Freelancing + client hunting system',
      '300+ master prompts',
      'Verified Partner badge',
      '0% withdrawal fee & priority payouts',
    ],
  },
};

export const PLAN_IDS = ['P1', 'P2', 'P3'];

/** Level-1 direct commission: [seller's current plan][package being sold].
 *  The Plan 3 row already contains the +₹10 VIP bonus. */
export const DIRECT_COMMISSION = {
  P1: { P1: 300, P2: 330, P3: 400 },
  P2: { P1: 300, P2: 370, P3: 440 },
  P3: { P1: 310, P2: 380, P3: 490 },
};

/** Level-2 passive commission paid to the seller's upline, by package sold. */
export const PASSIVE_COMMISSION = { P1: 20, P2: 30, P3: 40 };

/** Extra paid to Plan 3 sellers on every direct sale (already inside the table). */
export const VIP_BONUS = 10;

/** Upgrade price = difference of list prices. */
export const UPGRADE_COST = {
  'P1>P2': 200,
  'P2>P3': 300,
  'P1>P3': 500,
};

export const WITHDRAWAL = {
  P1: { feePct: 5, min: 300, eta: '48–72 hours' },
  P2: { feePct: 2, min: 200, eta: '24–48 hours' },
  P3: { feePct: 0, min: 100, eta: 'Same day / 24 hours' },
};

/** Monthly target bonuses + Plan 3 fast-start booster. */
export const BONUS_RULES = {
  P1: { monthly: [] },
  P2: { monthly: [{ sales: 10, amount: 250, label: '10-sale target bonus' }] },
  P3: {
    monthly: [
      { sales: 10, amount: 500, label: '10-sale target bonus' },
      { sales: 20, amount: 1200, label: '20-sale target bonus' },
    ],
    fastStart: { sales: 3, days: 7, amount: 200, label: 'Fast-start booster' },
  },
};

export const LIMITS = {
  maxUnusedCodes: 25,
  maxCodesPerRequest: 10,
  codeLength: 5,
  minPassword: 6,
  withdrawalHoldHours: 48,
};

/* ---------------------------------------------------------------- helpers */

export function plan(id) {
  return PLANS[id] || PLANS.P1;
}

export function directCommission(sellerPlan, soldPlan) {
  const row = DIRECT_COMMISSION[sellerPlan] || DIRECT_COMMISSION.P1;
  return row[soldPlan] ?? 0;
}

export function vipBonus(sellerPlan) {
  return sellerPlan === 'P3' ? VIP_BONUS : 0;
}

export function passiveCommission(soldPlan) {
  return PASSIVE_COMMISSION[soldPlan] ?? 0;
}

/**
 * Full money split for one sale.
 * @param {{sellerPlan:string|null, soldPlan:string, hasUpline:boolean}} input
 *   sellerPlan = null means the code was issued by the Admin (direct sale).
 */
export function commissionForSale({ sellerPlan, soldPlan, hasUpline }) {
  const price = plan(soldPlan).price;
  if (!sellerPlan) {
    return { price, l1: 0, l2: 0, adminNet: price, direct: true };
  }
  const l1 = directCommission(sellerPlan, soldPlan);
  const l2 = hasUpline ? passiveCommission(soldPlan) : 0;
  return { price, l1, l2, adminNet: price - l1 - l2, direct: false };
}

/** Admin profit table used on the landing page / admin console. */
export function adminNetTable() {
  return PLAN_IDS.map((sellerPlan) => ({
    sellerPlan,
    cells: PLAN_IDS.map((soldPlan) => commissionForSale({
      sellerPlan, soldPlan, hasUpline: true,
    }).adminNet),
  }));
}

export function upgradeCost(fromPlan, toPlan) {
  if (fromPlan === toPlan) return 0;
  return UPGRADE_COST[`${fromPlan}>${toPlan}`] ?? 0;
}

export function withdrawalTerms(planId, amount) {
  const rule = WITHDRAWAL[planId] || WITHDRAWAL.P1;
  const amt = Math.max(0, Math.floor(Number(amount) || 0));
  const fee = Math.round((amt * rule.feePct) / 100);
  return { feePct: rule.feePct, min: rule.min, eta: rule.eta, fee, net: amt - fee };
}

/** Which bonuses does this sale unlock? Returns the awards to credit. */
export function bonusAwards({ planId, salesThisMonth, salesTotal, daysSinceJoin }) {
  const rules = BONUS_RULES[planId] || BONUS_RULES.P1;
  const awards = [];

  for (const rule of rules.monthly || []) {
    if (salesThisMonth === rule.sales) {
      awards.push({ type: 'bonus', amount: rule.amount, label: rule.label });
    }
  }

  const fast = rules.fastStart;
  if (fast && salesTotal === fast.sales && daysSinceJoin <= fast.days) {
    awards.push({ type: 'bonus', amount: fast.amount, label: fast.label });
  }

  return awards;
}

export function monthKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function daysBetween(a, b) {
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.floor(ms / 86400000);
}

/** Human-friendly code: AI2-K7M9Q (no 0/O/1/I to avoid typos). */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function newAccessCode(planId, rng = crypto.getRandomValues.bind(crypto)) {
  const bytes = new Uint8Array(LIMITS.codeLength);
  rng(bytes);
  let body = '';
  for (const b of bytes) body += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return `${plan(planId).code}-${body}`;
}

export function normalizeCode(input) {
  return String(input || '').trim().toUpperCase().replace(/\s+/g, '');
}

export function isAdminEmail(email, settings) {
  const list = (settings && settings.adminEmails) || [];
  return list.map((e) => String(e).toLowerCase()).includes(String(email || '').toLowerCase());
}

/** Rounding helper: all wallet math is integer rupees. */
export function rupees(n) {
  return Math.round(Number(n) || 0);
}
