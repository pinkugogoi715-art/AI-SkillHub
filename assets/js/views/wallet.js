/* Wallet, withdrawals and full ledger. */

import { plan, withdrawalTerms } from '../domain.js';
import {
  esc, inr as money, icon, toast, planBadge, statusPill, fmtDateTime, fmtDate, setBusy,
} from '../ui.js';
import { activityRows } from './dashboard.js';

export async function wallet(ctx) {
  const d = await ctx.api.dashboard();
  const { user } = d;
  const terms = withdrawalTerms(user.plan, user.wallet.available);
  const p = plan(user.plan);
  const pending = d.withdrawals.filter((w) => w.status === 'pending');
  const canWithdraw = user.wallet.available >= terms.min;
  const savedUpi = localStorage.getItem('aiskillhub.upi') || '';

  return {
    title: 'Wallet & withdrawals',
    subtitle: `${p.tier} plan · ${terms.feePct === 0 ? '0% withdrawal fee' : `${terms.feePct}% withdrawal fee`} · min ${money(terms.min)} · ${esc(terms.eta)}`,
    html: `
      <div class="wallet-grid mb-3">
        <div class="wallet-card">
          <div class="wc-label">${icon('wallet')} Available balance</div>
          <div class="wc-amt">${money(user.wallet.available)}</div>
          <div class="wc-sub">Earned lifetime: ${money(user.wallet.lifetimeEarned)}</div>
          <div class="wc-split">
            <div><span>Available</span><b>${money(user.wallet.available)}</b></div>
            <div><span>Pending payout</span><b>${money(user.wallet.pending)}</b></div>
            <div><span>Withdrawal fee</span><b>${terms.feePct}%</b></div>
          </div>
        </div>

        <div class="card card-pad">
          <div class="card-head"><h3>Withdraw to UPI</h3>${planBadge(user.plan)}</div>
          ${canWithdraw ? `
            <form id="wd-form" class="stack-sm">
              <div class="field">
                <label class="label" for="wd-amt">Amount (₹)</label>
                <div class="row">
                  <input class="input" id="wd-amt" name="amount" type="number" inputmode="numeric" min="${terms.min}" max="${user.wallet.available}" step="1" value="${user.wallet.available}" required>
                  <button type="button" class="btn btn-ghost btn-sm" id="wd-max">Max</button>
                </div>
                <div class="error" data-error="amount" hidden></div>
              </div>
              <div class="field">
                <label class="label" for="wd-upi">Your UPI ID</label>
                <input class="input" id="wd-upi" name="upiId" placeholder="yourname@okaxis" autocomplete="off" value="${esc(savedUpi)}" required>
                <div class="error" data-error="upiId" hidden></div>
                <p class="help">Payouts are sent only to a UPI ID registered in your own name.</p>
              </div>
              <div class="calc-out" style="grid-template-columns:1fr 1fr 1fr">
                <div class="out" style="padding:12px"><span>Amount</span><b id="wd-out-amt" style="font-size:19px">${money(user.wallet.available)}</b></div>
                <div class="out" style="padding:12px"><span>Fee (${terms.feePct}%)</span><b id="wd-out-fee" style="font-size:19px">${money(terms.fee)}</b></div>
                <div class="out" style="padding:12px"><span>You receive</span><b id="wd-out-net" style="font-size:19px" class="ok">${money(terms.net)}</b></div>
              </div>
              <button class="btn btn-primary btn-block" type="submit">${icon('send')} Request withdrawal</button>
              <p class="help center">Processed in ${esc(terms.eta)} after a quick verification.</p>
            </form>
          ` : `
            <div class="empty" style="padding:14px 0">
              ${icon('lock')}
              <b style="display:block;color:var(--text);margin-bottom:6px">${money(terms.min - user.wallet.available)} away from your next withdrawal</b>
              Minimum withdrawal on the ${esc(p.tier)} plan is ${money(terms.min)}. Keep selling — every sale is credited instantly.
              ${user.plan !== 'P3' ? `<div class="mt-2"><a class="btn btn-soft btn-sm" href="#/app/upgrade">Lower minimum & fees on a higher plan</a></div>` : ''}
            </div>`}
        </div>
      </div>

      ${pending.length ? `
        <div class="card card-pad mb-3">
          <div class="card-head"><h3>Pending payouts</h3><span class="pill pill-warn">${pending.length} in review</span></div>
          ${pending.map((w) => `
            <div class="row-between" style="padding:10px 0; border-bottom:1px solid var(--line)">
              <div><b>${money(w.net)}</b> <span class="small muted">to ${esc(w.upiId)}</span><div class="small faint">Requested ${fmtDateTime(w.requestedAt)} · amount ${money(w.amount)} · fee ${money(w.fee)}</div></div>
              ${statusPill(w.status)}
            </div>`).join('')}
        </div>` : ''}

      <div class="grid grid-2" style="align-items:start">
        <div class="card card-pad">
          <div class="card-head"><h3>Withdrawal history</h3></div>
          ${d.withdrawals.length ? `
            <div class="table-wrap plain">
              <table class="table">
                <thead><tr><th>Date</th><th>Amount</th><th>Net</th><th>Status</th></tr></thead>
                <tbody>
                  ${d.withdrawals.map((w) => `
                    <tr>
                      <td>${fmtDate(w.requestedAt)}<div class="small faint">${esc(w.upiId)}</div></td>
                      <td class="num">${money(w.amount)}<div class="small faint">fee ${money(w.fee)}</div></td>
                      <td class="num pos">${money(w.net)}</td>
                      <td>${statusPill(w.status)}${w.ref ? `<div class="small faint">Ref ${esc(w.ref)}</div>` : ''}${w.reason ? `<div class="small faint">${esc(w.reason)}</div>` : ''}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>` : `<div class="empty">${icon('wallet')}No withdrawals yet.</div>`}
        </div>

        <div class="card card-pad">
          <div class="card-head"><h3>Full wallet ledger</h3><span class="small muted">${d.ledger.length} entries</span></div>
          <div style="max-height:420px; overflow-y:auto; padding-right:4px">
            ${activityRows(d.ledger, 100)}
          </div>
        </div>
      </div>`,
    mount(root, c) {
      const form = root.querySelector('#wd-form');
      if (!form) return;
      const amt = form.querySelector('#wd-amt');
      const draw = () => {
        const t = withdrawalTerms(user.plan, amt.value);
        root.querySelector('#wd-out-amt').textContent = money(Number(amt.value) || 0);
        root.querySelector('#wd-out-fee').textContent = money(t.fee);
        root.querySelector('#wd-out-net').textContent = money(t.net);
      };
      amt.addEventListener('input', draw);
      root.querySelector('#wd-max').addEventListener('click', () => { amt.value = user.wallet.available; draw(); });
      draw();
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const amount = Number(amt.value);
        const upiId = form.upiId.value.trim();
        let bad = false;
        const setErr = (name, msg) => {
          const el = form.querySelector(`[data-error="${name}"]`);
          if (el) { el.textContent = msg; el.hidden = !msg; }
          form[name]?.classList.toggle('invalid', Boolean(msg));
        };
        setErr('amount', ''); setErr('upiId', '');
        if (!Number.isFinite(amount) || amount < terms.min) { setErr('amount', `Minimum withdrawal is ${money(terms.min)}.`); bad = true; }
        if (amount > user.wallet.available) { setErr('amount', 'Amount exceeds your available balance.'); bad = true; }
        if (!/^[\w.\-]{2,}@[a-zA-Z]{2,}$/.test(upiId)) { setErr('upiId', 'Enter a valid UPI ID like name@okaxis.'); bad = true; }
        if (bad) return;
        setBusy(btn, true, 'Submitting…');
        try {
          localStorage.setItem('aiskillhub.upi', upiId);
          const w = await c.api.requestWithdrawal({ amount, upiId });
          toast(`Withdrawal request for ${money(w.net)} submitted.`);
          c.reload();
        } catch (err) {
          toast(err.message, 'error');
          setBusy(btn, false);
        }
      });
    },
  };
}

