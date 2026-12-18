/* Self-service plan upgrade: pay the difference via UPI, submit UTR, admin approves. */

import { PLANS, PLAN_IDS, plan, upgradeCost } from '../domain.js';
import {
  esc, inr as money, icon, toast, planBadge, statusPill, fmtDateTime, copyText, openModal, setBusy,
} from '../ui.js';

const PERKS = {
  P1: ['Withdrawals: 5% fee, ₹300 minimum', 'Payouts in 48–72 hours', 'Earn ₹300–₹400 per direct sale'],
  P2: ['Withdrawals: 2% fee, ₹200 minimum', 'Payouts in 24–48 hours', 'Earn ₹300–₹440 per direct sale', '₹250 monthly bonus on 10 sales'],
  P3: ['0% withdrawal fee, ₹100 minimum', 'Priority payouts (same day / 24h)', 'Earn ₹310–₹490 per direct sale', '₹500 + ₹1,200 monthly bonuses', '₹200 fast-start booster', 'Verified Partner badge'],
};

export async function upgrade(ctx) {
  const d = await ctx.api.dashboard();
  const { user } = d;
  const payments = d.payments || [];
  const pending = payments.find((p) => p.status === 'pending');
  const history = payments.filter((p) => p.kind === 'upgrade');
  const currentIdx = PLAN_IDS.indexOf(user.plan);

  const cards = PLAN_IDS.map((id, i) => {
    const p = PLANS[id];
    const isCurrent = id === user.plan;
    const isLower = i < currentIdx;
    const cost = upgradeCost(user.plan, id);
    return `
      <div class="up-card ${isCurrent ? 'current' : ''}">
        <div class="row-between">${planBadge(id)}<span class="small muted">${esc(p.tier)}</span></div>
        <b style="font-size:19px; letter-spacing:-.02em">${esc(p.name)}</b>
        <div class="up-price">${isCurrent ? 'Current plan' : isLower ? `<span class="muted" style="font-size:20px">Included in your plan</span>` : `${money(cost)} <small>to upgrade</small>`}</div>
        <ul class="feature-list" style="margin:8px 0 12px; flex:none">
          ${PERKS[id].map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}
        </ul>
        ${isCurrent
          ? `<span class="btn btn-success btn-block" style="pointer-events:none">${icon('check')} You are here</span>`
          : isLower
            ? `<span class="btn btn-ghost btn-block" style="pointer-events:none; opacity:.6">Your plan already includes this</span>`
            : `<button class="btn btn-primary btn-block" data-upgrade="${id}" ${pending ? 'disabled' : ''}>${icon('up')} Upgrade for ${money(cost)}</button>`}
      </div>`;
  }).join('');

  return {
    title: 'Upgrade plan',
    subtitle: 'Pay only the difference — higher commissions from the moment it is approved',
    html: `
      ${pending ? `<div class="notice warn mb-3">${icon('clock')}<span><b>Upgrade payment under review.</b> You submitted ${money(pending.amount)} for ${esc(plan(pending.fromPlan).tier)} → ${esc(plan(pending.toPlan).tier)} (UTR ${esc(pending.utr)}) on ${fmtDateTime(pending.at)}. We usually verify within a few hours.</span></div>` : ''}
      <div class="upgrade-grid mb-3">${cards}</div>

      <div class="grid grid-2" style="align-items:start">
        <div class="card card-pad">
          <div class="card-head"><h3>Upgrade history</h3></div>
          ${history.length ? `
            <div class="table-wrap plain">
              <table class="table">
                <thead><tr><th>Date</th><th>Upgrade</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>${history.map((p) => `
                  <tr>
                    <td>${fmtDateTime(p.at)}</td>
                    <td>${esc(plan(p.fromPlan).tier)} → ${esc(plan(p.toPlan).tier)}<div class="small faint">UTR ${esc(p.utr)}</div></td>
                    <td class="num">${money(p.amount)}</td>
                    <td>${statusPill(p.status)}${p.reason ? `<div class="small faint">${esc(p.reason)}</div>` : ''}</td>
                  </tr>`).join('')}
                </tbody>
              </table>
            </div>` : `<div class="empty">${icon('up')}No upgrades yet. Your first upgrade will appear here.</div>`}
        </div>
        <div class="card card-pad">
          <div class="card-head"><h3>How upgrades work</h3></div>
          <ul class="feature-list" style="margin:0">
            <li>${icon('check')}<span>Choose the plan you want — you pay only the price difference.</span></li>
            <li>${icon('check')}<span>Pay that amount to the platform UPI ID shown in the payment window.</span></li>
            <li>${icon('check')}<span>Enter the 12-digit UTR reference from your UPI app so we can match the payment.</span></li>
            <li>${icon('check')}<span>Once verified, your new plan, commission rates and perks are active instantly.</span></li>
            <li>${icon('check')}<span>All commissions from future sales use your new, higher rates — nothing is locked.</span></li>
          </ul>
        </div>
      </div>`,
    mount(root, c) {
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-upgrade]');
        if (!btn) return;
        const target = btn.dataset.upgrade;
        openPayModal(c, user, target);
      });
    },
  };
}

