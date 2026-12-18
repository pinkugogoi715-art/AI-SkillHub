/* Admin console: profit overview, payment approvals, payouts, codes, users, settings. */

import { PLANS, PLAN_IDS, plan, adminNetTable } from '../domain.js';
import {
  esc, inr as money, icon, toast, planBadge, statusPill, fmtDateTime, fmtDate, copyText,
  openModal, confirmDialog, setBusy, go,
} from '../ui.js';

const TABS = [
  ['overview', 'Overview', 'chart'],
  ['payments', 'Payments', 'qr'],
  ['withdrawals', 'Payouts', 'send'],
  ['sales', 'Sales', 'trend'],
  ['users', 'Members', 'users'],
  ['codes', 'Codes', 'code'],
  ['ledger', 'Ledger', 'wallet'],
  ['settings', 'Settings', 'settings'],
];

function promptDialog({ title, hint, label, placeholder = '', confirmLabel = 'Confirm', required = true, type = 'text' }) {
  return new Promise((resolve) => {
    const m = openModal(`
      <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-close aria-label="Close">${icon('x')}</button></div>
      ${hint ? `<p class="small muted">${esc(hint)}</p>` : ''}
      <form class="stack-sm mt-2" id="prompt-form">
        <div class="field">
          <label class="label" for="prompt-input">${esc(label)}</label>
          <input class="input" id="prompt-input" name="value" type="${esc(type)}" placeholder="${esc(placeholder)}" autocomplete="off">
          <div class="error" data-error="value" hidden></div>
        </div>
        <div class="modal-actions" style="margin-top:12px">
          <button type="button" class="btn btn-ghost" data-close>Cancel</button>
          <button type="submit" class="btn btn-primary">${esc(confirmLabel)}</button>
        </div>
      </form>
    `);
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; resolve(v); } m.close(); };
    m.el.querySelector('#prompt-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const val = e.currentTarget.value.value.trim();
      if (required && !val) {
        const err = e.currentTarget.querySelector('[data-error="value"]');
        err.textContent = 'This field is required.';
        err.hidden = false;
        return;
      }
      finish(val);
    });
    m.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) finish(null); });
    m.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') finish(null); });
    setTimeout(() => m.el.querySelector('#prompt-input')?.focus(), 30);
  });
}

