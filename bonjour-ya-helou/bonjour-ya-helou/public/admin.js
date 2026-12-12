'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fr = o => (o && (o.fr || o.en || o.ar)) || '';
const SHOP = (location.pathname.match(/^\/admin\/([a-z0-9-]+)/) || [])[1];
const API = '/api/s/' + SHOP;
let me = null, currency = 'DA';
const money = n => Number(n || 0).toLocaleString('fr-DZ') + ' ' + currency;
let orders = new Map(), calls = [], menuData = null, tab = 'orders';
let view = localStorage.getItem('pf_view') || 'all';
const fresh = new Set();
const TAG_LABELS = { new: 'Nouveau', best: 'Best-seller', veg: 'Végétarien', spicy: 'Épicé', nuts: 'Fruits à coque', gluten: 'Gluten', lactose: 'Lactose' };
const ST = { bar: 'Bar', kitchen: 'Cuisine' };
const DAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

async function api(path, opts = {}) {
  const r = await fetch(API + path, { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
  if (r.status === 401) { showLogin(); throw new Error('auth'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Erreur');
  return d;
}
function toast(msg, bad) { const d = document.createElement('div'); d.className = 'toast'; d.style.background = bad ? 'var(--bad)' : ''; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 3000); }
function brand(colors) { for (const k of ['brand', 'accent', 'bg']) if (colors && colors[k]) document.documentElement.style.setProperty('--' + k, colors[k]); }

// ================= login =================
if (!SHOP) { $('#pick').classList.remove('hidden'); $('#pickForm').onsubmit = e => { e.preventDefault(); location.href = '/admin/' + $('#pickId').value.trim().toLowerCase(); }; }
async function showLogin() {
  $('#app').classList.add('hidden'); $('#login').classList.remove('hidden');
  const info = await fetch(API + '/info').then(r => r.ok ? r.json() : null).catch(() => null);
  if (!info) { $('#loginName').textContent = 'Café introuvable'; $('#loginForm').classList.add('hidden'); return; }
  brand(info.colors); $('#loginName').textContent = info.name;
  if (info.logo) { $('#loginLogo').src = info.logo; $('#loginLogo').classList.remove('hidden'); }
}
$('#loginForm').onsubmit = async e => {
  e.preventDefault();
  const r = await fetch(API + '/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: $('#user').value, password: $('#pw').value }) });
  if (r.ok) start(); else $('#loginErr').textContent = r.status === 429 ? 'Trop d\'essais, attendez une minute.' : 'Identifiants incorrects';
};
$('#logout').onclick = async () => { await fetch(API + '/logout', { method: 'POST' }); location.reload(); };

// ================= sound & alarm =================
let audio = null;
$('#soundBtn').onclick = () => { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); beep(); $('#soundBtn').textContent = '🔔 Son activé'; };
function beep(freq = 880, n = 2) {
  if (!audio) return;
  for (let i = 0; i < n; i++) {
    const d = i * 0.25, o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.35, audio.currentTime + d); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + d + 0.2);
    o.start(audio.currentTime + d); o.stop(audio.currentTime + d + 0.2);
  }
}
let lostSince = null;
setInterval(() => {
  const lost = lostSince && Date.now() - lostSince > 10000;
  $('#alarm').classList.toggle('hidden', !lost);
  if (lost) beep(440, 3);
}, 3000);

// ================= tabs =================
function tabsFor() {
  const t = [['orders', 'Commandes'], ['tables', 'Tables'], ['menu', 'Menu']];
  if (me.role === 'owner') t.push(['feedback', 'Avis'], ['reports', 'Rapports'], ['settings', 'Réglages']);
  return t;
}
function renderTabs() {
  const waiting = [...orders.values()].filter(o => o.status === 'new').length + calls.length;
  $('#tabs').innerHTML = tabsFor().map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${l}${k === 'orders' && waiting ? `<span class="badge">${waiting}</span>` : ''}</button>`).join('');
  document.title = (waiting ? `(${waiting}) ` : '') + me.shop.name;
}
$('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) { tab = b.dataset.tab; renderTabs(); show(); } };
function show() {
  ({ orders: showOrders, tables: showTables, menu: showMenu, feedback: showFeedback, reports: showReports, settings: showSettings })[tab]();
}

// ================= orders board =================
const age = ts => { const m = Math.floor((Date.now() - ts) / 60000); return m < 1 ? 'à l\'instant' : m + ' min'; };
const isLate = o => ['new', 'preparing'].includes(o.status) && (Date.now() - o.createdAt) / 60000 > (me.shop.lateMinutes || 15);
function stationView(o) { // for bar / kitchen screens
  return o.stations[view] && o.status !== 'cancelled' && o.status !== 'served';
}
function orderCard(o, stationMode) {
  const lines = stationMode ? o.items.filter(l => l.station === view) : o.items;
  const stState = stationMode ? o.stations[view] : o.status;
  const next = { new: ['preparing', 'Commencer'], preparing: ['ready', 'Prêt ✓'], ready: stationMode ? null : ['served', 'Servie ✓'] }[stState];
  const multi = Object.keys(o.stations).length > 1;
  return `<div class="order ${fresh.has(o.id) ? 'fresh' : ''} ${isLate(o) ? 'late' : ''}">
    <div class="head"><span class="tbl">Table ${o.table}</span><span class="muted">n°${o.number}</span><span class="age">${age(o.createdAt)}</span></div>
    ${o.serveTogether ? `<div class="together">⏸ Servir tout ensemble</div>` : ''}
    ${!stationMode && multi ? `<div class="stations">${Object.entries(o.stations).map(([k, v]) => `<span class="stpill ${v}">${ST[k]} ${v === 'ready' ? '✓' : v === 'preparing' ? '…' : '•'}</span>`).join('')}</div>` : ''}
    ${stationMode && multi ? `<div class="stations">${Object.entries(o.stations).filter(([k]) => k !== view).map(([k, v]) => `<span class="stpill ${v}">${ST[k]} ${v === 'ready' ? 'prêt ✓' : v === 'preparing' ? 'en cours' : 'pas commencé'}</span>`).join('')}</div>` : ''}
    <ul>${lines.map(l => `<li class="${!stationMode && o.stations[l.station] === 'ready' && o.status !== 'ready' ? 'done' : ''}"><b>${l.qty}×</b> ${esc(fr(l.name))}${!stationMode && multi ? `<span class="st">${ST[l.station]}</span>` : ''}</li>`).join('')}</ul>
    ${o.note ? `<div class="note">📝 ${esc(o.note)}</div>` : ''}
    ${stationMode ? '' : `<div class="muted" style="font-size:14px;margin-bottom:8px">${money(o.total)}</div>`}
    <div class="actions">
      ${next ? `<button class="btn small" data-act="${o.id}" data-st="${next[0]}" ${stationMode ? `data-station="${view}"` : ''}>${next[1]}</button>` : ''}
      ${!stationMode && o.status === 'new' ? `<button class="btn ghost small" data-act="${o.id}" data-st="cancelled">Annuler</button>` : ''}
      <button class="btn ghost small" data-print="${o.id}" title="Imprimer le ticket">🖨️</button>
    </div></div>`;
}
function showOrders() {
  const list = [...orders.values()].sort((a, b) => a.createdAt - b.createdAt);
  const autoPrint = localStorage.getItem('pf_autoprint') === '1';
  let board;
  if (view === 'all') {
    const col = (st, title) => { const l = list.filter(o => o.status === st); return `<div class="col"><h2>${title} <span>${l.length || ''}</span></h2>${l.map(o => orderCard(o, false)).join('') || '<p class="muted">—</p>'}</div>`; };
    board = `<div class="board">${col('new', 'Nouvelles')}${col('preparing', 'En préparation')}${col('ready', 'Prêtes à servir')}</div>`;
  } else {
    const l = list.filter(stationView);
    const col = (st, title) => { const x = l.filter(o => o.stations[view] === st); return `<div class="col"><h2>${title} <span>${x.length || ''}</span></h2>${x.map(o => orderCard(o, true)).join('') || '<p class="muted">—</p>'}</div>`; };
    board = `<div class="board">${col('new', 'À faire')}${col('preparing', 'En cours')}${col('ready', 'Prêt — en attente du serveur')}</div>`;
  }
  $('#main').innerHTML = `
    <div class="viewbar no-print">
      <button data-view="all" class="${view === 'all' ? 'on' : ''}">🧑‍🍳 Salle (tout)</button>
      <button data-view="bar" class="${view === 'bar' ? 'on' : ''}">☕ Écran Bar</button>
      <button data-view="kitchen" class="${view === 'kitchen' ? 'on' : ''}">🍳 Écran Cuisine</button>
      <span class="grow"></span>
      <label class="row" style="margin:0;color:var(--ink)"><input type="checkbox" id="autoPrint" style="width:auto" ${autoPrint ? 'checked' : ''}> Imprimer automatiquement chaque nouvelle commande</label>
    </div>
    ${view === 'all' && calls.length ? `<div class="calls">${calls.map(c => `<div class="call">${c.kind === 'bill' ? '🧾 Addition' : '🙋 Serveur'} · Table ${c.table} <span class="muted" style="font-weight:400">${age(c.createdAt)}</span><button class="btn small" data-call="${c.id}">OK</button></div>`).join('')}</div>` : ''}
    ${board}`;
}
document.addEventListener('click', async e => {
  const v = e.target.closest('[data-view]');
  if (v) { view = v.dataset.view; localStorage.setItem('pf_view', view); return showOrders(); }
  const a = e.target.closest('[data-act]');
  if (a) {
    if (a.dataset.st === 'cancelled' && !confirm('Annuler cette commande ?')) return;
    a.disabled = true;
    const body = { status: a.dataset.st }; if (a.dataset.station) body.station = a.dataset.station;
    try { const o = await api('/orders/' + a.dataset.act, { method: 'PATCH', body }); orders.set(o.id, o); fresh.delete(o.id); refreshView(); } catch (err) { a.disabled = false; toast(err.message, true); }
    return;
  }
  const c = e.target.closest('[data-call]');
  if (c) { await api('/calls/' + c.dataset.call, { method: 'DELETE' }); calls = calls.filter(x => x.id !== c.dataset.call); return refreshView(); }
  const p = e.target.closest('[data-print]');
  if (p) return printTicket(orders.get(p.dataset.print));
});
document.addEventListener('change', e => { if (e.target.id === 'autoPrint') localStorage.setItem('pf_autoprint', e.target.checked ? '1' : '0'); });
function refreshView() { renderTabs(); if (tab === 'orders') showOrders(); if (tab === 'tables' && !$('#main [data-qr]')) showTables(); }
setInterval(() => { if (tab === 'orders' || tab === 'tables') refreshView(); }, 30000);

function printTicket(o) {
  if (!o) return;
  const d = new Date(o.createdAt);
  $('#ticket').innerHTML = `<h2>${esc(me.shop.name)}</h2><div style="text-align:center">${d.toLocaleDateString('fr-FR')} ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
    <div class="big">TABLE ${o.table}</div><div style="text-align:center">Commande n°${o.number}${o.serveTogether ? '<br>** SERVIR TOUT ENSEMBLE **' : ''}</div><hr>
    ${o.items.map(l => `<div>${l.qty} x ${esc(fr(l.name))} <span style="float:right">${(l.price * l.qty).toLocaleString('fr-DZ')}</span></div>`).join('')}
    <hr>${o.note ? `<div>Note : ${esc(o.note)}</div><hr>` : ''}<div style="font-weight:700">TOTAL <span style="float:right">${money(o.total)}</span></div>`;
  document.body.classList.add('printing-ticket');
  setTimeout(() => { window.print(); document.body.classList.remove('printing-ticket'); }, 50);
}

// ================= tables: map + QR =================
function tableState(n) {
  const os = [...orders.values()].filter(o => o.table === n && !['served', 'cancelled'].includes(o.status));
  const cs = calls.filter(c => c.table === n);
  if (cs.length) return ['call', cs.some(c => c.kind === 'bill') ? '🧾 Addition demandée' : '🙋 Appelle le serveur'];
  if (os.some(isLate)) return ['late', '⚠️ En retard'];
  if (os.some(o => o.status === 'ready')) return ['ready', '✅ Prête à servir'];
  if (os.length) return ['ordered', '⏳ Commande en cours'];
  return ['free', 'Libre'];
}
async function showTables(qr) {
  if (qr) {
    const d = await api('/tables');
    $('#main').innerHTML = `<div class="row no-print" style="margin-bottom:14px"><button class="btn ghost small" id="backMap">← Plan des tables</button>
      <button class="btn small" onclick="window.print()">🖨️ Imprimer les QR codes</button>
      <span class="muted">Le nombre de tables se change dans Réglages.</span></div>
      <div class="qr-grid" data-qr="1">${d.tables.map(t => `<div class="qr-card">
        ${me.shop.logo ? `<img class="logo" src="${esc(me.shop.logo)}" alt="">` : `<b>${esc(me.shop.name)}</b>`}
        <div class="s">Scannez pour commander · Scan to order · امسح للطلب</div>
        <div class="qr"><img src="${API}/qr/${t.table}.svg?v=${esc(t.code)}" width="170" height="170" alt="QR table ${t.table}"></div>
        <div class="t">Table ${t.table}</div></div>`).join('')}</div>`;
    $('#backMap').onclick = () => showTables();
    return;
  }
  const cells = [];
  for (let n = 1; n <= me.shop.tables; n++) { const [cls, label] = tableState(n); cells.push(`<button class="tcell ${cls}" data-table="${n}"><div class="n">${n}</div><div class="s">${label}</div></button>`); }
  $('#main').innerHTML = `<div class="row" style="margin-bottom:12px"><div class="legend grow"><span class="l-free">Libre</span><span class="l-ordered">Commande en cours</span><span class="l-ready">Prête à servir</span><span class="l-late">En retard</span><span class="l-call">Appel / addition</span></div>
    ${me.role === 'owner' ? '<button class="btn small" id="qrBtn">🔳 QR codes à imprimer</button>' : ''}</div><div class="tmap">${cells.join('')}</div>`;
  const q = $('#qrBtn'); if (q) q.onclick = () => showTables(true);
}
document.addEventListener('click', e => {
  const c = e.target.closest('[data-table]');
  if (!c) return;
  const n = Number(c.dataset.table);
  const today = [...orders.values()].filter(o => o.table === n && o.status !== 'cancelled').sort((a, b) => b.createdAt - a.createdAt);
  const open = today.filter(o => o.status !== 'served');
  modal(`<h3>Table ${n}</h3>
    ${today.length ? today.map(o => `<div class="fb"><b>n°${o.number}</b> · ${age(o.createdAt)} · <span class="stpill ${o.status === 'served' ? 'ready' : o.status}">${({ new: 'Nouvelle', preparing: 'En préparation', ready: 'Prête', served: 'Servie' })[o.status]}</span>
      <div class="muted">${o.items.map(l => l.qty + '× ' + esc(fr(l.name))).join(', ')} · ${money(o.total)}</div></div>`).join('') : '<p class="muted">Aucune commande depuis 24 h.</p>'}
    ${open.length ? `<p><b>À encaisser (non servies incluses) : ${money(open.reduce((s, o) => s + o.total, 0))}</b></p>` : ''}
    <p><b>Total des dernières 24 h : ${money(today.reduce((s, o) => s + o.total, 0))}</b></p>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-close>Fermer</button></div>`);
});

// ================= modal helper =================
function modal(html) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-close]')) bg.remove(); });
  document.body.appendChild(bg);
  return bg;
}

// ================= image upload (resized in the browser) =================
function pickImage(kind) {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/*';
    input.onchange = () => {
      const f = input.files[0]; if (!f) return reject(new Error('aucun fichier'));
      const img = new Image();
      img.onload = async () => {
        const max = kind === 'logo' ? 512 : 1000;
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        const dataUrl = kind === 'logo' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.82);
        try { resolve((await api('/upload', { method: 'POST', body: { dataUrl, kind } })).url); } catch (err) { reject(err); }
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => reject(new Error('image illisible'));
      img.src = URL.createObjectURL(f);
    };
    input.click();
  });
}

// ================= menu =================
let draft = null, dirty = false;
async function showMenu() {
  menuData = await api('/menu');
  if (me.role !== 'owner') {
    $('#main').innerHTML = `<p class="muted">Désactivez un article dès qu'il est épuisé : il apparaît « Épuisé » chez les clients.</p>` +
      menuData.categories.map(c => `<div class="panel"><h3>${esc(fr(c.name))}</h3><table class="t">${c.items.map(i => `<tr><td>${esc(fr(i.name))}</td><td style="width:60px"><button class="switch ${i.available ? 'on' : ''}" data-avail="${esc(i.id)}"></button></td></tr>`).join('')}</table></div>`).join('');
    return;
  }
  if (!dirty) draft = JSON.parse(JSON.stringify({ categories: menuData.categories }));
  renderEditor();
}
function renderEditor() {
  $('#main').innerHTML = `
    <div class="row" style="margin-bottom:12px"><p class="muted grow" style="margin:0">Ajoutez, modifiez et réorganisez le menu, puis cliquez sur <b>Enregistrer</b>. L'interrupteur de disponibilité s'applique tout de suite.</p>
      <button class="btn small" id="addCat">+ Catégorie</button></div>
    ${draft.categories.map((c, ci) => `
      <div class="ed-cat">
        <div class="hd">
          <b class="grow" style="font-size:17px">${esc(fr(c.name)) || '<i class="muted">Sans nom</i>'}</b>
          <select data-cst="${ci}" title="Où se prépare cette catégorie ?"><option value="bar" ${c.station !== 'kitchen' ? 'selected' : ''}>☕ Bar</option><option value="kitchen" ${c.station === 'kitchen' ? 'selected' : ''}>🍳 Cuisine</option></select>
          <button class="iconbtn" data-cmove="${ci}:-1" title="Monter">↑</button><button class="iconbtn" data-cmove="${ci}:1" title="Descendre">↓</button>
          <button class="iconbtn" data-cedit="${ci}" title="Renommer">✎</button><button class="iconbtn" data-cdel="${ci}" title="Supprimer">🗑</button>
          <button class="btn small" data-iadd="${ci}">+ Article</button>
        </div>
        ${c.items.map((i, ii) => `
          <div class="ed-item">
            ${i.photo ? `<img class="ph" src="${esc(i.photo)}" alt="">` : '<div class="ph">📷</div>'}
            <div class="nm"><b>${esc(fr(i.name)) || '<i class="muted">Sans nom</i>'}</b><small>${esc(i.name.en || '')}${i.name.ar ? ' · <span dir="rtl">' + esc(i.name.ar) + '</span>' : ''}</small>
              <small>${(i.tags || []).map(t => TAG_LABELS[t]).join(' · ')}</small></div>
            <b style="white-space:nowrap">${money(i.price)}</b>
            <button class="switch ${i.available ? 'on' : ''}" data-avail="${esc(i.id)}" data-ci="${ci}" data-ii="${ii}" title="Disponible"></button>
            <button class="iconbtn" data-imove="${ci}:${ii}:-1">↑</button><button class="iconbtn" data-imove="${ci}:${ii}:1">↓</button>
            <button class="iconbtn" data-iedit="${ci}:${ii}">✎</button><button class="iconbtn" data-idel="${ci}:${ii}">🗑</button>
          </div>`).join('') || '<p class="muted" style="padding:0 12px">Aucun article.</p>'}
      </div>`).join('')}
    <div class="savebar"><span class="muted grow">${dirty ? '⚠️ Modifications non enregistrées' : 'Tout est enregistré'}</span>
      ${dirty ? '<button class="btn ghost" id="discard">Annuler les modifications</button>' : ''}<button class="btn" id="saveMenu" ${dirty ? '' : 'disabled'}>Enregistrer le menu</button></div>`;
}
function touch() { dirty = true; renderEditor(); }
const swap = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return; [arr[i], arr[j]] = [arr[j], arr[i]]; };
document.addEventListener('click', async e => {
  if (tab !== 'menu') return;
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.avail) {
    const on = !t.classList.contains('on');
    t.classList.toggle('on', on);
    try {
      await api('/items/' + d.avail, { method: 'PATCH', body: { available: on } });
      if (draft && d.ci !== undefined && draft.categories[d.ci] && draft.categories[d.ci].items[d.ii]) draft.categories[d.ci].items[d.ii].available = on;
    } catch (err) { t.classList.toggle('on', !on); toast(err.message === 'not found' ? 'Enregistrez d\'abord le menu' : err.message, true); }
    return;
  }
  if (t.id === 'addCat') return catModal(null);
  if (d.cedit) return catModal(Number(d.cedit));
  if (d.cdel) { const c = draft.categories[d.cdel]; if (confirm(`Supprimer la catégorie « ${fr(c.name)} » et ses ${c.items.length} articles ?`)) { draft.categories.splice(d.cdel, 1); touch(); } return; }
  if (d.cmove) { const [i, dir] = d.cmove.split(':').map(Number); swap(draft.categories, i, dir); return touch(); }
  if (d.iadd) return itemModal(Number(d.iadd), null);
  if (d.iedit) { const [ci, ii] = d.iedit.split(':').map(Number); return itemModal(ci, ii); }
  if (d.idel) { const [ci, ii] = d.idel.split(':').map(Number); if (confirm(`Supprimer « ${fr(draft.categories[ci].items[ii].name)} » ?`)) { draft.categories[ci].items.splice(ii, 1); touch(); } return; }
  if (d.imove) { const [ci, ii, dir] = d.imove.split(':').map(Number); swap(draft.categories[ci].items, ii, dir); return touch(); }
  if (t.id === 'discard') { dirty = false; return showMenu(); }
  if (t.id === 'saveMenu') {
    t.disabled = true;
    try { const m = await api('/menu', { method: 'PUT', body: draft }); dirty = false; draft = JSON.parse(JSON.stringify(m)); renderEditor(); toast('Menu enregistré ✓'); }
    catch (err) { t.disabled = false; toast(err.message, true); }
  }
});
document.addEventListener('change', e => { const s = e.target.closest('[data-cst]'); if (s) { draft.categories[s.dataset.cst].station = s.value; touch(); } });
window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

