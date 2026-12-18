/* Logged-in partner pages: overview, codes, sales, team. */

import {
  PLANS, PLAN_IDS, BONUS_RULES, PASSIVE_COMMISSION, LIMITS, plan, withdrawalTerms,
  upgradeCost, monthKey, daysBetween,
} from '../domain.js';
import {
  esc, inr as money, icon, toast, copyText, planBadge, statusPill, timeAgo, fmtDate,
  fmtDateTime, openModal, setBusy, $, $$,
} from '../ui.js';

const inviteLink = (code) => `${location.origin}${location.pathname}#/signup?code=${encodeURIComponent(code || '')}`;

function waShare(text) {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function ledgerIcon(type) {
  if (type === 'commission_l1') return 'trend';
  if (type === 'commission_l2') return 'users';
  if (type === 'bonus') return 'gift';
  if (type.startsWith('withdrawal')) return 'wallet';
  return 'spark';
}

export function activityRows(entries, limit = 6) {
  if (!entries.length) return `<div class="empty">${icon('clock')}No wallet activity yet. Your first sale will show up here.</div>`;
  return entries.slice(0, limit).map((e) => `
    <div class="row" style="padding:11px 0; border-bottom:1px solid var(--line)">
      <span class="icon-btn" style="pointer-events:none">${icon(ledgerIcon(e.type))}</span>
      <div class="grow" style="min-width:0">
        <div style="font-weight:600; font-size:14px">${esc(e.label)}</div>
        <div class="small faint">${esc(fmtDateTime(e.at))}</div>
      </div>
      <b class="num ${e.amount > 0 ? 'pos' : e.amount < 0 ? 'neg' : 'muted'}" style="white-space:nowrap">${e.amount > 0 ? '+' : ''}${e.amount === 0 ? '—' : money(e.amount)}</b>
    </div>`).join('');
}

/* ============================================================== OVERVIEW == */

export async function overview(ctx) {
  const d = await ctx.api.dashboard();
  const { user, totals } = d;
  const p = plan(user.plan);
  const activeCode = d.codes.find((c) => !c.isUsed && c.plan === user.plan) || d.codes.find((c) => !c.isUsed);
  const link = activeCode ? inviteLink(activeCode.code) : '';
  const rules = BONUS_RULES[user.plan];
  const monthSales = user.counters?.salesThisMonth || 0;
  const totalEarned = user.wallet.lifetimeEarned;

  const nextTarget = [...(rules.monthly || [])].sort((a, b) => a.sales - b.sales)
    .find((r) => monthSales < r.sales);
  const targetSales = nextTarget ? nextTarget.sales : (rules.monthly.at(-1)?.sales || 0);
  const pct = targetSales ? Math.min(100, Math.round((monthSales / targetSales) * 100)) : 0;

  let bonusCard = '';
  if (!rules.monthly.length) {
    bonusCard = `
      <div class="card card-pad">
        <div class="card-head"><h3>Monthly target bonus</h3>${planBadge(user.plan)}</div>
        <p class="muted small">Starter members don't have monthly bonuses yet. Upgrade to Pro to unlock <b>₹250 on 10 sales</b> every month — and higher commissions on every sale.</p>
        <a class="btn btn-soft mt-2" href="#/app/upgrade">Upgrade to Pro · ${money(upgradeCost(user.plan, 'P2'))} ${icon('arrow')}</a>
      </div>`;
  } else {
    const fast = rules.fastStart;
    const joinedDays = daysBetween(user.joinedAt, new Date());
    const fastDone = Boolean(user.bonuses?.[monthKey()]?.includes(fast?.label || '__'));
    bonusCard = `
      <div class="card card-pad">
        <div class="card-head"><h3>Monthly target</h3><span class="badge badge-plan badge-${p.tier.toLowerCase()}">${esc(p.tier)}</span></div>
        ${nextTarget ? `
          <div class="row-between small mb-1"><span class="muted">${monthSales} of ${nextTarget.sales} sales this month</span><b>${money(nextTarget.amount)} bonus</b></div>
          <div class="progress"><i style="width:${pct}%"></i></div>
          <p class="small muted mt-2">${nextTarget.sales - monthSales} more sale${nextTarget.sales - monthSales === 1 ? '' : 's'} to unlock your <b>${esc(nextTarget.label)}</b>. Resets on the 1st of every month.</p>
        ` : `<p class="small ok"><b>All monthly targets unlocked.</b> Every extra sale this month still pays your full direct commission.</p>`}
        ${fast ? `
          <div class="notice ${fastDone ? 'ok' : 'warn'} mt-2">${icon('spark')}<span>${fastDone ? `<b>Fast-start booster claimed.</b> ${money(fast.amount)} bonus credited.` : `<b>Fast-start booster:</b> make ${fast.sales} sales within your first ${fast.days} days to earn an extra ${money(fast.amount)}.`}</span></div>` : ''}
      </div>`;
  }

  return {
    title: `Hi, ${user.name.split(' ')[0]} 👋`,
    subtitle: `${p.tier} partner · ${p.name}`,
    html: `
      <div class="wallet-grid">
        <div class="wallet-card">
          <div class="wc-label">${icon('wallet')} Available to withdraw</div>
          <div class="wc-amt">${money(user.wallet.available)}</div>
          <div class="wc-sub">${p.tier} plan · ${withdrawalTerms(user.plan, user.wallet.available).feePct === 0 ? '0% withdrawal fee' : `${withdrawalTerms(user.plan, 0).feePct}% withdrawal fee`} · min ${money(withdrawalTerms(user.plan, 0).min)}</div>
          <div class="wc-split">
            <div><span>Pending payout</span><b>${money(user.wallet.pending)}</b></div>
            <div><span>Lifetime earned</span><b>${money(totalEarned)}</b></div>
            <div><span>This month</span><b>${monthSales} sale${monthSales === 1 ? '' : 's'}</b></div>
          </div>
          <div class="wc-actions">
            <a class="btn solid" href="#/app/wallet">${icon('down')} Withdraw to UPI</a>
            <a class="btn" href="#/app/codes">${icon('code')} Generate codes</a>
            ${user.plan !== 'P3' ? `<a class="btn" href="#/app/upgrade">${icon('up')} Upgrade plan</a>` : ''}
          </div>
        </div>

        <div class="card card-pad">
          <div class="card-head"><h3>Your invite link</h3>${user.plan === 'P3' ? '<span class="badge badge-gold">' + icon('award') + ' Verified Partner</span>' : ''}</div>
          ${activeCode ? `
            <p class="small muted mb-1">Share this link. It pre-fills your access code <span class="mono" style="color:#c9bcff">${esc(activeCode.code)}</span> on the signup page, so every signup is credited to you.</p>
            <div class="ref-box"><input class="input" readonly value="${esc(link)}" id="invite-link"><button class="btn btn-soft btn-icon" data-copy="${esc(link)}" aria-label="Copy link">${icon('copy')}</button></div>
            <div class="row mt-2 wrap">
              <a class="btn btn-success btn-sm" target="_blank" rel="noopener" href="${esc(waShare(`Join AI SkillHub with my access code ${activeCode.code} and learn AI from scratch.\n\nPay & activate here: ${link}`))}">${icon('whatsapp')} Share on WhatsApp</a>
              <a class="btn btn-ghost btn-sm" href="#/app/codes">${icon('code')} All my codes</a>
            </div>
            <p class="help mt-2">Buyer pays ${money(plan(activeCode.plan).price)} for ${esc(plan(activeCode.plan).tier)} to UPI <span class="mono">${esc(ctx.settings.upiId)}</span>, then activates with this code. Your commission is credited instantly.</p>
          ` : `
            <p class="small muted mb-2">You don't have an unused access code right now. Generate one for free and start sharing your link.</p>
            <a class="btn btn-primary" href="#/app/codes">${icon('code')} Generate my first code</a>
          `}
        </div>
      </div>

      <div class="kpi-grid mt-3">
        <div class="kpi">
          <div class="k-label">${icon('trend')} Direct commission</div>
          <b>${money(totals.l1)}</b>
          <small>${totals.salesCount} sale${totals.salesCount === 1 ? '' : 's'} · L1</small>
        </div>
        <div class="kpi">
          <div class="k-label">${icon('users')} Passive income</div>
          <b>${money(totals.l2)}</b>
          <small>${d.team.length} team member${d.team.length === 1 ? '' : 's'} · L2</small>
        </div>
        <div class="kpi">
          <div class="k-label">${icon('gift')} Bonuses earned</div>
          <b>${money(totals.bonus)}</b>
          <small>targets &amp; boosters</small>
        </div>
        <div class="kpi">
          <div class="k-label">${icon('spark')} Next sale earns</div>
          <b class="grad-text">${money(PLANS[user.plan] ? directFor(user.plan) : 0)}</b>
          <small>sell ${esc(plan(activeCode?.plan || user.plan).tier)} package</small>
        </div>
      </div>

      <div class="grid grid-2 mt-3" style="align-items:start">
        ${bonusCard}
        <div class="card card-pad">
          <div class="card-head"><h3>Recent activity</h3><a class="small" href="#/app/wallet" style="color:#b7a6ff">View wallet →</a></div>
          ${activityRows(d.ledger, 6)}
        </div>
      </div>

      <div class="card card-pad mt-3">
        <div class="card-head"><h3>Grow faster</h3></div>
        <div class="quick-grid">
          <a class="quick" href="#/app/codes"><span class="ico">${icon('code')}</span><b>Generate access codes</b><span>One-time codes for any of the 3 packages</span></a>
          <a class="quick" href="#/app/sales"><span class="ico">${icon('trend')}</span><b>My sales</b><span>Every direct sale and commission</span></a>
          <a class="quick" href="#/app/team"><span class="ico">${icon('users')}</span><b>My team</b><span>People who joined with your code</span></a>
          <a class="quick" href="#/app/upgrade"><span class="ico">${icon('up')}</span><b>${user.plan === 'P3' ? 'You are on Master' : 'Upgrade my plan'}</b><span>${user.plan === 'P3' ? 'Highest commissions unlocked' : `From ${money(upgradeCost(user.plan, user.plan === 'P1' ? 'P2' : 'P3'))} · pay the difference`}</span></a>
        </div>
      </div>`,
    mount(root) {
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-copy]');
        if (btn) copyText(btn.dataset.copy, 'Link copied — share it anywhere!');
      });
    },
  };
}