function openPayModal(c, user, target) {
  const from = plan(user.plan);
  const to = plan(target);
  const amount = upgradeCost(user.plan, target);
  const upiId = c.settings.upiId;
  const payee = c.settings.payeeName || c.settings.brandName || 'AI SkillHub';
  const note = `AI${user.plan.slice(1)}to${target.slice(1)} ${user.mobile || ''}`.trim();
  const upiLink = `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(payee)}&am=${amount}&cu=INR&tn=${encodeURIComponent(note)}`;
  const qrSrc = c.settings.qrUrl
    ? c.settings.qrUrl
    : `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=0&data=${encodeURIComponent(upiLink)}`;

  const m = openModal(`
    <div class="modal-head">
      <h3>Upgrade to ${esc(to.tier)} · ${money(amount)}</h3>
      <button class="icon-btn" data-close aria-label="Close">${icon('x')}</button>
    </div>
    <p class="small muted">Pay the exact amount below, then enter your UTR to complete the request.</p>

    <div class="pay-box mt-2" style="gap:18px">
      <div>
        <div class="qr-frame">
          <img src="${esc(qrSrc)}" alt="UPI QR code for ${esc(payee)}" onerror="this.outerHTML='<div class=&quot;qr-placeholder&quot;>Use the UPI ID to the right →</div>'">
        </div>
        <p class="small faint center mt-1">Scan with any UPI app</p>
      </div>
      <div class="stack-sm">
        <div class="kpi" style="padding:14px">
          <div class="k-label">Amount to pay</div>
          <b style="font-size:28px">${money(amount)}</b>
          <small>${esc(from.tier)} → ${esc(to.tier)} difference</small>
        </div>
        <div class="kpi" style="padding:14px">
          <div class="k-label">UPI ID ${payee ? `· ${esc(payee)}` : ''}</div>
          <div class="row-between mt-1">
            <b class="mono" style="font-size:15px">${esc(upiId)}</b>
            <button class="btn btn-soft btn-sm" type="button" id="copy-upi">${icon('copy')} Copy</button>
          </div>
        </div>
        <a class="btn btn-ghost btn-sm" href="${esc(upiLink)}">${icon('send')} Open UPI app on this phone</a>
      </div>
    </div>

    <form id="pay-form" class="stack-sm mt-3">
      <div class="field">
        <label class="label" for="pay-utr">UTR / UPI reference number</label>
        <input class="input" id="pay-utr" name="utr" inputmode="numeric" placeholder="e.g. 451277889012" maxlength="24" required>
        <div class="error" data-error="utr" hidden></div>
        <p class="help">Find it in your UPI app under payment details — 12 digits, usually starts with 4 or 5. Add the note “${esc(note)}” while paying.</p>
      </div>
      <div class="modal-actions" style="margin-top:8px">
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="submit" class="btn btn-primary">${icon('check')} Submit UTR for verification</button>
      </div>
    </form>
  `);

  m.el.querySelector('#copy-upi').addEventListener('click', () => copyText(upiId, 'UPI ID copied'));
  const form = m.el.querySelector('#pay-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button[type="submit"]');
    const errEl = form.querySelector('[data-error="utr"]');
    const utr = form.utr.value.replace(/\s+/g, '');
    errEl.hidden = true;
    if (utr.replace(/\D/g, '').length < 6) {
      errEl.textContent = 'Enter the UTR / reference number from your UPI app (at least 6 digits).';
      errEl.hidden = false;
      return;
    }
    setBusy(btn, true, 'Submitting…');
    try {
      await c.api.submitUpgrade(target, utr);
      m.close();
      toast('Payment submitted — we will verify and activate your new plan shortly.');
      c.reload();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.hidden = false;
      setBusy(btn, false);
    }
  });
}