export async function admin(ctx) {
  const tab = ctx.query.get('tab') || 'overview';
  const A = ctx.api.admin;
  const stats = await A.stats();

  let body = '';
  let mountFn = () => {};

  /* ------------------------------------------------------------- OVERVIEW */
  if (tab === 'overview') {
    const net = adminNetTable();
    body = `
      <div class="kpi-grid mb-3">
        <div class="kpi"><div class="k-label">${icon('chart')} Gross revenue</div><b>${money(stats.grossRevenue)}</b><small>${stats.sales} package sales${stats.pendingPayments ? ` · ${stats.pendingPayments} upgrade${stats.pendingPayments === 1 ? '' : 's'} pending` : ''}</small></div>
        <div class="kpi"><div class="k-label">${icon('trend')} Commissions paid</div><b>${money(stats.commissionPaid)}</b><small>L1 + L2 credited</small></div>
        <div class="kpi"><div class="k-label">${icon('gift')} Bonuses paid</div><b>${money(stats.bonusesPaid)}</b><small>targets &amp; boosters</small></div>
        <div class="kpi" style="border-color:rgba(52,211,153,.4); background:rgba(52,211,153,.07)"><div class="k-label">${icon('wallet')} Platform net profit</div><b class="ok">${money(stats.adminNet)}</b><small>revenue − commissions − bonuses</small></div>
      </div>

      <div class="kpi-grid mb-3">
        <div class="kpi"><div class="k-label">Members</div><b>${stats.users}</b><small>${stats.sellers} have made sales</small></div>
        <div class="kpi"><div class="k-label">Wallet liability</div><b>${money(stats.liability)}</b><small>available + pending, owed to members</small></div>
        <div class="kpi"><div class="k-label">Cash paid out</div><b>${money(stats.cashOut)}</b><small>withdrawals completed</small></div>
        <div class="kpi"><div class="k-label">Codes</div><b>${stats.codesUnused} <span class="muted" style="font-size:16px">/ ${stats.codesIssued}</span></b><small>unused / total issued</small></div>
      </div>

      ${(stats.pendingPayments || stats.pendingWithdrawals) ? `
        <div class="grid grid-2 mb-3">
          ${stats.pendingPayments ? `<a class="quick" href="#/admin?tab=payments"><span class="ico">${icon('qr')}</span><b>${stats.pendingPayments} upgrade payment${stats.pendingPayments === 1 ? '' : 's'} to verify</b><span>Match the UTR in your bank app, then approve or reject →</span></a>` : ''}
          ${stats.pendingWithdrawals ? `<a class="quick" href="#/admin?tab=withdrawals"><span class="ico">${icon('send')}</span><b>${stats.pendingWithdrawals} withdrawal${stats.pendingWithdrawals === 1 ? '' : 's'} to pay out</b><span>Send via UPI, then mark as paid with the reference →</span></a>` : ''}
        </div>` : ''}

      <div class="grid grid-2" style="align-items:start">
        <div class="card card-pad">
          <div class="card-head"><h3>Net profit per sale</h3><span class="small muted">after L1 + L2 commissions</span></div>
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Seller's plan</th>${PLAN_IDS.map((id) => `<th>Sells ${esc(PLANS[id].tier)}<br><span class="faint">${money(PLANS[id].price)}</span></th>`).join('')}</tr></thead>
              <tbody>${net.map((row) => `<tr><td>${planBadge(row.sellerPlan)} <span class="small muted">${esc(plan(row.sellerPlan).tier)}</span></td>${row.cells.map((c) => `<td class="num ok">${money(c)}</td>`).join('')}</tr>`).join('')}</tbody>
            </table>
          </div>
          <p class="small muted mt-2">When a code has no upline, the ₹20/₹30/₹40 passive amount stays with the platform. Admin-issued codes keep 100% of the price.</p>
        </div>
        <div class="card card-pad">
          <div class="card-head"><h3>Members by plan</h3></div>
          ${PLAN_IDS.map((id) => {
            const pct = stats.users ? Math.round((stats.byPlan[id] / stats.users) * 100) : 0;
            return `<div class="mb-2"><div class="row-between small mb-1"><span>${planBadge(id, { small: true })} ${esc(PLANS[id].tier)}</span><b>${stats.byPlan[id]} · ${pct}%</b></div><div class="progress"><i style="width:${pct}%"></i></div></div>`;
          }).join('')}
          <div class="notice mt-3">${icon('shield')}<span>Demo tip: approve a pending payment in <b>Payments</b> to see the member's plan update instantly. Members see the same data live.</span></div>
        </div>
      </div>`;
  }

  /* ------------------------------------------------------------- PAYMENTS */
  if (tab === 'payments') {
    const list = await A.payments('all');
    const pending = list.filter((p) => p.status === 'pending');
    body = `
      ${pending.length ? `<div class="notice warn mb-3">${icon('clock')}<span><b>${pending.length} payment${pending.length === 1 ? '' : 's'} waiting.</b> Open your UPI/bank app, confirm the UTR credit, then approve. Approving activates the upgrade immediately.</span></div>` : ''}
      <div class="card card-pad">
        <div class="card-head"><h3>Upgrade payments</h3><span class="small muted">${list.length} total</span></div>
        ${list.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Member</th><th>Upgrade</th><th>Amount</th><th>UTR</th><th>Submitted</th><th>Status</th><th></th></tr></thead>
              <tbody>${list.map((p) => `
                <tr>
                  <td><b>${esc(p.userName)}</b></td>
                  <td>${planBadge(p.fromPlan, { small: true })} → ${planBadge(p.toPlan, { small: true })}</td>
                  <td class="num">${money(p.amount)}</td>
                  <td class="mono small">${esc(p.utr)}</td>
                  <td class="small muted">${fmtDateTime(p.at)}</td>
                  <td>${statusPill(p.status)}${p.reason ? `<div class="small faint">${esc(p.reason)}</div>` : ''}</td>
                  <td>${p.status === 'pending' ? `<div class="actions"><button class="btn btn-success btn-sm" data-approve-pay="${p.id}">${icon('check')} Approve</button><button class="btn btn-danger btn-sm" data-reject-pay="${p.id}">Reject</button></div>` : `<span class="small faint">${p.processedAt ? fmtDateTime(p.processedAt) : ''}</span>`}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<div class="empty">${icon('qr')}No upgrade payments yet. When members submit a UTR they appear here.</div>`}
      </div>`;
    mountFn = (root) => {
      root.addEventListener('click', async (e) => {
        const okBtn = e.target.closest('[data-approve-pay]');
        const noBtn = e.target.closest('[data-reject-pay]');
        if (okBtn) {
          const p = list.find((x) => x.id === okBtn.dataset.approvePay);
          const ok = await confirmDialog({ title: 'Approve payment?', message: `Confirm that UTR ${p.utr} for ${money(p.amount)} from ${p.userName} is credited in your account. Their plan will move to ${plan(p.toPlan).tier}.`, confirmLabel: 'Yes, approve' });
          if (!ok) return;
          try { await A.approvePayment(p.id); toast(`${p.userName} upgraded to ${plan(p.toPlan).tier}.`); ctx.reload(); } catch (err) { toast(err.message, 'error'); }
        }
        if (noBtn) {
          const p = list.find((x) => x.id === noBtn.dataset.rejectPay);
          const reason = await promptDialog({ title: 'Reject payment', hint: `Reject the ${money(p.amount)} upgrade request from ${p.userName}.`, label: 'Reason (shown to member)', placeholder: 'Payment not found in bank statement', confirmLabel: 'Reject payment' });
          if (reason === null) return;
          try { await A.rejectPayment(p.id, reason || 'Not verified'); toast('Payment rejected.'); ctx.reload(); } catch (err) { toast(err.message, 'error'); }
        }
      });
    };
  }

  /* ---------------------------------------------------------- WITHDRAWALS */
  if (tab === 'withdrawals') {
    const list = await A.withdrawals('all');
    const pending = list.filter((w) => w.status === 'pending');
    body = `
      ${pending.length ? `<div class="notice warn mb-3">${icon('send')}<span><b>${pending.length} payout${pending.length === 1 ? '' : 's'} to send.</b> Transfer the net amount to the member's UPI ID, then mark it paid with the UPI reference for your records.</span></div>` : ''}
      <div class="card card-pad">
        <div class="card-head"><h3>Withdrawal requests</h3><span class="small muted">${list.length} total</span></div>
        ${list.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Member</th><th>UPI ID</th><th>Requested</th><th>Net payout</th><th>Status</th><th></th></tr></thead>
              <tbody>${list.map((w) => `
                <tr>
                  <td><b>${esc(w.userName)}</b> ${planBadge(w.plan, { small: true })}</td>
                  <td class="mono small">${esc(w.upiId)}<div><button class="btn btn-ghost btn-sm" data-copy-upi="${esc(w.upiId)}" style="padding:2px 8px;margin-top:4px">${icon('copy')} Copy</button></div></td>
                  <td class="small muted">${fmtDateTime(w.requestedAt)}</td>
                  <td class="num">${money(w.net)}<div class="small faint">req ${money(w.amount)} · fee ${money(w.fee)} (${w.feePct}%)</div></td>
                  <td>${statusPill(w.status)}${w.ref ? `<div class="small faint">Ref ${esc(w.ref)}</div>` : ''}${w.reason ? `<div class="small faint">${esc(w.reason)}</div>` : ''}</td>
                  <td>${w.status === 'pending' ? `<div class="actions"><button class="btn btn-success btn-sm" data-pay-wd="${w.id}">${icon('check')} Mark paid</button><button class="btn btn-danger btn-sm" data-reject-wd="${w.id}">Reject</button></div>` : `<span class="small faint">${w.processedAt ? fmtDateTime(w.processedAt) : ''}</span>`}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<div class="empty">${icon('send')}No withdrawal requests yet.</div>`}
      </div>`;
    mountFn = (root) => {
      root.addEventListener('click', async (e) => {
        const copy = e.target.closest('[data-copy-upi]');
        if (copy) copyText(copy.dataset.copyUpi, 'UPI ID copied');
        const pay = e.target.closest('[data-pay-wd]');
        if (pay) {
          const w = list.find((x) => x.id === pay.dataset.payWd);
          const ref = await promptDialog({ title: 'Mark withdrawal as paid', hint: `Send ${money(w.net)} to ${w.upiId} (${w.userName}) and enter the UPI transaction reference below.`, label: 'UPI transaction reference', placeholder: 'e.g. 451298765432', confirmLabel: 'Mark as paid' });
          if (ref === null) return;
          try { await A.markWithdrawalPaid(w.id, ref); toast(`Payout of ${money(w.net)} marked paid.`); ctx.reload(); } catch (err) { toast(err.message, 'error'); }
        }
        const rej = e.target.closest('[data-reject-wd]');
        if (rej) {
          const w = list.find((x) => x.id === rej.dataset.rejectWd);
          const reason = await promptDialog({ title: 'Reject withdrawal', hint: `The full ${money(w.amount)} will be returned to ${w.userName}'s wallet.`, label: 'Reason (shown to member)', placeholder: 'Incorrect UPI ID', confirmLabel: 'Reject & refund' });
          if (reason === null) return;
          try { await A.rejectWithdrawal(w.id, reason || 'Rejected by admin'); toast('Withdrawal rejected — amount returned to wallet.'); ctx.reload(); } catch (err) { toast(err.message, 'error'); }
        }
      });
    };
  }

  /* ---------------------------------------------------------------- SALES */
  if (tab === 'sales') {
    const list = await A.sales(200);
    body = `
      <div class="card card-pad">
        <div class="card-head"><h3>All package sales</h3><span class="small muted">${list.length} recent</span></div>
        ${list.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Date</th><th>Buyer</th><th>Seller</th><th>Package</th><th>Price</th><th>L1</th><th>L2</th><th>Your net</th></tr></thead>
              <tbody>${list.map((s) => `
                <tr>
                  <td class="small muted">${fmtDate(s.at)}</td>
                  <td><b>${esc(s.buyerName)}</b><div class="small faint mono">${esc(s.code)}</div></td>
                  <td>${esc(s.sellerName)}${s.sellerPlan ? ` ${planBadge(s.sellerPlan, { small: true })}` : ' <span class="badge badge-gold badge-sm">Direct</span>'}</td>
                  <td>${planBadge(s.plan, { small: true })} <span class="small muted">${money(s.price)}</span></td>
                  <td class="num">${money(s.price)}</td>
                  <td class="num muted">${money(s.l1)}</td>
                  <td class="num muted">${money(s.l2)}</td>
                  <td class="num ok">${money(s.adminNet)}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<div class="empty">${icon('trend')}No sales yet.</div>`}
      </div>`;
  }

  /* ---------------------------------------------------------------- USERS */
  if (tab === 'users') {
    const users = await A.users();
    body = `
      <div class="card card-pad">
        <div class="card-head"><h3>Members</h3><span class="small muted">${users.length} accounts</span></div>
        <div class="table-wrap plain">
          <table class="table">
            <thead><tr><th>Member</th><th>Contact</th><th>Joined</th><th>Plan</th><th>Wallet</th><th>Sales / Team</th><th>Status</th><th></th></tr></thead>
            <tbody>${users.map((u) => `
              <tr>
                <td><b>${esc(u.name)}</b>${u.role === 'admin' ? ' <span class="badge badge-gold badge-sm">Admin</span>' : ''}</td>
                <td class="small">${esc(u.email)}<div class="faint">${esc(u.mobile)}</div></td>
                <td class="small muted">${fmtDate(u.joinedAt)}</td>
                <td>
                  <select class="select" style="padding:6px 30px 6px 10px; font-size:13px; width:auto" data-set-plan="${u.id}">
                    ${PLAN_IDS.map((id) => `<option value="${id}" ${u.plan === id ? 'selected' : ''}>${esc(PLANS[id].tier)} · ${money(PLANS[id].price)}</option>`).join('')}
                  </select>
                </td>
                <td class="num">${money(u.wallet.available)}<div class="small faint">pending ${money(u.wallet.pending)}</div></td>
                <td class="small">${u.salesCount} sales<div class="faint">${u.referrals} referrals</div></td>
                <td>${statusPill(u.status)}</td>
                <td>${u.role === 'admin' ? '<span class="small faint">—</span>' : `<button class="btn ${u.status === 'blocked' ? 'btn-success' : 'btn-danger'} btn-sm" data-toggle-block="${u.id}" data-blocked="${u.status === 'blocked'}">${u.status === 'blocked' ? 'Unblock' : 'Block'}</button>`}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
        <p class="small muted mt-2">Changing a member's plan here is for support/offline cases. Normal upgrades go through the Payments tab.</p>
      </div>`;
    mountFn = (root) => {
      root.addEventListener('change', async (e) => {
        const sel = e.target.closest('[data-set-plan]');
        if (!sel) return;
        const u = users.find((x) => x.id === sel.dataset.setPlan);
        const target = sel.value;
        const ok = await confirmDialog({ title: 'Change plan manually?', message: `Move ${u.name} from ${plan(u.plan).tier} to ${plan(target).tier} without a recorded payment. Use this only for offline/UPI-manual cases.`, confirmLabel: 'Change plan' });
        if (!ok) { sel.value = u.plan; return; }
        try { await A.setPlan(u.id, target); toast(`${u.name} is now on ${plan(target).tier}.`); ctx.reload(); } catch (err) { toast(err.message, 'error'); sel.value = u.plan; }
      });
      root.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-toggle-block]');
        if (!btn) return;
        const blocked = btn.dataset.blocked === 'true';
        try { await A.setBlocked(btn.dataset.toggleBlock, !blocked); toast(blocked ? 'Member unblocked.' : 'Member blocked.'); ctx.reload(); } catch (err) { toast(err.message, 'error'); }
      });
    };
  }

  /* ---------------------------------------------------------------- CODES */
  if (tab === 'codes') {
    const [list, users] = await Promise.all([A.codes(), A.users()]);
    const unused = list.filter((c) => !c.isUsed);
    body = `
      <div class="grid grid-2 mb-3" style="align-items:start">
        <div class="card card-pad">
          <div class="card-head"><h3>Generate direct (admin) codes</h3></div>
          <p class="small muted mb-2">Admin codes have no seller behind them — the full package price stays with the platform. Use these for direct sales or to seed new partners.</p>
          <form id="admin-gen" class="row wrap" style="align-items:flex-end; gap:12px">
            <div class="field grow" style="min-width:170px">
              <label class="label" for="ag-plan">Package</label>
              <select class="select" id="ag-plan" name="plan">${PLAN_IDS.map((id) => `<option value="${id}">${esc(PLANS[id].tier)} · ${money(PLANS[id].price)}</option>`).join('')}</select>
            </div>
            <div class="field" style="width:96px">
              <label class="label" for="ag-qty">Qty</label>
              <select class="select" id="ag-qty" name="qty">${[1, 2, 5, 10, 25, 50].map((n) => `<option>${n}</option>`).join('')}</select>
            </div>
            <button class="btn btn-primary" type="submit">${icon('spark')} Generate</button>
          </form>
        </div>
        <div class="card card-pad">
          <div class="card-head"><h3>Issue codes for a member</h3></div>
          <p class="small muted mb-2">Assign codes to a specific member (e.g. after an offline payment). Their plan's commission applies when sold.</p>
          <form id="admin-gen-member" class="row wrap" style="align-items:flex-end; gap:12px">
            <div class="field grow" style="min-width:170px">
              <label class="label" for="am-user">Member</label>
              <select class="select" id="am-user" name="owner">${users.map((u) => `<option value="${u.id}">${esc(u.name)} · ${esc(plan(u.plan).tier)}</option>`).join('')}</select>
            </div>
            <div class="field" style="width:120px">
              <label class="label" for="am-plan">Package</label>
              <select class="select" id="am-plan" name="plan">${PLAN_IDS.map((id) => `<option value="${id}">${esc(PLANS[id].tier)}</option>`).join('')}</select>
            </div>
            <div class="field" style="width:84px">
              <label class="label" for="am-qty">Qty</label>
              <select class="select" id="am-qty" name="qty">${[1, 2, 5, 10].map((n) => `<option>${n}</option>`).join('')}</select>
            </div>
            <button class="btn btn-soft" type="submit">Generate</button>
          </form>
        </div>
      </div>

      <div class="card card-pad">
        <div class="card-head"><h3>All codes</h3><span class="small muted">${unused.length} unused / ${list.length} total</span></div>
        <div class="table-wrap plain">
          <table class="table">
            <thead><tr><th>Code</th><th>Package</th><th>Owner</th><th>Created</th><th>Status</th><th></th></tr></thead>
            <tbody>${list.map((c) => `
              <tr>
                <td class="mono"><b>${esc(c.code)}</b></td>
                <td>${planBadge(c.plan, { small: true })} <span class="small muted">${money(plan(c.plan).price)}</span></td>
                <td>${c.ownerId ? esc(c.ownerName) : '<span class="badge badge-gold badge-sm">Admin direct</span>'}</td>
                <td class="small muted">${fmtDate(c.createdAt)}</td>
                <td>${c.isUsed ? `<span class="pill pill-muted">Used ${fmtDate(c.usedAt)}</span>` : '<span class="pill pill-ok">Unused</span>'}</td>
                <td>${c.isUsed ? '' : `<button class="btn btn-danger btn-sm" data-revoke="${esc(c.code)}">Revoke</button>`}</td>
              </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
    mountFn = (root) => {
      root.querySelector('#admin-gen').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('button[type="submit"]');
        setBusy(btn, true, 'Generating…');
        try {
          const made = await A.createCodes({ planId: f.plan.value, qty: Number(f.qty.value), ownerId: null });
          toast(`${made.length} direct code${made.length === 1 ? '' : 's'} created.`);
          ctx.reload();
        } catch (err) { toast(err.message, 'error'); setBusy(btn, false); }
      });
      root.querySelector('#admin-gen-member').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('button[type="submit"]');
        setBusy(btn, true, '…');
        try {
          const made = await A.createCodes({ planId: f.plan.value, qty: Number(f.qty.value), ownerId: f.owner.value });
          toast(`${made.length} code${made.length === 1 ? '' : 's'} assigned to ${users.find((u) => u.id === f.owner.value)?.name || 'member'}.`);
          ctx.reload();
        } catch (err) { toast(err.message, 'error'); setBusy(btn, false); }
      });
      root.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-revoke]');
        if (!btn) return;
        const ok = await confirmDialog({ title: 'Revoke this code?', message: `Code ${btn.dataset.revoke} will stop working immediately.`, confirmLabel: 'Revoke code', danger: true });
        if (!ok) return;
        try { await A.revokeCode(btn.dataset.revoke); toast('Code revoked.'); ctx.reload(); } catch (err) { toast(err.message, 'error'); }
      });
    };
  }

  /* --------------------------------------------------------------- LEDGER */
  if (tab === 'ledger') {
    const entries = await A.ledger(300);
    body = `
      <div class="card card-pad">
        <div class="card-head"><h3>Wallet ledger — all members</h3><span class="small muted">latest ${entries.length}</span></div>
        ${entries.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Date</th><th>Member</th><th>Type</th><th>Description</th><th>Amount</th></tr></thead>
              <tbody>${entries.map((l) => `
                <tr>
                  <td class="small muted">${fmtDateTime(l.at)}</td>
                  <td>${esc(l.userName)}</td>
                  <td><span class="badge badge-sm ${l.type === 'commission_l1' ? 'badge-gold' : l.type === 'commission_l2' ? 'badge-plan badge-pro' : l.type === 'bonus' ? 'badge-plan badge-master' : 'badge-plan badge-starter'}">${esc(l.type.replace(/_/g, ' '))}</span></td>
                  <td class="small">${esc(l.label)}</td>
                  <td class="num ${l.amount > 0 ? 'pos' : l.amount < 0 ? 'neg' : 'muted'}">${l.amount > 0 ? '+' : ''}${l.amount === 0 ? '—' : money(l.amount)}</td>
                </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<div class="empty">${icon('wallet')}No ledger entries yet.</div>`}
      </div>`;
  }

  /* ------------------------------------------------------------- SETTINGS */
  if (tab === 'settings') {
    const s = await A.settings();
    body = `
      <div class="card card-pad" style="max-width:720px">
        <div class="card-head"><h3>Payment &amp; contact settings</h3></div>
        <form id="settings-form" class="stack">
          <div class="form-grid">
            <div class="field">
              <label class="label" for="s-upi">Platform UPI ID (pay-in)</label>
              <input class="input mono" id="s-upi" name="upiId" value="${esc(s.upiId || '')}" placeholder="yourbrand@okaxis" required>
              <p class="help">Shown to members and buyers. All package and upgrade payments land here.</p>
            </div>
            <div class="field">
              <label class="label" for="s-payee">Payee name (as in bank)</label>
              <input class="input" id="s-payee" name="payeeName" value="${esc(s.payeeName || '')}" placeholder="AI SkillHub" required>
            </div>
            <div class="field">
              <label class="label" for="s-wa">Support WhatsApp (with country code)</label>
              <input class="input" id="s-wa" name="supportWhatsapp" value="${esc(s.supportWhatsapp || '')}" placeholder="919876543210">
            </div>
            <div class="field">
              <label class="label" for="s-max">Max unused codes per member</label>
              <input class="input" id="s-max" name="maxUnusedCodes" type="number" min="1" max="200" value="${esc(s.maxUnusedCodes || 25)}">
            </div>
            <div class="field full">
              <label class="label" for="s-admin">Admin emails (comma separated)</label>
              <input class="input" id="s-admin" name="adminEmails" value="${esc((s.adminEmails || []).join(', '))}" placeholder="you@example.com">
              <p class="help">Accounts signing up with these emails get admin access.</p>
            </div>
            <div class="field full">
              <label class="label" for="s-qr">Custom QR image URL (optional)</label>
              <input class="input" id="s-qr" name="qrUrl" value="${esc(s.qrUrl || '')}" placeholder="https://.../my-upi-qr.png">
              <p class="help">Upload your bank/GPay QR screenshot somewhere public and paste the link. Leave empty to auto-generate a QR from the UPI ID.</p>
            </div>
          </div>
          <div class="row wrap">
            <button class="btn btn-primary" type="submit">${icon('check')} Save settings</button>
            ${ctx.api.mode === 'demo' ? `<button class="btn btn-danger" type="button" id="reset-demo">Reset demo data</button>` : ''}
          </div>
        </form>
      </div>`;
    mountFn = (root) => {
      root.querySelector('#settings-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = e.currentTarget;
        const btn = f.querySelector('button[type="submit"]');
        setBusy(btn, true, 'Saving…');
        try {
          await A.saveSettings({
            upiId: f.upiId.value.trim(),
            payeeName: f.payeeName.value.trim(),
            supportWhatsapp: f.supportWhatsapp.value.replace(/\D/g, ''),
            maxUnusedCodes: Math.max(1, Math.min(200, Number(f.maxUnusedCodes.value) || 25)),
            adminEmails: f.adminEmails.value.split(',').map((x) => x.trim()).filter(Boolean),
            qrUrl: f.qrUrl.value.trim(),
          });
          toast('Settings saved.');
          ctx.reload();
        } catch (err) { toast(err.message, 'error'); setBusy(btn, false); }
      });
      root.querySelector('#reset-demo')?.addEventListener('click', async () => {
        const ok = await confirmDialog({ title: 'Reset demo data?', message: 'This wipes all demo users, codes, sales and wallets, and reloads the sample data. Only available in offline demo mode.', confirmLabel: 'Reset everything', danger: true });
        if (ok) A.reset();
      });
    };
  }

  const tabsHtml = TABS.map(([id, label, ic]) => {
    let count = '';
    if (id === 'payments' && stats.pendingPayments) count = `<span class="count">${stats.pendingPayments}</span>`;
    if (id === 'withdrawals' && stats.pendingWithdrawals) count = `<span class="count">${stats.pendingWithdrawals}</span>`;
    return `<a class="tab ${tab === id ? 'active' : ''}" href="#/admin?tab=${id}">${icon(ic)} ${esc(label)} ${count}</a>`;
  }).join('');

  return {
    title: 'Admin console',
    subtitle: 'Operations, payments & platform profit',
    admin: true,
    html: `<div class="tabs">${tabsHtml}</div>${body}`,
    mount(root, c) { mountFn(root, c); },
  };
}
