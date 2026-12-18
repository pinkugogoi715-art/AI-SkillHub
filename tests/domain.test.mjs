/* Run with:  node --test tests/
   Locks every number from the business plan so future edits can't silently
   change what members earn. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLANS, DIRECT_COMMISSION, PASSIVE_COMMISSION, adminNetTable, commissionForSale,
  upgradeCost, withdrawalTerms, bonusAwards, newAccessCode, normalizeCode, VIP_BONUS, monthKey, daysBetween,
} from '../assets/js/domain.js';

test('package prices match the business plan', () => {
  assert.equal(PLANS.P1.price, 499);
  assert.equal(PLANS.P2.price, 699);
  assert.equal(PLANS.P3.price, 999);
});

test('direct commission matrix (Level 1)', () => {
  assert.deepEqual(DIRECT_COMMISSION.P1, { P1: 300, P2: 330, P3: 400 });
  assert.deepEqual(DIRECT_COMMISSION.P2, { P1: 300, P2: 370, P3: 440 });
  assert.deepEqual(DIRECT_COMMISSION.P3, { P1: 310, P2: 380, P3: 490 });
});

test('passive commission (Level 2) is fixed by package', () => {
  assert.deepEqual(PASSIVE_COMMISSION, { P1: 20, P2: 30, P3: 40 });
});

test('admin net profit table matches the plan exactly', () => {
  const table = adminNetTable();
  assert.deepEqual(table.map((r) => r.cells), [
    [179, 339, 559], // Plan 1 seller
    [179, 299, 519], // Plan 2 seller
    [169, 289, 469], // Plan 3 seller
  ]);
});

test('every split adds up: price = L1 + L2 + adminNet', () => {
  for (const sellerPlan of ['P1', 'P2', 'P3']) {
    for (const soldPlan of ['P1', 'P2', 'P3']) {
      const s = commissionForSale({ sellerPlan, soldPlan, hasUpline: true });
      assert.equal(s.l1 + s.l2 + s.adminNet, s.price, `${sellerPlan} sells ${soldPlan}`);
      assert.equal(s.l1, DIRECT_COMMISSION[sellerPlan][soldPlan]);
      assert.equal(s.l2, PASSIVE_COMMISSION[soldPlan]);
    }
  }
});

test('no upline → passive amount stays with the platform', () => {
  const s = commissionForSale({ sellerPlan: 'P1', soldPlan: 'P3', hasUpline: false });
  assert.equal(s.l1, 400);
  assert.equal(s.l2, 0);
  assert.equal(s.adminNet, 999 - 400);
});

test('admin direct code sale keeps 100% of the price', () => {
  for (const soldPlan of ['P1', 'P2', 'P3']) {
    const s = commissionForSale({ sellerPlan: null, soldPlan, hasUpline: false });
    assert.equal(s.l1, 0);
    assert.equal(s.l2, 0);
    assert.equal(s.adminNet, PLANS[soldPlan].price);
  }
});

test('Plan 3 row is baked into the direct matrix exactly as printed in the plan', () => {
  assert.equal(VIP_BONUS, 10);
  // Plan table: P3 sellers earn ₹310 / ₹380 / ₹490 (vs ₹300 / ₹370 / ₹440 for P2).
  assert.deepEqual(DIRECT_COMMISSION.P3, { P1: 310, P2: 380, P3: 490 });
  assert.equal(DIRECT_COMMISSION.P3.P1, DIRECT_COMMISSION.P2.P1 + VIP_BONUS);
  assert.equal(DIRECT_COMMISSION.P3.P2, DIRECT_COMMISSION.P2.P2 + VIP_BONUS);
  for (const soldPlan of ['P1', 'P2', 'P3']) {
    assert.ok(DIRECT_COMMISSION.P3[soldPlan] >= DIRECT_COMMISSION.P2[soldPlan] + VIP_BONUS, `P3 rate beats P2 on ${soldPlan}`);
  }
});

test('plan upgrades cost only the difference', () => {
  assert.equal(upgradeCost('P1', 'P2'), 200);
  assert.equal(upgradeCost('P2', 'P3'), 300);
  assert.equal(upgradeCost('P1', 'P3'), 500);
  assert.equal(upgradeCost('P2', 'P1'), 0);
  assert.equal(upgradeCost('P3', 'P3'), 0);
});

test('withdrawal fees, minimums and net payouts', () => {
  assert.deepEqual(withdrawalTerms('P1', 400), { feePct: 5, min: 300, eta: '48–72 hours', fee: 20, net: 380 });
  assert.deepEqual(withdrawalTerms('P2', 500), { feePct: 2, min: 200, eta: '24–48 hours', fee: 10, net: 490 });
  assert.deepEqual(withdrawalTerms('P3', 100), { feePct: 0, min: 100, eta: 'Same day / 24 hours', fee: 0, net: 100 });
  assert.equal(withdrawalTerms('P3', 1000).net, 1000);
});

test('monthly target bonuses', () => {
  // Plan 1 gets no bonuses
  assert.equal(bonusAwards({ planId: 'P1', salesThisMonth: 10, salesTotal: 10, daysSinceJoin: 2 }).length, 0);
  // Plan 2: ₹250 on the 10th sale only
  assert.deepEqual(bonusAwards({ planId: 'P2', salesThisMonth: 10, salesTotal: 10, daysSinceJoin: 30 }).map((a) => a.amount), [250]);
  assert.equal(bonusAwards({ planId: 'P2', salesThisMonth: 9, salesTotal: 9, daysSinceJoin: 30 }).length, 0);
  assert.equal(bonusAwards({ planId: 'P2', salesThisMonth: 11, salesTotal: 11, daysSinceJoin: 30 }).length, 0);
  // Plan 3: ₹500 on 10th, ₹1,200 on 20th
  assert.deepEqual(bonusAwards({ planId: 'P3', salesThisMonth: 10, salesTotal: 10, daysSinceJoin: 40 }).map((a) => a.amount), [500]);
  assert.deepEqual(bonusAwards({ planId: 'P3', salesThisMonth: 20, salesTotal: 20, daysSinceJoin: 40 }).map((a) => a.amount), [1200]);
});

test('Plan 3 fast-start booster: ₹200 on 3 sales within first 7 days', () => {
  const early = bonusAwards({ planId: 'P3', salesThisMonth: 3, salesTotal: 3, daysSinceJoin: 5 });
  assert.deepEqual(early.map((a) => a.amount), [200]);
  assert.equal(early[0].label, 'Fast-start booster');
  // too late
  assert.equal(bonusAwards({ planId: 'P3', salesThisMonth: 3, salesTotal: 3, daysSinceJoin: 8 }).length, 0);
  // not the 3rd sale
  assert.equal(bonusAwards({ planId: 'P3', salesThisMonth: 4, salesTotal: 4, daysSinceJoin: 4 }).length, 0);
  // only Plan 3
  assert.equal(bonusAwards({ planId: 'P2', salesThisMonth: 3, salesTotal: 3, daysSinceJoin: 2 }).length, 0);
  // 10th sale inside first 7 days unlocks both the monthly bonus and (if 3rd was missed) nothing extra
  assert.deepEqual(bonusAwards({ planId: 'P3', salesThisMonth: 10, salesTotal: 10, daysSinceJoin: 6 }).map((a) => a.amount), [500]);
});

test('access code format: prefix by package + 5 unambiguous characters', () => {
  const re = /^AI[123]-[A-HJ-NP-Z2-9]{5}$/;
  const codes = new Set();
  for (const planId of ['P1', 'P2', 'P3']) {
    for (let i = 0; i < 200; i += 1) {
      const c = newAccessCode(planId);
      assert.match(c, re, c);
      assert.ok(c.startsWith(PLANS[planId].code + '-'));
      codes.add(c);
    }
  }
  // 600 draws from 33.5M possibilities → ~0.5% birthday-collision chance, so
  // allow a few collisions but not systematic duplicates.
  assert.ok(codes.size >= 595, `expected mostly-unique codes, got ${codes.size}/600`);
  assert.equal(normalizeCode('  ai2-k7m9q '), 'AI2-K7M9Q');
});

test('customer-care math: 100 sales at plan mix ≈ ₹30k+ admin profit', () => {
  // 40 Starter, 35 Pro, 25 Master sold by Plan 2 sellers (the plan's "realistic mix")
  const total = 40 * commissionForSale({ sellerPlan: 'P2', soldPlan: 'P1', hasUpline: true }).adminNet
    + 35 * commissionForSale({ sellerPlan: 'P2', soldPlan: 'P2', hasUpline: true }).adminNet
    + 25 * commissionForSale({ sellerPlan: 'P2', soldPlan: 'P3', hasUpline: true }).adminNet;
  assert.equal(total, 30600);
});

test('date helpers', () => {
  assert.equal(monthKey(new Date(2026, 11, 17)), '2026-12');
  assert.equal(daysBetween('2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z'), 7);
});