function directFor(planId) {
  // best-case display: commission on a Master sale
  return PLANS[planId] ? { P1: 400, P2: 440, P3: 490 }[planId] : 0;
}

/* ================================================================= CODES == */

export async function codes(ctx) {
  const d = await ctx.api.dashboard();
  const { user } = d;
  const unused = d.codes.filter((c) => !c.isUsed);
  const used = d.codes.filter((c) => c.isUsed);
  const limit = ctx.settings.maxUnusedCodes || LIMITS.maxUnusedCodes;

  const codeItem = (c) => {
    const p = plan(c.plan);
    const link = inviteLink(c.code);
    return `
      <div class="code-item ${c.isUsed ? 'used' : ''}">
        <div class="code-top">
          <span class="code-str">${esc(c.code)}</span>
          ${c.isUsed ? statusPill('paid').replace('Paid', 'Used') : `<span class="pill pill-ok">Available</span>`}
        </div>
        <div class="row wrap" style="gap:6px">
          ${planBadge(c.plan)} <span class="small muted">${esc(p.name)} · ${money(p.price)}</span>
        </div>
        <div class="code-meta">${c.isUsed
          ? `Activated ${fmtDate(c.usedAt)} · you earned ${money(d.sales.find((s) => s.code === c.code)?.l1 ?? directCommissionFor(user, c))}`
          : `Created ${fmtDate(c.createdAt)} · you earn ${money(directCommissionFor(user, c))} when sold`}</div>
        <div class="code-actions">
          ${c.isUsed ? `
            <span class="small faint">Locked to ${esc(d.sales.find((s) => s.code === c.code)?.buyerName || 'a member')}</span>
          ` : `
            <button class="btn btn-soft btn-sm" data-copy="${esc(c.code)}">${icon('copy')} Copy code</button>
            <a class="btn btn-success btn-sm" target="_blank" rel="noopener" href="${esc(waShare(`You're invited to AI SkillHub! 🎓\n\n1) Pay ${money(p.price)} for ${p.name} to UPI: ${ctx.settings.upiId}\n2) Activate here with your code: ${link}\n\nYour code: ${c.code}`))}">${icon('whatsapp')} Share</a>
            <button class="btn btn-ghost btn-sm btn-icon" data-copy="${esc(link)}" aria-label="Copy invite link" title="Copy invite link">${icon('link')}</button>
          `}
        </div>
      </div>`;
  };

  return {
    title: 'Access codes',
    subtitle: 'Generate one-time codes — one code, one paid member',
    html: `
      <div class="notice mb-3">${icon('shield')}<span><b>How selling works:</b> share your code or invite link → buyer pays the package price to UPI <span class="mono">${esc(ctx.settings.upiId)}</span> and activates with your code → your commission lands in your wallet instantly. You can generate codes for <b>all three packages</b> on any plan.</span></div>

      <div class="card card-pad mb-3">
        <div class="card-head"><h3>Generate new codes</h3><span class="small muted">${unused.length} / ${limit} unused codes held</span></div>
        <form id="gen-form" class="row wrap" style="align-items:flex-end; gap:12px">
          <div class="field grow" style="min-width:200px">
            <label class="label" for="gen-plan">Package</label>
            <select class="select" id="gen-plan" name="plan">
              ${PLAN_IDS.map((id) => `<option value="${id}">${esc(PLANS[id].tier)} · ${esc(PLANS[id].name)} · ${money(PLANS[id].price)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="width:110px">
            <label class="label" for="gen-qty">Quantity</label>
            <select class="select" id="gen-qty" name="qty">
              ${[1, 2, 3, 4, 5, 10].map((n) => `<option>${n}</option>`).join('')}
            </select>
          </div>
          <button class="btn btn-primary" type="submit">${icon('spark')} Generate codes</button>
        </form>
        <p class="help mt-2">Codes are free to generate. Keep unused codes safe — anyone who has a code can use it to activate. Maximum ${limit} unused codes per member.</p>
      </div>

      <div class="card-head">
        <h3>Available codes (${unused.length})</h3>
      </div>
      ${unused.length
        ? `<div class="code-grid">${unused.map(codeItem).join('')}</div>`
        : `<div class="card empty">${icon('code')}No unused codes. Generate one above to start selling.</div>`}

      ${used.length ? `
        <div class="card-head mt-4"><h3>Used codes (${used.length})</h3></div>
        <div class="code-grid">${used.map(codeItem).join('')}</div>` : ''}
    `,
    mount(root, c) {
      root.querySelector('#gen-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('button[type="submit"]');
        const planId = form.plan.value;
        const qty = Number(form.qty.value);
        setBusy(btn, true, 'Generating…');
        try {
          const made = await c.api.generateCodes(planId, qty);
          toast(`${made.length} code${made.length === 1 ? '' : 's'} generated — share ${made.length === 1 ? 'it' : 'them'} with buyers!`);
          c.reload();
        } catch (err) {
          toast(err.message, 'error');
          setBusy(btn, false);
        }
      });
      root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-copy]');
        if (btn) copyText(btn.dataset.copy, btn.dataset.copy.startsWith('AI') ? 'Code copied!' : 'Invite link copied!');
      });
    },
  };
}

function directCommissionFor(seller, code) {
  const table = { P1: { P1: 300, P2: 330, P3: 400 }, P2: { P1: 300, P2: 370, P3: 440 }, P3: { P1: 310, P2: 380, P3: 490 } };
  return table[seller.plan]?.[code.plan] || 0;
}

/* ================================================================= SALES == */

export async function sales(ctx) {
  const d = await ctx.api.dashboard();
  const { user } = d;
  const direct = d.sales.filter((s) => s.sellerId === user.id);
  const passive = d.sales.filter((s) => s.uplineId === user.id);
  const l1Total = direct.reduce((n, s) => n + s.l1, 0);
  const l2Total = passive.reduce((n, s) => n + s.l2, 0);

  const directRows = direct.length ? direct.map((s) => `
    <tr>
      <td><b>${esc(s.buyerName)}</b><div class="small faint">${esc(s.code)} · ${esc(timeAgo(s.at))}</div></td>
      <td>${planBadge(s.plan, { small: true })} <span class="small muted">${esc(plan(s.plan).tier)}</span></td>
      <td class="num">${money(s.price)}</td>
      <td class="num pos">+${money(s.l1)}</td>
      <td class="num muted">${money(s.l2)}</td>
    </tr>`).join('') : '';

  const passiveRows = passive.length ? passive.map((s) => `
    <tr>
      <td><b>${esc(s.sellerName)}</b>'s sale<div class="small faint">${esc(s.buyerName)} · ${esc(timeAgo(s.at))}</div></td>
      <td>${planBadge(s.plan, { small: true })} <span class="small muted">${esc(plan(s.plan).tier)}</span></td>
      <td class="num">${money(s.price)}</td>
      <td class="num pos">+${money(s.l2)}</td>
    </tr>`).join('') : '';

  return {
    title: 'My sales',
    subtitle: 'Every direct and passive commission you have earned',
    html: `
      <div class="kpi-grid mb-3">
        <div class="kpi"><div class="k-label">${icon('trend')} Direct sales</div><b>${direct.length}</b><small>${money(l1Total)} earned</small></div>
        <div class="kpi"><div class="k-label">${icon('users')} Passive sales</div><b>${passive.length}</b><small>${money(l2Total)} earned</small></div>
        <div class="kpi"><div class="k-label">${icon('wallet')} Total commission</div><b>${money(l1Total + l2Total)}</b><small>before bonuses</small></div>
        <div class="kpi"><div class="k-label">${icon('spark')} Average per sale</div><b>${money(direct.length ? Math.round(l1Total / direct.length) : 0)}</b><small>direct sales</small></div>
      </div>

      <div class="card card-pad mb-3">
        <div class="card-head"><h3>Direct sales (Level 1)</h3><span class="badge badge-gold">${money(l1Total)}</span></div>
        ${direct.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Buyer</th><th>Package</th><th>Price</th><th>Your commission</th><th>Upline gets</th></tr></thead>
              <tbody>${directRows}</tbody>
            </table>
          </div>` : `<div class="empty">${icon('trend')}No direct sales yet. <a href="#/app/codes" style="color:#b7a6ff;font-weight:600">Generate a code</a> and share it to make your first sale.</div>`}
      </div>

      <div class="card card-pad">
        <div class="card-head"><h3>Passive income (Level 2)</h3><span class="badge badge-plan badge-pro">${money(l2Total)}</span></div>
        <p class="small muted mb-2">Flat ${money(PASSIVE_COMMISSION.P1)} / ${money(PASSIVE_COMMISSION.P2)} / ${money(PASSIVE_COMMISSION.P3)} for every Starter / Pro / Master package sold by members who joined with your code. Paid by the platform — never deducted from their commission.</p>
        ${passive.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Team sale</th><th>Package</th><th>Price</th><th>Your passive</th></tr></thead>
              <tbody>${passiveRows}</tbody>
            </table>
          </div>` : `<div class="empty">${icon('users')}No passive income yet. When someone you referred makes a sale, ${money(PASSIVE_COMMISSION.P1)}–${money(PASSIVE_COMMISSION.P3)} lands here automatically.</div>`}
      </div>`,
  };
}

/* ================================================================== TEAM == */

export async function team(ctx) {
  const d = await ctx.api.dashboard();
  const { team: members } = d;
  const totalPassive = members.reduce((n, m) => n + m.earnedForMe, 0);

  return {
    title: 'My team',
    subtitle: 'Members who joined with your access code (Level 2)',
    html: `
      <div class="notice mb-3">${icon('shield')}<span>Your team is <b>one level deep only</b>. You earn a fixed passive commission on sales made by members who joined with your code. There is no Level 3 — that keeps the program sustainable.</span></div>
      <div class="kpi-grid mb-3">
        <div class="kpi"><div class="k-label">${icon('users')} Team size</div><b>${members.length}</b><small>direct referrals</small></div>
        <div class="kpi"><div class="k-label">${icon('wallet')} Passive earned</div><b>${money(totalPassive)}</b><small>from their sales</small></div>
        <div class="kpi"><div class="k-label">${icon('trend')} Active sellers</div><b>${members.filter((m) => m.earnedForMe > 0).length}</b><small>made at least 1 sale</small></div>
        <div class="kpi"><div class="k-label">${icon('spark')} Rate per sale</div><b>${money(PASSIVE_COMMISSION.P1)}–${money(PASSIVE_COMMISSION.P3)}</b><small>Starter → Master</small></div>
      </div>
      <div class="card card-pad">
        <div class="card-head"><h3>Direct referrals</h3><span class="small muted">${members.length} member${members.length === 1 ? '' : 's'}</span></div>
        ${members.length ? `
          <div class="table-wrap plain">
            <table class="table">
              <thead><tr><th>Member</th><th>Plan</th><th>Joined</th><th>Passive earned for you</th></tr></thead>
              <tbody>
                ${members.map((m) => `
                  <tr>
                    <td><b>${esc(m.name)}</b></td>
                    <td>${planBadge(m.plan, { small: true })} <span class="small muted">${esc(plan(m.plan).tier)}</span></td>
                    <td class="small muted">${fmtDate(m.joinedAt)}</td>
                    <td class="num ${m.earnedForMe ? 'pos' : 'muted'}">${m.earnedForMe ? `+${money(m.earnedForMe)}` : '—'}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>` : `<div class="empty">${icon('users')}No one has joined with your code yet. Share your invite link from the <a href="#/app" style="color:#b7a6ff;font-weight:600">Overview</a> page.</div>`}
      </div>`,
  };
}
