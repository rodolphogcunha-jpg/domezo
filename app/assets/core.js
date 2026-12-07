/* EqLar · núcleo do app web: API, rotas, moldura, folhas e utilidades */
'use strict';
const EQ = window.EQ = { routes: {}, acts: {}, state: {}, timers: [] };

/* ---------- HTML seguro ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const raw = s => ({ __raw: String(s) });
const fmtV = v => v == null || v === false ? '' : Array.isArray(v) ? v.map(fmtV).join('') : (typeof v === 'object' && '__raw' in v) ? v.__raw : esc(v);
const html = (s, ...v) => raw(s.reduce((a, x, i) => a + x + (i < v.length ? fmtV(v[i]) : ''), ''));
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
EQ.html = html; EQ.raw = raw; EQ.esc = esc;

/* ---------- ícones (traço simples) ---------- */
const ICONS = {
  today: '<path d="M4 6h16M4 12h16M4 18h10"/><path d="m16 17 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  chat: '<path d="M4 5h16v11H9l-5 4z"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>',
  panel: '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/>',
  week: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  blocks: '<rect x="3" y="12" width="8" height="8" rx="1.5"/><rect x="13" y="12" width="8" height="8" rx="1.5"/><rect x="8" y="4" width="8" height="8" rx="1.5"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  check: '<path d="m5 12 5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>', send: '<path d="M4 12 20 4l-6 16-3-7z"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  logout: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  print: '<path d="M7 9V3h10v6M7 17H4V9h16v8h-3"/><rect x="7" y="14" width="10" height="7"/>', task: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
};
const icon = (n, extra = '') => raw(`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${ICONS[n] || ''}</svg>`);
EQ.icon = icon;

/* ---------- datas ---------- */
const WD = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const WD_SHORT = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const WD_LONG = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const D = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const ymd = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
const addDays = (s, n) => { const d = D(s); d.setDate(d.getDate() + n); return ymd(d); };
const longDate = s => { const d = D(s); const w = WD[d.getDay()]; return `${w[0].toUpperCase() + w.slice(1)}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`; };
const shortDate = s => { const d = D(s); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`; };
const hm = dt => (dt || '').slice(11, 16);
const fmtMin = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? (r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`) : `${r} min`; };
const isoWd = s => { const d = D(s).getDay(); return d === 0 ? 7 : d; };
Object.assign(EQ, { WD_SHORT, WD_LONG, MONTHS, D, ymd, addDays, longDate, shortDate, hm, fmtMin, isoWd });

/* ---------- API ---------- */
const BASE = location.pathname.replace(/[^/]*$/, '');
EQ.base = BASE;
async function api(route, { method = 'GET', body = null, params = null, form = null } = {}) {
  const qs = new URLSearchParams({ r: route, ...(params || {}) });
  const opt = { method, headers: { 'X-EqLar': '1' }, credentials: 'same-origin' };
  if (form) opt.body = form;
  else if (body) { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  let res;
  try { res = await fetch(`${BASE}api/?${qs}`, opt); }
  catch { const e = new Error('Sem conexão com a internet.'); e.offline = true; throw e; }
  let data = null;
  try { data = await res.json(); } catch { data = {}; }
  if (res.status === 401 && route !== 'login' && route !== 'password') { EQ.me = null; go('#/entrar'); }
  if (!res.ok) { const e = new Error(data.error || 'Não foi possível concluir.'); e.status = res.status; throw e; }
  return data;
}
EQ.api = api;
const post = (route, body) => api(route, { method: 'POST', body: body || {} });
EQ.post = post;

/* ---------- avisos ---------- */
let toastT;
function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'on' + (bad ? ' bad' : '');
  clearTimeout(toastT); toastT = setTimeout(() => t.className = '', bad ? 4200 : 2400);
}
EQ.toast = toast;
EQ.fail = e => toast(e.message || 'Algo deu errado.', true);

