/* Public pages: landing, login, signup, legal. */

import {
  PLANS, PLAN_IDS, DIRECT_COMMISSION, PASSIVE_COMMISSION, VIP_BONUS, WITHDRAWAL,
  BONUS_RULES, BRAND, plan, commissionForSale, directCommission, vipBonus, passiveCommission,
} from '../domain.js';
import {
  esc, inr, icon, toast, go, formData, fieldError, setBusy, planBadge, openModal,
} from '../ui.js';

/* ============================================================== LANDING == */

export function landing() {
  const planCards = PLAN_IDS.map((id) => {
    const p = PLANS[id];
    const cls = p.id === 'P2' ? 'popular' : p.id === 'P3' ? 'master' : '';
    const flag = p.id === 'P2' ? 'Most popular' : p.id === 'P3' ? 'Best for earners' : '';
    return `
      <article class="plan-card ${cls}">
        ${flag ? `<span class="plan-flag">${flag}</span>` : ''}
        <div class="plan-tier">${esc(p.tier)}</div>
        <div class="plan-name">${esc(p.name)}</div>
        <div class="plan-price"><b>${inr(p.price)}</b><span>one-time · lifetime access</span></div>
        <p class="plan-pitch">${esc(p.pitch)}</p>
        <ul class="feature-list">
          ${p.features.map((f) => `<li>${icon('check')}<span>${esc(f)}</span></li>`).join('')}
          <li>${icon('check')}<span>Earn ${inr(DIRECT_COMMISSION[id].P1)}–${inr(DIRECT_COMMISSION[id].P3)} on every sale you refer</span></li>
        </ul>
        <a class="btn ${cls === 'popular' ? 'btn-primary' : cls === 'master' ? 'btn-primary' : 'btn-ghost'} btn-lg btn-block" href="#/signup?plan=${p.id}">Join with a ${esc(p.tier)} code ${icon('arrow')}</a>
      </article>`;
  }).join('');

  const perkRows = [
    ['Withdrawal fee', (id) => (WITHDRAWAL[id].feePct === 0 ? '<span class="yes">0% — free</span>' : `${WITHDRAWAL[id].feePct}% platform fee`)],
    ['Minimum withdrawal', (id) => inr(WITHDRAWAL[id].min)],
    ['Payout processing', (id) => esc(WITHDRAWAL[id].eta)],
    ['Monthly target bonus', (id) => {
      const r = BONUS_RULES[id].monthly;
      if (!r.length) return '<span class="no">—</span>';
      return r.map((x) => `<b>${inr(x.amount)}</b> <span class="muted small">on ${x.sales} sales</span>`).join('<br>');
    }],
    ['Fast-start booster', (id) => {
      const f = BONUS_RULES[id].fastStart;
      return f ? `<b>${inr(f.amount)}</b> <span class="muted small">on ${f.sales} sales in first ${f.days} days</span>` : '<span class="no">—</span>';
    }],
    ['Verified Partner badge', (id) => (id === 'P3' ? '<span class="yes">Yes</span>' : '<span class="no">—</span>')],
    ['Can sell all 3 packages', () => '<span class="yes">Yes</span>'],
  ];

  const matrixRows = PLAN_IDS.map((seller) => `
    <tr>
      <td>${planBadge(seller)} <span class="muted small">${esc(PLANS[seller].tier)}</span></td>
      ${PLAN_IDS.map((sold) => `<td class="num">${inr(DIRECT_COMMISSION[seller][sold])}${seller === 'P3' ? ` <span class="gold small">+₹${VIP_BONUS} VIP</span>` : ''}</td>`).join('')}
    </tr>`).join('');

  const faqs = [
    ['What is an access code and why do I need one?',
      'AI SkillHub is invite-only. Every account is created with a one-time code issued by the Admin or an existing member. The code can be used exactly once, locks permanently to your account, and proves your seat was paid for. No code, no signup — that is how we keep bots and freeloaders out.'],
    ['Can I sell packages that cost more than the one I bought?',
      'Yes. There are no selling locks and no hard caps. A Starter member can sell Pro or Master packages, so you never lose a sale. You simply earn your plan\'s commission for that sale.'],
    ['How does the 2-tier commission work?',
      'When someone joins using your code you earn the Level 1 (direct) commission for that package — ₹300 to ₹490 depending on your plan. Your own sponsor (the member whose code you used) earns a fixed Level 2 passive commission of ₹20 / ₹30 / ₹40 on that sale, paid by the platform and never deducted from your commission. Commission stops strictly at Level 2 — there is no Level 3.'],
    ['How and when do I get paid?',
      'Every verified sale is credited to your wallet immediately. You can request a UPI withdrawal from your dashboard once you reach the minimum for your plan (₹300 Starter, ₹200 Pro, ₹100 Master). Withdrawals are processed within the timeframe shown on your plan, after a quick fraud check.'],
    ['How do I pay for a package or an upgrade?',
      'Pay by UPI to the platform\'s verified UPI ID or QR shown in your dashboard and submit the 12-digit UTR reference number. Our team verifies it and activates your package (or plan upgrade) right away. A fully automated payment gateway is being rolled out next.'],
    ['Can I upgrade my plan later?',
      'Yes, from your dashboard at any time. You only pay the difference: Starter → Pro is ₹200, Pro → Master is ₹300, and Starter → Master is ₹500. Your higher commission rates apply from that moment on.'],
    ['What is the refund policy?',
      'Because every package is a digital course delivered instantly on activation, fees are non-refundable once the access code has been used — except where a duplicate payment occurred or the code was delivered incorrectly. Full details are in our Refund Policy.'],
  ];

  return {
    title: `${BRAND} — Invite-only AI training & partner program`,
    public: true,
    html: `
    <div class="site">
      <div class="glow glow-a"></div><div class="glow glow-b"></div><div class="glow glow-c"></div>

      <header class="hero">
        <div class="container hero-grid">
          <div>
            <span class="eyebrow"><span class="dot"></span> Invite-only · every account is a verified paid sale</span>
            <h1 class="display">Learn AI.<br>Sell AI. <span class="grad-text">Earn every sale.</span></h1>
            <p class="lead">AI SkillHub is an invite-only AI training academy with a built-in 2-tier partner program. Unlock three practical AI courses with a one-time access code, then earn <b>₹300–₹490</b> on every package you refer.</p>
            <div class="cta-row">
              <a class="btn btn-primary btn-lg" href="#/signup">I have an access code ${icon('arrow')}</a>
              <a class="btn btn-ghost btn-lg" href="#plans">Explore packages</a>
            </div>
            <div class="micro-trust">
              <span>${icon('check')} One-time access codes</span>
              <span>${icon('check')} Instant wallet credit</span>
              <span>${icon('check')} UPI payouts</span>
              <span>${icon('check')} Works on any phone — no app store needed</span>
            </div>
          </div>

          <div class="hero-visual">
            <div class="float-chip a">${icon('award')} Verified Partner · Master</div>
            <div class="hero-card">
              <div class="wallet-top"><span>Partner wallet</span><span class="badge badge-gold">P3 · Master</span></div>
              <div class="wallet-amt">${inr(8460)}</div>
              <div class="small" style="color:#cbd0ef">Available to withdraw · 0% fee</div>
              <div class="mini-rows">
                <div class="mini-row">
                  <span class="ico">${icon('trend')}</span>
                  <div><b>Direct sale · Master</b><span>Meera joined with your code</span></div>
                  <span class="amt">+₹490</span>
                </div>
                <div class="mini-row">
                  <span class="ico blue">${icon('users')}</span>
                  <div><b>Team bonus · Level 2</b><span>Your referral sold a Pro package</span></div>
                  <span class="amt">+₹30</span>
                </div>
                <div class="mini-row">
                  <span class="ico gold">${icon('gift')}</span>
                  <div><b>Monthly target bonus</b><span>20-sale milestone unlocked</span></div>
                  <span class="amt">+₹1,200</span>
                </div>
              </div>
            </div>
            <div class="float-chip b">${icon('spark')} Fast-start booster +₹200</div>
          </div>
        </div>

        <div class="container">
          <div class="stats-strip">
            <div><b>₹300–₹490</b><span>earned per direct sale</span></div>
            <div><b>2 tiers</b><span>direct + passive, no Level 3</span></div>
            <div><b>0%</b><span>withdrawal fee on Master</span></div>
            <div><b>₹100</b><span>minimum withdrawal on Master</span></div>
          </div>
        </div>
      </header>

      <!-- ============================== PLANS ============================== -->
      <section class="section" id="plans">
        <div class="container">
          <div class="section-head center">
            <div class="kicker">The value ladder</div>
            <h2 class="section-title">Three packages. One access code.</h2>
            <p class="section-sub">Every plan includes lifetime access, the full partner dashboard, and the right to sell all three packages. Higher plans earn more on every sale.</p>
          </div>
          <div class="grid grid-3">${planCards}</div>
          <p class="plan-note">Prices are one-time. Pay via UPI and activate with your access code. Upgrades later cost only the difference.</p>
        </div>
      </section>

      <!-- ============================== EARN ============================== -->
      <section class="section" id="earn">
        <div class="container">
          <div class="section-head">
            <div class="kicker">Transparent payouts</div>
            <h2 class="section-title">See exactly what you earn per sale.</h2>
            <p class="section-sub">Pick your plan and the package you are selling. No hidden deductions — the passive commission for your upline is paid by the platform, not out of your pocket.</p>
          </div>

          <div class="card card-pad mb-3">
            <div class="calc">
              <div class="calc-panel">
                <h3>1 · Your current plan</h3>
                <div class="seg" id="calc-seller" role="tablist">
                  ${PLAN_IDS.map((id) => `<button type="button" data-plan="${id}" class="${id === 'P2' ? 'active' : ''}">${esc(PLANS[id].tier)} · ${inr(PLANS[id].price)}</button>`).join('')}
                </div>
                <div class="divider"></div>
                <h3>2 · Package you sell</h3>
                <div class="seg" id="calc-sold" role="tablist">
                  ${PLAN_IDS.map((id) => `<button type="button" data-plan="${id}" class="${id === 'P2' ? 'active' : ''}">${esc(PLANS[id].tier)} · ${inr(PLANS[id].price)}</button>`).join('')}
                </div>
                <div class="divider"></div>
                <p class="note">${icon('shield')} Direct commission rises with your own plan. Master members also get a <span class="gold">+₹${VIP_BONUS} VIP bonus</span> on every direct sale, already included in the calculator.</p>
              </div>
              <div class="calc-panel" id="calc-out" aria-live="polite"></div>
            </div>
          </div>

          <div class="grid grid-2">
            <div class="card card-pad">
              <div class="card-head"><h3>Direct commission matrix (Level 1)</h3><span class="badge badge-gold">Active income</span></div>
              <div class="table-wrap plain">
                <table class="table">
                  <thead><tr><th>Your plan</th><th>Sell Starter</th><th>Sell Pro</th><th>Sell Master</th></tr></thead>
                  <tbody>${matrixRows}</tbody>
                </table>
              </div>
              <p class="small muted mt-2">Level 2 passive: ₹${PASSIVE_COMMISSION.P1} / ₹${PASSIVE_COMMISSION.P2} / ₹${PASSIVE_COMMISSION.P3} for Starter / Pro / Master sales, paid to your sponsor. Commission ends strictly at Level 2.</p>
            </div>
            <div class="card card-pad">
              <div class="card-head"><h3>Why the 2-tier model is fair</h3><span class="badge badge-plan badge-master">Sustainable</span></div>
              <ul class="feature-list" style="margin:0">
                <li>${icon('check')}<span><b>No selling locks.</b> Any member can sell every package, so a sale is never lost.</span></li>
                <li>${icon('check')}<span><b>Your upline never touches your commission.</b> Level 2 is a fixed ₹20–₹40 paid by the platform.</span></li>
                <li>${icon('check')}<span><b>No Level 3.</b> A hard stop at two tiers keeps margins healthy and the model compliant.</span></li>
                <li>${icon('check')}<span><b>Higher plans earn more.</b> Upgrade any time with the difference and every future sale pays more.</span></li>
                <li>${icon('check')}<span><b>Bonuses reward consistency.</b> Monthly targets and a fast-start booster for new Master members.</span></li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <!-- ============================== HOW ============================== -->
      <section class="section" id="how">
        <div class="container">
          <div class="section-head center">
            <div class="kicker">How it works</div>
            <h2 class="section-title">From access code to first payout.</h2>
          </div>
          <div class="steps">
            <div class="step">
              <div class="step-num">1</div>
              <h4>Get your access code</h4>
              <p>Pay the package price via UPI and receive a one-time code like <span class="mono">AI2-K7M9Q</span> from the Admin or any existing member.</p>
            </div>
            <div class="step">
              <div class="step-num">2</div>
              <h4>Activate your account</h4>
              <p>Enter the code with your name, mobile and email. The code locks to you forever and your sponsor is credited automatically.</p>
            </div>
            <div class="step">
              <div class="step-num">3</div>
              <h4>Learn & generate codes</h4>
              <p>Finish the training, then generate your own one-time codes from the dashboard for any of the three packages.</p>
            </div>
            <div class="step">
              <div class="step-num">4</div>
              <h4>Earn & withdraw to UPI</h4>
              <p>₹300–₹490 lands in your wallet instantly on every direct sale. Request a UPI payout whenever you hit the minimum.</p>
            </div>
          </div>
        </div>
      </section>

      <!-- ============================== PAYOUTS ============================== -->
      <section class="section" id="payouts">
        <div class="container">
          <div class="section-head">
            <div class="kicker">Partner perks</div>
            <h2 class="section-title">Higher plans keep more of every rupee.</h2>
          </div>
          <div class="table-wrap">
            <table class="perk-table">
              <thead>
                <tr>
                  <th>Benefit</th>
                  <th>${planBadge('P1')} Starter · ${inr(PLANS.P1.price)}</th>
                  <th>${planBadge('P2')} Pro · ${inr(PLANS.P2.price)}</th>
                  <th class="hi">${planBadge('P3')} Master · ${inr(PLANS.P3.price)}</th>
                </tr>
              </thead>
              <tbody>
                ${perkRows.map(([label, fn]) => `<tr><td>${esc(label)}</td><td>${fn('P1')}</td><td>${fn('P2')}</td><td class="hi">${fn('P3')}</td></tr>`).join('')}
              </tbody>
            </table>
          </div>
          <p class="small muted mt-2">Upgrade any time by paying only the difference: Starter → Pro ₹200 · Pro → Master ₹300 · Starter → Master ₹500.</p>
        </div>
      </section>

      <!-- ============================== FAQ ============================== -->
      <section class="section" id="faq">
        <div class="container-narrow">
          <div class="section-head center">
            <div class="kicker">FAQ</div>
            <h2 class="section-title">Questions, answered.</h2>
          </div>
          <div class="faq">
            ${faqs.map(([q, a]) => `<details><summary>${esc(q)}</summary><div class="faq-body">${esc(a)}</div></details>`).join('')}
          </div>
          <div class="card card-pad mt-4 center" style="background:linear-gradient(135deg, rgba(124,92,255,.16), rgba(34,211,238,.08)); border-color: rgba(124,92,255,.35)">
            <h3 style="font-size:24px; font-weight:820; letter-spacing:-.03em">Ready to start with your access code?</h3>
            <p class="muted mt-1 mb-2">Activation takes under a minute. No app download, no paperwork.</p>
            <a class="btn btn-primary btn-lg" href="#/signup">Activate my account ${icon('arrow')}</a>
          </div>
        </div>
      </section>
    </div>`,
    mount(root) {
      const state = { seller: 'P2', sold: 'P2' };
      const out = root.querySelector('#calc-out');
      const draw = () => {
        const split = commissionForSale({ sellerPlan: state.seller, soldPlan: state.sold, hasUpline: true });
        const sold = plan(state.sold);
        const seller = plan(state.seller);
        const vip = vipBonus(state.seller);
        out.innerHTML = `
          <div class="calc-big">
            <span>Your direct commission per ${esc(sold.tier)} sale</span>
            <b class="grad-text">${inr(split.l1)}</b>
            <small>${esc(seller.tier)} seller · ${esc(sold.name)} · customer pays ${inr(sold.price)}</small>
          </div>
          <div class="calc-out mt-2">
            <div class="out"><span>Your Level 1</span><b>${inr(split.l1)}</b></div>
            <div class="out"><span>${vip ? 'VIP bonus included' : 'Your plan bonus'}</span><b>${vip ? `+${inr(vip)}` : '—'}</b></div>
            <div class="out"><span>Upline gets (L2)</span><b>${inr(split.l2)}</b></div>
            <div class="out"><span>Platform keeps</span><b>${inr(split.adminNet)}</b></div>
          </div>
          <p class="small muted mt-2">Sell ${esc(sold.tier)} packages on ${vip ? 'any' : 'any'} plan. ${state.seller !== 'P3' && state.sold === 'P3' ? 'Selling Master while on a lower plan is allowed — no selling locks.' : ''}</p>`;
      };
      const wire = (wrap, key) => {
        wrap.addEventListener('click', (e) => {
          const btn = e.target.closest('button[data-plan]');
          if (!btn) return;
          state[key] = btn.dataset.plan;
          wrap.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b === btn));
          draw();
        });
      };
      wire(root.querySelector('#calc-seller'), 'seller');
      wire(root.querySelector('#calc-sold'), 'sold');
      draw();
    },
  };
}