const tri = (prefix, o, area) => ['fr', 'en', 'ar'].map(l => `<div><label>${({ fr: 'Français', en: 'English', ar: 'العربية' })[l]}</label>${area
  ? `<textarea id="${prefix}-${l}" rows="2" ${l === 'ar' ? 'dir="rtl"' : ''}>${esc(o && o[l])}</textarea>`
  : `<input id="${prefix}-${l}" value="${esc(o && o[l])}" ${l === 'ar' ? 'dir="rtl"' : ''}>`}</div>`).join('');
const readTri = prefix => ({ fr: $(`#${prefix}-fr`).value.trim(), en: $(`#${prefix}-en`).value.trim(), ar: $(`#${prefix}-ar`).value.trim() });

function catModal(ci) {
  const c = ci === null ? { name: {}, station: 'bar', items: [] } : draft.categories[ci];
  const m = modal(`<h3>${ci === null ? 'Nouvelle catégorie' : 'Modifier la catégorie'}</h3>
    <div class="grid3">${tri('cn', c.name)}</div>
    <label>Préparée au</label><select id="cst"><option value="bar">☕ Bar (boissons)</option><option value="kitchen" ${c.station === 'kitchen' ? 'selected' : ''}>🍳 Cuisine (plats, desserts)</option></select>
    <div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn ghost" data-close>Annuler</button><button class="btn" id="okCat">OK</button></div>`);
  m.querySelector('#okCat').onclick = () => {
    const name = readTri('cn'); if (!name.fr && !name.en) return toast('Nom en français ou en anglais requis', true);
    if (ci === null) draft.categories.push({ id: '', name, station: $('#cst').value, items: [] });
    else Object.assign(c, { name, station: $('#cst').value });
    m.remove(); touch();
  };
}
function itemModal(ci, ii) {
  const it = ii === null ? { id: '', name: {}, desc: {}, price: 0, available: true, photo: '', tags: [] } : JSON.parse(JSON.stringify(draft.categories[ci].items[ii]));
  const m = modal(`<h3>${ii === null ? 'Nouvel article' : 'Modifier l\'article'}</h3>
    <div class="photo-pick">${it.photo ? `<img src="${esc(it.photo)}" id="phPrev" alt="">` : '<div class="ph" id="phPrev">📷</div>'}
      <div><button class="btn small" id="phUp">Choisir une photo</button> ${it.photo ? '<button class="btn ghost small" id="phDel">Retirer</button>' : ''}
      <div class="muted" style="font-size:13px;margin-top:6px">Photo carrée de préférence. Elle est réduite automatiquement.</div></div></div>
    <h4 style="margin:14px 0 0">Nom</h4><div class="grid3">${tri('in', it.name)}</div>
    <h4 style="margin:14px 0 0">Description (facultatif)</h4><div class="grid3">${tri('id', it.desc, true)}</div>
    <div class="grid2"><div><label>Prix (${esc(currency)})</label><input type="number" id="ip" min="0" step="10" value="${it.price}"></div>
      <div><label>Disponible</label><select id="iav"><option value="1">Oui</option><option value="0" ${it.available ? '' : 'selected'}>Non (épuisé)</option></select></div></div>
    <label>Étiquettes</label><div class="tagpick">${Object.entries(TAG_LABELS).map(([k, l]) => `<label><input type="checkbox" value="${k}" ${it.tags.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn ghost" data-close>Annuler</button><button class="btn" id="okItem">OK</button></div>`);
  m.querySelector('#phUp').onclick = async () => {
    try { it.photo = await pickImage('item'); m.querySelector('#phPrev').outerHTML = `<img src="${esc(it.photo)}" id="phPrev" alt="">`; } catch (err) { toast(err.message, true); }
  };
  const del = m.querySelector('#phDel'); if (del) del.onclick = () => { it.photo = ''; m.querySelector('#phPrev').outerHTML = '<div class="ph" id="phPrev">📷</div>'; };
  m.querySelector('#okItem').onclick = () => {
    const name = readTri('in'); if (!name.fr && !name.en) return toast('Nom en français ou en anglais requis', true);
    const price = Number($('#ip').value); if (!(price >= 0)) return toast('Prix invalide', true);
    Object.assign(it, { name, desc: readTri('id'), price: Math.round(price), available: $('#iav').value === '1', tags: [...m.querySelectorAll('.tagpick input:checked')].map(x => x.value) });
    if (ii === null) draft.categories[ci].items.push(it); else draft.categories[ci].items[ii] = it;
    m.remove(); touch();
  };
}

// ================= feedback =================
async function showFeedback() {
  const { feedback } = await api('/feedback');
  const avg = feedback.length ? (feedback.reduce((s, f) => s + f.rating, 0) / feedback.length).toFixed(1) : '—';
  $('#main').innerHTML = `<div class="stats"><div class="stat"><div class="v">${avg} ★</div><div class="l">note moyenne (${feedback.length} avis)</div></div>
    <div class="stat"><div class="v">${feedback.filter(f => f.rating <= 2).length}</div><div class="l">avis négatifs (1–2 ★) à traiter</div></div></div>
    <div class="panel"><h3>Avis privés des clients</h3><p class="muted" style="margin-top:0">Ces avis ne sont visibles que par vous. Après avoir noté, chaque client voit aussi le lien vers votre page Google, quelle que soit sa note.</p>
    ${feedback.map(f => `<div class="fb"><span class="st">${'★'.repeat(f.rating)}<span style="color:var(--line)">${'★'.repeat(5 - f.rating)}</span></span>
      <span class="muted"> · Table ${f.table} · commande n°${f.number} · ${new Date(f.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</span>
      ${f.comment ? `<div>${esc(f.comment)}</div>` : ''}</div>`).join('') || '<p class="muted">Pas encore d\'avis.</p>'}</div>`;
}

// ================= reports =================
let rDays = 7;
async function showReports() {
  const r = await api('/reports?days=' + rDays);
  const bars = (vals, labels, fmt) => { const max = Math.max(1, ...vals); return `<div class="chart">${vals.map((v, i) => `<div class="b"><i style="height:${v / max * 100}%"></i><span class="tip">${esc(labels[i])} : ${fmt(v)}</span></div>`).join('')}</div>
    <div class="axis">${labels.map((l, i) => `<span>${vals.length > 12 && i % 3 ? '' : esc(l)}</span>`).join('')}</div>`; };
  const first = Math.min(6, r.byHour.findIndex(v => v > 0) < 0 ? 6 : r.byHour.findIndex(v => v > 0));
  const hours = r.byHour.map((v, h) => ({ v, h })).filter(x => x.h >= first);
  $('#main').innerHTML = `
    <div class="viewbar">${[[1, 'Aujourd\'hui'], [7, '7 jours'], [30, '30 jours']].map(([d, l]) => `<button data-days="${d}" class="${rDays === d ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="stats">
      <div class="stat"><div class="v">${money(r.revenue)}</div><div class="l">chiffre d'affaires (commandes QR)</div></div>
      <div class="stat"><div class="v">${r.orders}</div><div class="l">commandes</div></div>
      <div class="stat"><div class="v">${money(r.avgTicket)}</div><div class="l">ticket moyen</div></div>
      <div class="stat"><div class="v">${r.avgPrep == null ? '—' : r.avgPrep + ' min'}</div><div class="l">temps moyen de préparation</div></div>
      <div class="stat"><div class="v">${r.rating == null ? '—' : r.rating + ' ★'}</div><div class="l">note moyenne (${r.ratings} avis)</div></div>
    </div>
    <div class="grid2">
      ${rDays > 1 ? `<div class="panel"><h3>Chiffre d'affaires par jour</h3>${bars(r.byDay.map(d => d.revenue), r.byDay.map(d => d.date.slice(8) + '/' + d.date.slice(5, 7)), money)}</div>` : ''}
      <div class="panel"><h3>Commandes par heure</h3>${bars(hours.map(x => x.v), hours.map(x => x.h + 'h'), v => v + ' commande' + (v > 1 ? 's' : ''))}<p class="muted" style="font-size:13px">Repérez les heures de pointe pour prévoir le personnel.</p></div>
      <div class="panel"><h3>🏆 Les plus vendus</h3>${r.best.length ? `<table class="t"><tr><th>Article</th><th>Qté</th><th>Chiffre</th></tr>${r.best.map(i => `<tr><td>${esc(fr(i.name))}</td><td>${i.qty}</td><td>${money(i.revenue)}</td></tr>`).join('')}</table>` : '<p class="muted">Pas encore de ventes.</p>'}</div>
      <div class="panel"><h3>🐢 Les moins vendus</h3><table class="t"><tr><th>Article</th><th>Qté</th><th>Chiffre</th></tr>${r.worst.map(i => `<tr><td>${esc(fr(i.name))}</td><td>${i.qty}</td><td>${money(i.revenue)}</td></tr>`).join('')}</table>
        <p class="muted" style="font-size:13px">À mettre en avant (photo, étiquette « Nouveau », happy hour) ou à retirer.</p></div>
    </div>`;
}
document.addEventListener('click', e => { const b = e.target.closest('[data-days]'); if (b) { rDays = Number(b.dataset.days); showReports(); } });

// ================= settings =================
async function showSettings() {
  const s = await api('/settings');
  const { users } = await api('/users');
  const hh = s.happyHour;
  $('#main').innerHTML = `
  <div class="panel"><h3>Identité du café</h3>
    <div class="grid2"><div><label>Nom</label><input id="sName" value="${esc(s.name)}"></div><div><label>Slogan (sous le logo)</label><input id="sSlogan" value="${esc(s.slogan)}"></div></div>
    <label>Phrase d'accueil</label><div class="grid3">${tri('sTag', s.tagline)}</div>
    <label>Logo</label><div class="photo-pick">${s.logo ? `<img src="${esc(s.logo)}" id="logoPrev" style="object-fit:contain" alt="">` : '<div class="ph" id="logoPrev">Logo</div>'}<button class="btn small" id="logoUp">Changer le logo</button></div>
    <div class="grid3"><div><label>Couleur principale (boutons)</label><input type="color" id="cBrand" value="${esc(s.colors.brand)}"></div>
      <div><label>Couleur d'accent</label><input type="color" id="cAccent" value="${esc(s.colors.accent)}"></div>
      <div><label>Couleur de fond</label><input type="color" id="cBg" value="${esc(s.colors.bg)}"></div></div>
  </div>
  <div class="panel"><h3>Langues, liens et tables</h3>
    <label>Langues proposées aux clients</label><div class="days">${[['fr', 'Français'], ['en', 'English'], ['ar', 'العربية']].map(([k, l]) => `<label><input type="checkbox" class="sLang" value="${k}" ${s.languages.includes(k) ? 'checked' : ''}> ${l}</label>`).join('')}</div>
    <div class="grid2"><div><label>Langue par défaut</label><select id="sDef">${['fr', 'en', 'ar'].map(l => `<option value="${l}" ${s.defaultLang === l ? 'selected' : ''}>${l.toUpperCase()}</option>`).join('')}</select></div>
      <div><label>Nombre de tables</label><input type="number" id="sTables" min="1" max="200" value="${s.tables}"></div></div>
    <div class="grid2"><div><label>Lien Instagram</label><input id="sInsta" placeholder="https://instagram.com/..." value="${esc(s.instagram)}"></div>
      <div><label>Lien pour laisser un avis Google</label><input id="sGoogle" placeholder="https://g.page/r/.../review" value="${esc(s.googleReviewUrl)}"></div></div>
    <div class="grid2"><div><label>Commande « en retard » après (minutes)</label><input type="number" id="sLate" min="3" max="120" value="${s.lateMinutes}"></div></div>
  </div>
  <div class="panel"><h3>Bandeau du jour</h3>
    <label class="row" style="color:var(--ink)"><input type="checkbox" id="bOn" style="width:auto" ${s.banner.enabled ? 'checked' : ''}> Afficher un bandeau en haut du menu (plat du jour, promo, événement…)</label>
    <div class="grid3">${tri('bTxt', s.banner)}</div>
  </div>
  <div class="panel"><h3>Happy hour</h3>
    <label class="row" style="color:var(--ink)"><input type="checkbox" id="hOn" style="width:auto" ${hh.enabled ? 'checked' : ''}> Activer la réduction automatique</label>
    <div class="grid3"><div><label>De</label><input type="time" id="hStart" value="${esc(hh.start)}"></div><div><label>À</label><input type="time" id="hEnd" value="${esc(hh.end)}"></div><div><label>Réduction (%)</label><input type="number" id="hPct" min="1" max="90" value="${hh.percent}"></div></div>
    <label>Jours</label><div class="days">${DAYS.map((d, i) => `<label><input type="checkbox" class="hDay" value="${i}" ${hh.days.includes(i) ? 'checked' : ''}> ${d}</label>`).join('')}</div>
    <label>Catégories concernées (aucune cochée = tout le menu)</label><div class="days" id="hCats">…</div>
  </div>
  <div class="savebar"><span class="grow"></span><button class="btn" id="saveSettings">Enregistrer les réglages</button></div>
  <div class="panel" style="margin-top:28px"><h3>Comptes du personnel</h3>
    <p class="muted" style="margin-top:0">Les <b>serveurs</b> voient les commandes, les tables et la disponibilité du menu. Ils ne voient pas le chiffre d'affaires et ne peuvent pas changer les prix ni les réglages.</p>
    <table class="t">${users.map(u => `<tr><td><b>${esc(u.username)}</b></td><td>${u.role === 'owner' ? 'Gérant' : 'Serveur'}</td>
      <td style="text-align:end"><button class="btn ghost small" data-upw="${u.id}">Nouveau mot de passe</button> <button class="btn ghost small" data-udel="${u.id}">Supprimer</button></td></tr>`).join('')}</table>
    <div class="grid3" style="margin-top:10px"><div><label>Nom d'utilisateur</label><input id="nuName" placeholder="ex. sara"></div><div><label>Mot de passe (6+ caractères)</label><input id="nuPw" type="text"></div>
      <div><label>Rôle</label><select id="nuRole"><option value="staff">Serveur</option><option value="owner">Gérant</option></select></div></div>
    <button class="btn small" id="addUser" style="margin-top:10px">Ajouter le compte</button>
  </div>`;
  const m = await api('/menu');
  $('#hCats').innerHTML = m.categories.map(c => `<label><input type="checkbox" class="hCat" value="${esc(c.id)}" ${hh.categories.includes(c.id) ? 'checked' : ''}> ${esc(fr(c.name))}</label>`).join('');
  let logo = s.logo;
  $('#logoUp').onclick = async () => { try { logo = await pickImage('logo'); $('#logoPrev').outerHTML = `<img src="${esc(logo)}" id="logoPrev" style="object-fit:contain" alt="">`; } catch (err) { toast(err.message, true); } };
  $('#saveSettings').onclick = async () => {
    const body = {
      name: $('#sName').value, slogan: $('#sSlogan').value, tagline: readTri('sTag'), logo,
      colors: { brand: $('#cBrand').value, accent: $('#cAccent').value, bg: $('#cBg').value },
      languages: [...document.querySelectorAll('.sLang:checked')].map(x => x.value), defaultLang: $('#sDef').value,
      tables: $('#sTables').value, instagram: $('#sInsta').value.trim(), googleReviewUrl: $('#sGoogle').value.trim(), lateMinutes: $('#sLate').value,
      banner: { enabled: $('#bOn').checked, ...readTri('bTxt') },
      happyHour: { enabled: $('#hOn').checked, start: $('#hStart').value, end: $('#hEnd').value, percent: $('#hPct').value,
        days: [...document.querySelectorAll('.hDay:checked')].map(x => Number(x.value)), categories: [...document.querySelectorAll('.hCat:checked')].map(x => x.value) },
    };
    try { await api('/settings', { method: 'PUT', body }); await loadMe(); toast('Réglages enregistrés ✓'); showSettings(); } catch (err) { toast(err.message, true); }
  };
  $('#addUser').onclick = async () => {
    try { await api('/users', { method: 'POST', body: { username: $('#nuName').value, password: $('#nuPw').value, role: $('#nuRole').value } }); toast('Compte créé ✓'); showSettings(); } catch (err) { toast(err.message, true); }
  };
}
document.addEventListener('click', async e => {
  const d = e.target.closest('[data-udel]'), p = e.target.closest('[data-upw]');
  try {
    if (d && confirm('Supprimer ce compte ?')) { await api('/users/' + d.dataset.udel, { method: 'DELETE' }); showSettings(); }
    if (p) { const pw = prompt('Nouveau mot de passe (6 caractères minimum) :'); if (pw) { await api('/users/' + p.dataset.upw, { method: 'PATCH', body: { password: pw } }); toast('Mot de passe changé ✓'); } }
  } catch (err) { toast(err.message, true); }
});

// ================= live connection =================
async function loadOrders() { const d = await api('/orders'); orders = new Map(d.orders.map(o => [o.id, o])); calls = d.calls; refreshView(); }
function connect() {
  const es = new EventSource(API + '/stream');
  lostSince = Date.now();
  es.onopen = () => { lostSince = null; $('#live').classList.add('on'); $('#live span').textContent = 'En direct'; loadOrders().catch(() => {}); };
  es.onerror = () => { if (!lostSince) lostSince = Date.now(); $('#live').classList.remove('on'); $('#live span').textContent = 'Reconnexion…'; };
  es.addEventListener('order', e => {
    const o = JSON.parse(e.data);
    if (!orders.has(o.id)) {
      fresh.add(o.id); beep(); setTimeout(() => fresh.delete(o.id), 8000);
      if (localStorage.getItem('pf_autoprint') === '1') printTicket(o);
    } else if (o.status === 'ready' && orders.get(o.id).status !== 'ready' && view === 'all') beep(660, 1);
    orders.set(o.id, o); refreshView();
  });
  es.addEventListener('call', e => { calls.push(JSON.parse(e.data)); beep(990, 3); refreshView(); });
  es.addEventListener('callDone', e => { const { id } = JSON.parse(e.data); calls = calls.filter(c => c.id !== id); refreshView(); });
  es.addEventListener('feedback', () => { if (tab === 'feedback') showFeedback(); });
}
window.addEventListener('offline', () => { if (!lostSince) lostSince = Date.now(); });

async function loadMe() {
  me = await api('/me');
  currency = me.shop.currency || 'DA';
  brand(me.shop.colors);
  $('#topName').textContent = me.shop.name + (me.role === 'staff' ? ' · ' + me.username : '');
  if (me.shop.logo) { $('#topLogo').src = me.shop.logo; $('#topLogo').classList.remove('hidden'); }
}
async function start() {
  if (!SHOP) return;
  try { await loadMe(); } catch { return; }
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  if (!tabsFor().some(t => t[0] === tab)) tab = 'orders';
  renderTabs(); show();
  connect();
}
start();