/* ---------- folhas (modais) ---------- */
function sheet(content, { wide = false, onClose } = {}) {
  const bg = document.createElement('div');
  bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${fmtV(content)}</div>`;
  document.body.append(bg);
  requestAnimationFrame(() => bg.classList.add('on'));
  const close = () => { bg.classList.remove('on'); setTimeout(() => bg.remove(), 200); document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-close]')) close(); });
  const first = bg.querySelector('input,textarea,select');
  if (first && matchMedia('(min-width:700px)').matches) setTimeout(() => first.focus(), 60);
  return { el: bg.firstElementChild, close };
}
EQ.sheet = sheet;
function confirmSheet(title, text, okLabel = 'Confirmar', danger = false) {
  return new Promise(res => {
    let done = false;
    const s = sheet(html`<h2>${title}</h2><p class="sub">${text}</p>
      <div class="actions"><button class="btn ghost" data-close>Cancelar</button><button class="btn ${danger ? 'warn' : ''}" data-ok>${okLabel}</button></div>`,
      { onClose: () => !done && res(false) });
    s.el.querySelector('[data-ok]').onclick = () => { done = true; s.close(); res(true); };
  });
}
EQ.confirm = confirmSheet;
const formData = el => { const o = {}; $$('[name]', el).forEach(i => { if (i.type === 'checkbox') o[i.name] = i.checked; else o[i.name] = i.value; }); return o; };
EQ.formData = formData;

/* ---------- rotas ---------- */
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
EQ.go = go;
function route(pattern, fn, opts = {}) { EQ.routes[pattern] = { fn, ...opts }; }
EQ.route = route;
function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
EQ.query = () => parseHash().query;
function setQuery(q) {
  const { path } = parseHash();
  const s = new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== '')).toString();
  history.replaceState(null, '', `#${path}${s ? '?' + s : ''}`);
}
EQ.setQuery = setQuery;

const isManager = () => EQ.me && (EQ.me.role === 'admin' || EQ.me.role === 'gestao');
EQ.isManager = isManager;

async function render() {
  EQ.timers.forEach(t => clearInterval(t)); EQ.timers = [];
  EQ.cleanup && EQ.cleanup(); EQ.cleanup = null;
  const { path, query } = parseHash();
  if (!EQ.me && path !== '/entrar') { EQ.afterLogin = location.hash; return go('#/entrar'); }
  if (EQ.me && EQ.me.must_change && path !== '/senha') return go('#/senha');
  if (EQ.me && EQ.boot.manual_pending && !['/manual', '/senha'].includes(path)) return go('#/manual');
  let match = null, params = [];
  for (const [pat, r] of Object.entries(EQ.routes)) {
    const re = new RegExp('^' + pat.replace(/:[a-z]+/g, '([^/]+)') + '$');
    const m = path.match(re);
    if (m) { match = r; params = m.slice(1).map(decodeURIComponent); break; }
  }
  if (!match || (match.manager && !isManager())) return go(isManager() ? '#/painel' : '#/hoje');
  EQ.acts = {};
  const app = $('#app');
  try {
    if (match.bare) { await match.fn(app, ...params, query); }
    else {
      frame(match.nav || path);
      const main = $('#main');
      main.innerHTML = '<div class="boot" style="min-height:40vh"><span class="logo-mark"></span></div>';
      await match.fn(main, ...params, query);
    }
  } catch (e) {
    if (e.status === 401) return;
    console.error(e);
    const main = $('#main') || app;
    main.innerHTML = html`<div class="empty" style="margin-top:40px">${e.message || 'Não foi possível carregar.'}<br><br><button class="btn sm" onclick="location.reload()">Tentar de novo</button></div>`.__raw;
  }
  if (!match.keepScroll) scrollTo(0, 0);
}
EQ.render = render;

/* Clique em qualquer [data-act] chama a ação registrada pela tela atual. */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = EQ.acts[el.dataset.act];
  if (fn) { e.preventDefault(); fn(el, e); }
});