/* ================================================================ LOGIN == */

export function login() {
  return {
    title: 'Log in',
    public: true,
    authPage: true,
    html: `
    <div class="auth-wrap">
      <aside class="auth-side">
        <a class="brand" href="#/"><span class="brand-mark">AI</span><span>${esc(BRAND)}<small>Learn · Sell · Earn</small></span></a>
        <div>
          <h2>Welcome back, partner.</h2>
          <p>Track your sales, generate access codes and withdraw your earnings — all from one dashboard.</p>
          <div class="trust-list">
            <div>${icon('check')} Instant wallet credit on every sale</div>
            <div>${icon('check')} UPI payouts processed in 24–72 hours</div>
            <div>${icon('check')} Live referral and team tracking</div>
          </div>
        </div>
        <span class="small faint">© ${new Date().getFullYear()} ${esc(BRAND)}</span>
      </aside>
      <main class="auth-main">
        <div class="auth-card">
          <a class="brand" href="#/"><span class="brand-mark">AI</span><span>${esc(BRAND)}</span></a>
          <h1>Log in to your dashboard</h1>
          <p>Use the mobile number or email you signed up with.</p>
          <form id="login-form" novalidate>
            <div class="field">
              <label class="label" for="li-id">Mobile number or email</label>
              <input class="input" id="li-id" name="identifier" autocomplete="username" placeholder="you@example.com or 98765 43210" required>
              <div class="error" data-error="identifier" hidden></div>
            </div>
            <div class="field">
              <label class="label" for="li-pw">Password</label>
              <input class="input" id="li-pw" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required>
              <div class="error" data-error="password" hidden></div>
            </div>
            <button class="btn btn-primary btn-lg btn-block" type="submit">Log in ${icon('arrow')}</button>
          </form>
          <p class="auth-foot">New here? You need an access code. <a href="#/signup">Activate your account</a></p>
          <div class="demo-box hidden" id="demo-box"></div>
        </div>
      </main>
    </div>`,
    mount(root, ctx) {
      root.querySelector('#login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector('button[type="submit"]');
        const data = formData(form);
        fieldError(form, 'identifier', '');
        fieldError(form, 'password', '');
        if (!data.identifier) return fieldError(form, 'identifier', 'Enter your mobile or email.');
        if (!data.password) return fieldError(form, 'password', 'Enter your password.');
        setBusy(btn, true, 'Logging in…');
        try {
          const user = await ctx.api.auth.login(data);
          toast(`Welcome back, ${user.name.split(' ')[0]}!`);
          go(user.role === 'admin' ? '#/admin' : '#/app');
        } catch (err) {
          fieldError(form, 'password', err.message);
          setBusy(btn, false);
        }
      });

      // Demo hints (only in offline demo mode)
      if (ctx.api.mode === 'demo' && ctx.api.demo) {
        const box = root.querySelector('#demo-box');
        box.classList.remove('hidden');
        ctx.api.demo.hints().then((h) => {
          box.innerHTML = `
            <b>Demo mode — try it without signing up</b>
            <div class="code-row">${h.codes.map((c) => `<span class="code-chip">${esc(c.code)} · ${esc(c.plan)}</span>`).join('')}</div>
            <div class="row wrap" style="margin-top:8px">
              <button type="button" class="linklike" data-fill="seller">Log in as demo seller</button>
              <span class="faint">·</span>
              <button type="button" class="linklike" data-fill="admin">Log in as admin</button>
            </div>
            <p class="faint mt-1" style="font-size:12px">Seller: ${esc(h.seller.email)} / ${esc(h.seller.password)} · Admin: ${esc(h.admin.email)} / ${esc(h.admin.password)}</p>`;
          box.addEventListener('click', (e) => {
            const who = e.target.closest('[data-fill]')?.dataset.fill;
            if (!who) return;
            const cred = h[who];
            root.querySelector('#li-id').value = cred.email;
            root.querySelector('#li-pw').value = cred.password;
            root.querySelector('#login-form').requestSubmit();
          });
        });
      }
    },
  };
}

