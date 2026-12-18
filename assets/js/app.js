/* ============================================================================
   AI SkillHub — app bootstrap, hash router and shells.
   ========================================================================== */

import { firebaseEnabled } from './config.js';
import { BRAND, PLANS } from './domain.js';
import { $, $$, esc, icon, initials, toast, planBadge } from './ui.js';
import * as pub from './views/public.js';
import * as dash from './views/dashboard.js';
import { wallet } from './views/wallet.js';
import { upgrade } from './views/upgrade.js';
import { admin } from './views/admin.js';

const root = $('#app');
let api = null;
let user = null;
let settings = { brandName: BRAND, upiId: '', adminEmails: [], maxUnusedCodes: 25, supportWhatsapp: '' };
let deferredInstall = null;

/* ------------------------------------------------------------------ router */

function parseHash() {
  const raw = location.hash || '#/';
  const [pathPart, queryPart = ''] = raw.replace(/^#/, '').split('?');
  return { path: pathPart || '/', query: new URLSearchParams(queryPart) };
}

const ROUTES = {
  '/': () => pub.landing(),
  '/login': () => pub.login(),
  '/signup': () => pub.signup(),
  '/app': (ctx) => dash.overview(ctx),
  '/app/codes': (ctx) => dash.codes(ctx),
  '/app/sales': (ctx) => dash.sales(ctx),
  '/app/team': (ctx) => dash.team(ctx),
  '/app/wallet': (ctx) => wallet(ctx),
  '/app/upgrade': (ctx) => upgrade(ctx),
  '/admin': (ctx) => admin(ctx),
};

const APP_NAV = [
  ['/app', 'Overview', 'home', 'Overview'],
  ['/app/codes', 'Access codes', 'code', 'Codes'],
  ['/app/sales', 'My sales', 'trend', 'Sales'],
  ['/app/team', 'My team', 'users', 'Team'],
  ['/app/wallet', 'Wallet', 'wallet', 'Wallet'],
  ['/app/upgrade', 'Upgrade plan', 'up', 'Upgrade'],
];

const MOBILE_NAV = ['/app', '/app/codes', '/app/sales', '/app/wallet', '/app/team'];

/* ------------------------------------------------------------------- shells */

function publicHeader() {
  const right = user
    ? `<a class="btn btn-primary btn-sm" href="${user.role === 'admin' ? '#/admin' : '#/app'}">Open dashboard ${icon('arrow')}</a>`
    : `<a class="btn btn-ghost btn-sm" href="#/login">Log in</a>
       <a class="btn btn-primary btn-sm" href="#/signup">Join with code</a>`;
  return `
  <header class="topbar">
    <div class="container topbar-inner">
      <a class="brand" href="#/"><span class="brand-mark">AI</span><span>${esc(settings.brandName || BRAND)}<small>Learn · Sell · Earn</small></span></a>
      <nav class="nav-links">
        <a href="#plans">Packages</a>
        <a href="#earn">Commissions</a>
        <a href="#how">How it works</a>
        <a href="#payouts">Partner perks</a>
        <a href="#faq">FAQ</a>
      </nav>
      <div class="nav-cta">${right}</div>
    </div>
  </header>`;
}

function publicFooter() {
  const year = new Date().getFullYear();
  const wa = String(settings.supportWhatsapp || '').replace(/\D/g, '');
  return `
  <footer class="footer">
    <div class="container">
      <div class="footer-grid">
        <div>
          <a class="brand" href="#/"><span class="brand-mark">AI</span><span>${esc(settings.brandName || BRAND)}<small>Learn · Sell · Earn</small></span></a>
          <p class="small muted mt-2" style="max-width:340px">Invite-only AI training academy with a fair 2-tier partner program. Every account is backed by a verified paid sale.</p>
        </div>
        <div>
          <h5>Platform</h5>
          <a href="#plans">Packages &amp; pricing</a>
          <a href="#earn">Commission matrix</a>
          <a href="#how">How it works</a>
          <a href="#payouts">Withdrawal perks</a>
          <a href="#faq">FAQ</a>
        </div>
        <div>
          <h5>Legal &amp; support</h5>
          <a href="#/legal/terms">Terms &amp; Conditions</a>
          <a href="#/legal/privacy">Privacy Policy</a>
          <a href="#/legal/refund">Refund Policy</a>
          ${wa ? `<a href="https://wa.me/${esc(wa)}" target="_blank" rel="noopener">WhatsApp support</a>` : '<a href="#/legal/terms">Contact support</a>'}
        </div>
      </div>
      <div class="footer-note">
        <span>© ${year} ${esc(settings.brandName || BRAND)}. All rights reserved.</span>
        <span>Earnings depend on your own sales effort and are not guaranteed. Commission applies to verified sales only.</span>
      </div>
    </div>
  </footer>`;
}

function appShell(view, activePath) {
  const adminLink = user.role === 'admin'
    ? `<div class="side-label">Admin</div>
       <a class="side-link ${activePath.startsWith('/admin') ? 'active' : ''}" href="#/admin">${icon('shield')} Admin console</a>` : '';

  const sideLinks = APP_NAV.map(([href, label, ic]) => `
    <a class="side-link ${activePath === href ? 'active' : ''}" href="#${href}">${icon(ic)} ${esc(label)}</a>`).join('');

  const mobileTabs = APP_NAV.filter(([href]) => MOBILE_NAV.includes(href)).map(([href, , ic, short]) => `
    <a href="#${href}" class="${activePath === href ? 'active' : ''}">${icon(ic)}<span>${esc(short)}</span></a>`).join('');

  return `
  <div class="app-shell">
    <aside class="sidebar" id="sidebar">
      <a class="brand" href="#/app"><span class="brand-mark">AI</span><span>${esc(settings.brandName || BRAND)}<small>Partner dashboard</small></span></a>
      <nav class="side-nav">
        <div class="side-label">Partner</div>
        ${sideLinks}
        ${adminLink}
      </nav>
      <div class="side-foot">
        <div class="side-user">
          <span class="avatar">${esc(initials(user.name))}</span>
          <div class="grow" style="min-width:0"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(user.name)}</b><span>${esc(PLANS[user.plan]?.tier || '')} partner</span></div>
        </div>
        <button class="btn btn-ghost btn-sm btn-block" id="logout-btn">${icon('logout')} Log out</button>
      </div>
    </aside>
    <div class="sidebar-backdrop hidden" id="sidebar-backdrop"></div>

    <div class="main">
      <header class="app-top">
        <div class="row" style="min-width:0">
          <button class="icon-btn app-menu-btn" id="menu-btn" aria-label="Open menu">${icon('menu')}</button>
          <div style="min-width:0">
            <h1 style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(view.title || '')}</h1>
            ${view.subtitle ? `<div class="sub">${esc(view.subtitle)}</div>` : ''}
          </div>
        </div>
        <div class="top-actions">
          ${user.role === 'admin' && !activePath.startsWith('/admin') ? `<a class="btn btn-ghost btn-sm" href="#/admin">${icon('shield')} Admin</a>` : ''}
          <button class="btn btn-ghost btn-sm hidden" id="install-btn">${icon('down')} Install app</button>
          ${planBadge(user.plan)}
        </div>
      </header>
      <main class="content" id="content">${view.html}</main>
    </div>

    <nav class="mobile-tabs">${mobileTabs}</nav>
  </div>`;
}

/* ------------------------------------------------------------------- render */

let renderSeq = 0;

async function render() {
  const seq = ++renderSeq;
  const { path, query } = parseHash();

  // In-page anchor links (#plans, #faq ...) — scroll only, never re-route.
  if (!location.hash.startsWith('#/') && location.hash.length > 1) {
    const el = document.getElementById(location.hash.slice(1));
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return;
  }

  const isApp = path.startsWith('/app') || path.startsWith('/admin');

  // Pull the session whenever we don't hold a user yet (fresh login, signup,
  // restored session, or after logout in another tab).
  if (!user) {
    try { user = await api.auth.current(); } catch { user = null; }
  }

  if (isApp) {
    if (!user) { location.replace('#/login'); return; }
    if (path.startsWith('/admin') && user.role !== 'admin') {
      toast('Admin access only.', 'error');
      location.replace('#/app');
      return;
    }
  } else if ((path === '/login' || path === '/signup') && user) {
    location.replace(user.role === 'admin' ? '#/admin' : '#/app');
    return;
  }

  try {
    if (isApp) {
      // Settings can change while logged in — refresh them before drawing.
      try { settings = { ...settings, ...(await api.settings()) }; } catch { /* keep old */ }
    } else {
      try { settings = { ...settings, ...(await api.settings()) }; } catch { /* keep old */ }
    }

    const ctx = {
      api, user, settings, query,
      reload: () => render(),
      navigate: (hash) => { location.hash = hash; },
    };

    let view;
    if (path.startsWith('/legal/')) view = pub.legal(path.split('/')[2] || 'terms');
    else if (ROUTES[path]) view = await ROUTES[path](ctx);
    else view = pub.notFound();

    if (seq !== renderSeq) return; // a newer navigation started

    let html;
    if (view.authPage) {
      html = view.html;
    } else if (isApp) {
      html = appShell(view, path);
    } else {
      html = `${publicHeader()}<main>${view.html}</main>${publicFooter()}`;
    }
    // Render into a fresh wrapper (layout-transparent) and hand *that* to the
    // view's mount(). Views attach delegated listeners to it, so old listeners
    // are discarded with the wrapper on every navigation and never fire twice.
    const mountNode = document.createElement('div');
    mountNode.style.display = 'contents';
    mountNode.innerHTML = html;
    root.replaceChildren(mountNode);
    window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });

    if (isApp) {
      wireShell(query);
    }
    if (typeof view.mount === 'function') view.mount(mountNode, ctx);
  } catch (err) {
    console.error(err);
    if (seq !== renderSeq) return;
    root.innerHTML = `<div class="container" style="padding:80px 0"><div class="card card-pad center"><h2>Something went wrong</h2><p class="muted mt-1">${esc(err.message || 'Unexpected error')}</p><div class="cta-row" style="justify-content:center"><a class="btn btn-primary" href="#/">Back to home</a></div></div></div>`;
  }
}