/* ---------- moldura ---------- */
function navItems() {
  if (!isManager()) return [
    ['#/hoje', 'Hoje', 'today'], ['#/ponto', 'Ponto', 'clock'], ['#/conversa', 'Conversa', 'chat'], ['#/manual', 'Manual', 'book'],
  ];
  return [
    ['#/painel', 'Painel', 'panel'], ['#/semana', 'Semana', 'week'], ['#/tarefas', 'Tarefas', 'blocks'], ['#/conversa', 'Conversa', 'chat'],
    ['#/ponto', 'Ponto', 'clock'], ['#/equipe', 'Equipe', 'team'], ['#/manual', 'Manual', 'book'], ['#/ajustes', 'Ajustes', 'gear'],
  ];
}
const initials = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const avatar = (u, cls = '') => html`<span class="av ${cls}" style="background:${u.color || '#1D2A2E'}">${u.role === 'colab' && /\s[A-Z]$/.test(u.name) ? u.name.slice(-1) : initials(u.name)}</span>`;
EQ.avatar = avatar;

function frame(active) {
  const app = $('#app');
  const items = navItems();
  const cur = '#' + (active.startsWith('/') ? active : '/' + active);
  const isCur = h => cur === h || cur.startsWith(h + '/');
  const mobileTabs = isManager() ? items.filter(i => ['#/painel', '#/semana', '#/conversa', '#/tarefas'].includes(i[0])).concat([['#/mais', 'Mais', 'more']]) : items;
  if (!$('#main') || app.dataset.role !== EQ.me.role) {
    app.dataset.role = EQ.me.role;
    app.innerHTML = html`<div class="shell ${isManager() ? 'mgr' : 'staff'}">
      <aside class="side">
        <a class="brand" href="#/"><span class="logo-mark"></span>EqLar</a>
        <nav class="nav" id="sideNav"></nav>
        <div class="who">${avatar(EQ.me)}<div style="min-width:0;flex:1"><b style="display:block;font-size:14px">${EQ.me.name}</b><a class="tiny muted" href="#/senha">Trocar senha</a></div>
          <button class="icon-btn" data-act="logout" title="Sair">${icon('logout')}</button></div>
      </aside>
      <main class="main"><div class="mobile-top"><a class="brand" href="#/"><span class="logo-mark"></span>EqLar</a>
        <button class="icon-btn" data-act="menu" aria-label="Menu">${avatar(EQ.me, 'sm')}</button></div><div id="main"></div></main>
      <nav class="tabbar" id="tabNav"></nav></div>`.__raw;
  }
  const badge = h => h === '#/conversa' && EQ.unread ? html`<span class="badge">${EQ.unread}</span>` : '';
  $('#sideNav').innerHTML = items.map(([h, l, i]) => html`<a href="${h}" ${isCur(h) ? raw('aria-current="page"') : ''}>${icon(i)}${l}${badge(h)}</a>`.__raw).join('');
  $('#tabNav').innerHTML = mobileTabs.map(([h, l, i]) => html`<a href="${h}" ${isCur(h) ? raw('aria-current="page"') : ''}>${icon(i)}${l}${badge(h)}</a>`.__raw).join('');
}
EQ.frame = frame;
EQ.refreshBadges = () => { if ($('#sideNav')) frame(parseHash().path); };

EQ.globalActs = {
  logout: async () => { try { await post('logout'); } catch { } EQ.me = null; location.hash = '#/entrar'; location.reload(); },
  menu: () => {
    const extra = isManager() ? navItems().filter(i => !['#/painel', '#/semana', '#/conversa', '#/tarefas'].includes(i[0])) : [];
    const s = sheet(html`<div class="row" style="margin-bottom:14px">${avatar(EQ.me)}<div><h2 style="font-size:20px">${EQ.me.name}</h2><p class="muted small">${EQ.boot.house.name}</p></div></div>
      <div class="opts">${extra.map(([h, l, i]) => html`<a class="opt" href="${h}" data-close>${icon(i)}${l}</a>`)}
      <a class="opt" href="#/senha" data-close>${icon('gear')}Trocar senha</a>
      <button class="opt" data-close data-act="logout">${icon('logout')}Sair</button></div>`);
  },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el && !EQ.acts[el.dataset.act] && EQ.globalActs[el.dataset.act]) { e.preventDefault(); EQ.globalActs[el.dataset.act](el, e); }
});
route('/mais', main => { EQ.globalActs.menu(); history.back(); });