/* =============================================================== SIGNUP == */

export function signup() {
  return {
    title: 'Activate your account',
    public: true,
    authPage: true,
    html: `
    <div class="auth-wrap">
      <aside class="auth-side">
        <a class="brand" href="#/"><span class="brand-mark">AI</span><span>${esc(BRAND)}<small>Learn · Sell · Earn</small></span></a>
        <div>
          <h2>One code. One account. Yours for life.</h2>
          <p>Your access code was issued by the Admin or a member you paid. It can be used only once — after activation it is locked to you permanently.</p>
          <div class="trust-list">
            <div>${icon('check')} Instant access to your package the moment you activate</div>
            <div>${icon('check')} Your sponsor is linked automatically for passive commissions</div>
            <div>${icon('check')} Generate your own codes and start earning the same day</div>
          </div>
        </div>
        <span class="small faint">© ${new Date().getFullYear()} ${esc(BRAND)}</span>
      </aside>
      <main class="auth-main">
        <div class="auth-card">
          <a class="brand" href="#/"><span class="brand-mark">AI</span><span>${esc(BRAND)}</span></a>
          <h1>Activate with your access code</h1>
          <p>Enter the one-time code you received on WhatsApp or DM.</p>
          <div class="notice mb-2">${icon('lock')}<span><b>No code?</b> Access is invite-only. Ask any member for a code for the package you want, or <a href="#/signup" style="color:#b7a6ff;font-weight:600" data-contact>contact us on WhatsApp</a>.</span></div>
          <form id="signup-form" novalidate>
            <div class="field">
              <label class="label" for="su-code">Access code</label>
              <input class="input input-code" id="su-code" name="code" placeholder="AI2-XXXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" required>
              <div class="error" data-error="code" hidden></div>
            </div>
            <div class="field">
              <label class="label" for="su-name">Full name</label>
              <input class="input" id="su-name" name="name" placeholder="Your full name" autocomplete="name" required>
              <div class="error" data-error="name" hidden></div>
            </div>
            <div class="form-grid">
              <div class="field">
                <label class="label" for="su-mobile">Mobile number</label>
                <input class="input" id="su-mobile" name="mobile" inputmode="numeric" maxlength="10" placeholder="10-digit number" autocomplete="tel" required>
                <div class="error" data-error="mobile" hidden></div>
              </div>
              <div class="field">
                <label class="label" for="su-email">Email address</label>
                <input class="input" id="su-email" name="email" type="email" placeholder="you@example.com" autocomplete="email" required>
                <div class="error" data-error="email" hidden></div>
              </div>
            </div>
            <div class="field">
              <label class="label" for="su-pw">Create a password</label>
              <input class="input" id="su-pw" name="password" type="password" placeholder="At least 6 characters" autocomplete="new-password" required>
              <div class="error" data-error="password" hidden></div>
            </div>
            <div class="field">
              <label class="label" for="su-utr">UPI reference / UTR <span class="faint">(optional — helps us verify your payment faster)</span></label>
              <input class="input" id="su-utr" name="utr" inputmode="numeric" placeholder="12-digit UTR from your UPI app">
              <div class="error" data-error="utr" hidden></div>
            </div>
            <button class="btn btn-primary btn-lg btn-block" type="submit">Activate my account ${icon('arrow')}</button>
            <p class="help center">By activating you agree to our <a href="#/legal/terms" style="color:#b7a6ff">Terms &amp; Conditions</a> and <a href="#/legal/privacy" style="color:#b7a6ff">Privacy Policy</a>.</p>
          </form>
          <p class="auth-foot">Already have an account? <a href="#/login">Log in</a></p>
        </div>
      </main>
    </div>`,
    mount(root, ctx) {
      const form = root.querySelector('#signup-form');
      const codeInput = form.querySelector('#su-code');
      if (ctx.query.get('code')) codeInput.value = ctx.query.get('code').toUpperCase();
      codeInput.addEventListener('input', () => {
        codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
      });

      form.querySelector('[data-contact]')?.addEventListener('click', (e) => {
        e.preventDefault();
        const num = (ctx.settings?.supportWhatsapp || '').replace(/\D/g, '');
        if (num) window.open(`https://wa.me/${num}?text=${encodeURIComponent('Hi! I would like an access code for AI SkillHub.')}`, '_blank', 'noopener');
        else toast('Contact the member who shared this site with you.', 'info');
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = form.querySelector('button[type="submit"]');
        const data = formData(form);
        ['code', 'name', 'mobile', 'email', 'password', 'utr'].forEach((k) => fieldError(form, k, ''));
        let bad = false;
        if (!/^AI[123]-[A-Z0-9]{5}$/.test(data.code.trim().toUpperCase())) { fieldError(form, 'code', 'Codes look like AI2-K7M9Q. Check for typos.'); bad = true; }
        if (!data.name.trim()) { fieldError(form, 'name', 'Enter your full name.'); bad = true; }
        if (!/^\d{10}$/.test(data.mobile.replace(/\D/g, ''))) { fieldError(form, 'mobile', 'Enter a 10-digit mobile number.'); bad = true; }
        if (!/^\S+@\S+\.\S+$/.test(data.email.trim())) { fieldError(form, 'email', 'Enter a valid email address.'); bad = true; }
        if (data.password.length < 6) { fieldError(form, 'password', 'Use at least 6 characters.'); bad = true; }
        if (bad) return;

        setBusy(btn, true, 'Activating…');
        try {
          const user = await ctx.api.auth.signup(data);
          toast(`Welcome to ${BRAND}, ${user.name.split(' ')[0]}!`);
          go('#/app');
        } catch (err) {
          const msg = err.message || 'Could not activate. Please try again.';
          const field = /code/i.test(msg) ? 'code' : /email/i.test(msg) ? 'email' : /mobile/i.test(msg) ? 'mobile' : 'password';
          fieldError(form, field, msg);
          setBusy(btn, false);
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    },
  };
}

/* ================================================================ LEGAL == */

const LEGAL = {
  terms: {
    title: 'Terms & Conditions',
    body: `
      <h2>1. About this platform</h2>
      <p>${BRAND} ("we", "us") operates an invite-only online education platform that sells digital AI training courses in three packages (Starter ₹499, Pro ₹699, Master ₹999) and offers members the opportunity to refer buyers in exchange for commission under a two-tier partner program.</p>
      <h2>2. Eligibility and account activation</h2>
      <ul>
        <li>Accounts are created only with a valid one-time access code issued by the Admin or an existing member.</li>
        <li>Each access code may be used once and becomes permanently linked to the account that activates it.</li>
        <li>You must provide accurate details and be at least 18 years old (or have guardian consent) to participate as a partner.</li>
        <li>One person may hold only one account. Duplicate, fake or automated accounts may be suspended without notice.</li>
      </ul>
      <h2>3. Course access</h2>
      <p>Package content is delivered digitally and is for personal, non-commercial use unless your plan explicitly includes commercial or agency rights. You may not resell, share or republish course material.</p>
      <h2>4. Partner commissions</h2>
      <ul>
        <li>Level 1 (direct) commission is credited to the member whose access code was used, at the rate published for their current plan.</li>
        <li>Level 2 (passive) commission is a fixed amount paid by the platform to the direct seller's sponsor. No commission is payable beyond Level 2.</li>
        <li>Bonuses (monthly targets, fast-start booster) are credited only when the stated thresholds are met within the stated period and are calculated on verified, non-refunded sales.</li>
        <li>Commission rates and bonuses may be revised for future sales with notice on this website. Changes never apply retroactively to already credited commissions.</li>
      </ul>
      <h2>5. Wallet, withdrawals and taxes</h2>
      <ul>
        <li>Wallet balances represent amounts owed to you by the platform and are credited only when a buyer activates a code.</li>
        <li>Withdrawals are made to a UPI ID you own, subject to the minimum amount, fee and processing time of your plan.</li>
        <li>We may withhold or reverse credits linked to fraudulent payments, chargebacks, duplicate accounts or misuse.</li>
        <li>You are responsible for your own income-tax reporting. We may request KYC details (PAN) before processing large or repeated payouts.</li>
      </ul>
      <h2>6. Prohibited conduct</h2>
      <p>You agree not to make income guarantees or misleading claims, spam, use paid ads that misrepresent the platform, or attempt to bypass the access-code system. Violations may lead to suspension and forfeiture of pending commissions.</p>
      <h2>7. No income guarantee</h2>
      <p>Partner earnings depend entirely on your own effort, skill and sales. Nothing on this platform is a promise or guarantee of income or employment.</p>
      <h2>8. Limitation of liability</h2>
      <p>The platform and courses are provided "as is". To the maximum extent permitted by law, our total liability for any claim is limited to the amount you paid for your package.</p>
      <h2>9. Changes and termination</h2>
      <p>We may update these terms, suspend or discontinue features, or close accounts that breach these terms. Continued use after changes means you accept the revised terms.</p>
      <h2>10. Governing law</h2>
      <p>These terms are governed by the laws of India, and disputes are subject to the jurisdiction of the courts of our registered place of business.</p>`,
  },
  privacy: {
    title: 'Privacy Policy',
    body: `
      <h2>1. What we collect</h2>
      <ul>
        <li><b>Account details:</b> name, mobile number, email address and a hashed password.</li>
        <li><b>Payment references:</b> UPI UTR / reference numbers you submit for verification. We never store your UPI PIN or bank credentials.</li>
        <li><b>Partner activity:</b> access codes generated, sales credited, wallet ledger and withdrawal requests.</li>
        <li><b>Technical data:</b> minimal device/browser data needed to keep the service secure and working offline.</li>
      </ul>
      <h2>2. How we use it</h2>
      <p>To activate accounts, link sponsors, calculate and pay commissions, verify payments, prevent fraud and duplication, comply with tax and legal obligations, and send you service messages on WhatsApp/email.</p>
      <h2>3. Who can see it</h2>
      <ul>
        <li>Other members see only your <b>name</b>, the package you joined with and your activity as it relates to their own team.</li>
        <li>The Admin can see all account and payout records for operations and fraud review.</li>
        <li>We do not sell your personal data. We share it only with service providers (hosting, database, payment gateway) strictly to run the platform, or when required by law.</li>
      </ul>
      <h2>4. Data storage and security</h2>
      <p>Data is stored with reputable cloud providers (e.g. Google Firebase) with access rules that limit each member to their own records. Passwords are stored only as one-way hashes.</p>
      <h2>5. Your rights</h2>
      <p>You can ask for a copy of your data or correction of inaccurate details at any time. Requests to delete your account will be honoured once any pending payouts and legal retention duties are cleared.</p>
      <h2>6. Contact</h2>
      <p>For any privacy request, message us on the support WhatsApp number shown in the footer.</p>`,
  },
  refund: {
    title: 'Refund Policy',
    body: `
      <h2>1. Digital product</h2>
      <p>All packages are digital courses delivered immediately when an access code is activated. Because access is granted instantly, fees are generally <b>non-refundable</b> once the code has been used.</p>
      <h2>2. When you are eligible for a refund</h2>
      <ul>
        <li>You paid for a package but never received a working access code.</li>
        <li>A duplicate payment was collected for the same order.</li>
        <li>The access code you received was already used by someone else at the time of delivery.</li>
      </ul>
      <h2>3. How to request</h2>
      <p>Message our support WhatsApp number within <b>48 hours</b> of payment with your name, mobile number, UTR reference and a short description. Verified refunds are returned to the original UPI account within 5–7 working days.</p>
      <h2>4. Plan upgrades</h2>
      <p>Upgrade payments are treated the same way as package purchases once the higher plan is activated on your account.</p>
      <h2>5. Commissions on refunded sales</h2>
      <p>If a sale is refunded, the related direct and passive commissions are reversed from the respective wallets. Bonuses unlocked by that sale may also be adjusted.</p>
      <h2>6. Chargebacks</h2>
      <p>Initiating a chargeback without contacting support first may result in temporary suspension while the matter is reviewed.</p>`,
  },
};

export function legal(doc) {
  const page = LEGAL[doc] || LEGAL.terms;
  return {
    title: page.title,
    public: true,
    html: `
    <section class="legal">
      <div class="container-narrow">
        <a class="small muted" href="#/">← Back to home</a>
        <h1 class="mt-2">${esc(page.title)}</h1>
        <div class="updated">Last updated: ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · ${esc(BRAND)}</div>
        ${page.body}
        <div class="card card-pad mt-4">
          <h3 style="font-size:17px">Need help with something specific?</h3>
          <p class="muted mt-1">Our support team replies on WhatsApp within one working day.</p>
          <a class="btn btn-soft mt-2" href="#/legal/refund">Read Refund Policy</a>
        </div>
      </div>
    </section>`,
  };
}

export function notFound() {
  return {
    title: 'Page not found',
    public: true,
    html: `
    <section class="legal">
      <div class="container-narrow center">
        <h1>404</h1>
        <p class="muted">We couldn't find that page.</p>
        <div class="cta-row" style="justify-content:center"><a class="btn btn-primary" href="#/">Go to homepage</a></div>
      </div>
    </section>`,
  };
}

export { openModal };