function wireShell(query) {
  const sidebar = $('#sidebar');
  const backdrop = $('#sidebar-backdrop');
  const close = () => { sidebar?.classList.remove('open'); backdrop?.classList.add('hidden'); };
  $('#menu-btn')?.addEventListener('click', () => { sidebar?.classList.add('open'); backdrop?.classList.remove('hidden'); });
  backdrop?.addEventListener('click', close);
  $$('.side-link, .mobile-tabs a').forEach((a) => a.addEventListener('click', close));

  $('#logout-btn')?.addEventListener('click', async () => {
    await api.auth.logout();
    user = null;
    toast('Logged out. See you soon!', 'info');
    location.hash = '#/';
  });

  const installBtn = $('#install-btn');
  if (installBtn && deferredInstall) {
    installBtn.classList.remove('hidden');
    installBtn.addEventListener('click', async () => {
      deferredInstall.prompt();
      await deferredInstall.userChoice;
      deferredInstall = null;
      installBtn.classList.add('hidden');
    });
  }
}

/* --------------------------------------------------------------------- init */

async function init() {
  try {
    if (firebaseEnabled) {
      const mod = await import('./firebase-backend.js');
      api = await mod.create();
    } else {
      api = await (await import('./store.js')).create();
    }
  } catch (err) {
    console.error('Backend init failed', err);
    root.innerHTML = `<div class="container" style="padding:80px 0"><div class="card card-pad center"><h2>Could not start the app</h2><p class="muted mt-1">${esc(err.message || '')}</p></div></div>`;
    return;
  }

  try { settings = { ...settings, ...(await api.settings()) }; } catch { /* ignore */ }
  try { user = await api.auth.current(); } catch { user = null; }

  window.addEventListener('hashchange', render);
  render();

  // PWA install prompt
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    const btn = $('#install-btn');
    if (btn) btn.classList.remove('hidden');
  });
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('SW registration failed', e));
  });
}

init();

// Debug handle for the console during development.
window.__skillhub = { get api() { return api; }, get user() { return user; } };