/* ---------- entrar e senha ---------- */
route('/entrar', async app => {
  if (EQ.me) return go('#/');
  app.innerHTML = html`<div class="login">
    <section class="login-art"><a class="brand" style="color:#fff"><span class="logo-mark" style="background:var(--a)"></span>EqLar</a>
      <div><h1>A casa em ordem, sem relatório.</h1><p>Tarefas do dia, conferência da gestão, ponto e conversa da casa num lugar só.</p>
      <div class="day" aria-hidden="true"><span style="background:var(--a);flex:8"></span><span style="background:var(--b);flex:7"></span></div></div>
    </section>
    <section class="login-form"><form id="loginForm" autocomplete="on">
      <div><h2>Entrar</h2><p class="muted">Use o usuário e a senha que a gestão passou para você.</p></div>
      <label class="field"><span>Usuário</span><input class="input" name="login" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="field"><span>Senha</span><input class="input" name="password" type="password" autocomplete="current-password" required></label>
      <p class="err" id="loginErr"></p>
      <button class="btn lg" type="submit">Entrar</button>
      <p class="small muted" style="text-align:center">Usa Android? <a href="${EQ.base}android/eqlar.apk">Baixe o app EqLar</a> para ler as etiquetas NFC e bater o ponto mesmo sem internet.</p>
    </form></section></div>`.__raw;
  $('#loginForm').onsubmit = async e => {
    e.preventDefault();
    const b = e.target.querySelector('button'); b.disabled = true; $('#loginErr').textContent = '';
    try {
      await post('login', formData(e.target));
      await loadMe();
      const to = EQ.afterLogin && !EQ.afterLogin.includes('entrar') ? EQ.afterLogin : '#/';
      EQ.afterLogin = null; go(to);
    } catch (err) { $('#loginErr').textContent = err.message; b.disabled = false; }
  };
}, { bare: true });

route('/senha', async main => {
  const forced = EQ.me.must_change;
  main.innerHTML = html`<div class="top"><div><h1>${forced ? 'Crie sua senha' : 'Trocar senha'}</h1>
    <p>${forced ? 'É seu primeiro acesso. Troque a senha provisória por uma só sua.' : 'Use pelo menos 6 caracteres.'}</p></div></div>
    <form class="card stack" id="pwForm" style="max-width:420px">
      <label class="field"><span>${forced ? 'Senha provisória' : 'Senha atual'}</span><input class="input" type="password" name="current" autocomplete="current-password" required></label>
      <label class="field"><span>Nova senha</span><input class="input" type="password" name="new" minlength="6" autocomplete="new-password" required></label>
      <label class="field"><span>Repita a nova senha</span><input class="input" type="password" name="again" minlength="6" autocomplete="new-password" required></label>
      <p class="err" id="pwErr"></p>
      <button class="btn" type="submit">Salvar senha</button></form>`.__raw;
  $('#pwForm').onsubmit = async e => {
    e.preventDefault();
    const d = formData(e.target);
    if (d.new !== d.again) return $('#pwErr').textContent = 'As duas senhas novas não são iguais.';
    try { await post('password', d); EQ.me.must_change = 0; toast('Senha salva.'); go('#/'); }
    catch (err) { $('#pwErr').textContent = err.message; }
  };
});
route('/', () => go(isManager() ? '#/painel' : '#/hoje'));

/* ---------- início ---------- */
async function loadMe() {
  const b = await api('me');
  EQ.boot = b; EQ.me = b.user; EQ.team = b.team || [];
  return b;
}
EQ.loadMe = loadMe;
EQ.colabs = () => EQ.team.filter(u => u.role === 'colab');
EQ.person = id => EQ.team.find(u => u.id === +id) || { name: '?', color: '#999' };

async function pollUnread() {
  if (!EQ.me) return;
  try {
    const r = await api('unread');
    if (r.unread !== EQ.unread) { EQ.unread = r.unread; EQ.refreshBadges(); }
  } catch { }
}
EQ.pollUnread = pollUnread;

EQ.start = async () => {
  try { await loadMe(); } catch (e) { EQ.me = null; }
  addEventListener('hashchange', render);
  render();
  pollUnread();
  setInterval(pollUnread, 30000);
  addEventListener('online', () => EQ.flushPunches && EQ.flushPunches());
  EQ.flushPunches && EQ.flushPunches();
};
