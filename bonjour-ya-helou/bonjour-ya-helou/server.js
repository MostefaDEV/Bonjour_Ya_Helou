// QR table ordering platform (multi-café)
// Zero dependencies: runs with plain Node.js 18+  ->  node server.js
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const qrSvg = require('./lib/qrcode/svg');
const store = require('./lib/store');
const { shops } = store;

const PORT = process.env.PORT || 3000;
const SECRET = process.env.SECRET || 'dev-secret-change-me';
const SUPER_PASSWORD = process.env.SUPER_ADMIN_PASSWORD || '';
const PUBLIC_DIR = path.join(__dirname, 'public');
const TZ = 'Africa/Algiers';
if (SECRET === 'dev-secret-change-me') console.warn('WARNING: set the SECRET environment variable before going live.');

store.loadAll();
store.migrate();

// ================= table codes =================
function tableCode(shop, n) {
  const input = shop.legacyCodes ? 'table:' + n : shop.id + ':table:' + n;
  return crypto.createHmac('sha256', SECRET).update(input).digest('base64url').slice(0, 10);
}
let codeIndex = new Map();
function rebuildCodes() {
  codeIndex = new Map();
  for (const [id, e] of shops) for (let n = 1; n <= e.shop.tables; n++) codeIndex.set(tableCode(e.shop, n), { shopId: id, table: n });
}
rebuildCodes();

// ================= sessions =================
function sign(v) { return crypto.createHmac('sha256', SECRET).update(v).digest('base64url'); }
function makeToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, e: Date.now() + 30 * 864e5 })).toString('base64url');
  return body + '.' + sign(body);
}
function readToken(req, name) {
  const m = new RegExp('(?:^|;\\s*)' + name + '=([^;]+)').exec(req.headers.cookie || '');
  if (!m) return null;
  const [body, sig] = m[1].split('.');
  if (!body || !sig) return null;
  const good = sign(body);
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.e > Date.now() ? p : null; } catch { return null; }
}
function cookie(req, name, value, maxAge) {
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  return `${name}=${value}; HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}
function isSuper(req) {
  const t = readToken(req, 'pf_super');
  return !!(t && SUPER_PASSWORD && t.v === sign('super:' + SUPER_PASSWORD).slice(0, 10));
}
// returns { role, user } for a shop, or null
function shopAuth(req, e) {
  if (isSuper(req)) return { role: 'owner', user: { username: 'super-admin' } };
  const t = readToken(req, 'pf_sess');
  if (!t || t.s !== e.shop.id) return null;
  const user = e.shop.users.find(u => u.id === t.u);
  if (!user || user.hash.slice(0, 10) !== t.v) return null; // password changed or user removed
  return { role: user.role, user };
}

// ================= live updates (SSE) =================
const streams = new Map(); // shopId -> Set(res)
function broadcast(shopId, type, payload) {
  const set = streams.get(shopId);
  if (!set) return;
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) res.write(msg);
}
setInterval(() => { for (const set of streams.values()) for (const res of set) res.write(': ping\n\n'); }, 20000);

// ================= helpers =================
function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req, limit = 1e6) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { const s = Buffer.concat(chunks).toString(); resolve(s ? JSON.parse(s) : {}); } catch { reject(new Error('bad json')); } });
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon' };
function serveFrom(res, base, file, cache = 'public, max-age=300') {
  const p = path.resolve(base, file);
  if (!p.startsWith(path.resolve(base) + path.sep) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return send(res, 404, 'Not found');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff' });
  fs.createReadStream(p).pipe(res);
}
const recent = new Map();
function rateOk(key, max, windowMs) {
  const now = Date.now();
  const arr = (recent.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) return false;
  arr.push(now); recent.set(key, arr); return true;
}
setInterval(() => recent.clear(), 3600e3);

const str = (v, max = 200) => String(v == null ? '' : v).slice(0, max);
const tr3 = (o, max = 200) => ({ fr: str(o && o.fr, max), en: str(o && o.en, max), ar: str(o && o.ar, max) });
const isHex = c => /^#[0-9a-f]{6}$/i.test(c);
const isUrl = u => u === '' || /^https?:\/\/[^\s<>"]+$/i.test(u);

// time in Algeria
function algiersParts(ts = Date.now()) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
  const p = Object.fromEntries(f.formatToParts(new Date(ts)).map(x => [x.type, x.value]));
  const days = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { day: days[p.weekday], hour: Number(p.hour), minutes: Number(p.hour) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}
const toMin = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + (m || 0); };

function happyHourActive(shop, ts = Date.now()) {
  const h = shop.happyHour;
  if (!h || !h.enabled || !(h.percent > 0)) return false;
  const t = algiersParts(ts);
  if (!h.days.includes(t.day)) return false;
  const s = toMin(h.start), e = toMin(h.end);
  return s <= e ? (t.minutes >= s && t.minutes < e) : (t.minutes >= s || t.minutes < e);
}
function priceOf(e, cat, item, ts) {
  const h = e.shop.happyHour;
  if (happyHourActive(e.shop, ts) && (!h.categories.length || h.categories.includes(cat.id))) {
    return Math.round(item.price * (100 - h.percent) / 100 / 10) * 10;
  }
  return item.price;
}
function findItem(e, id) {
  for (const c of e.menu.categories) for (const it of c.items) if (it.id === id) return { cat: c, item: it };
  return null;
}

// ---------- order status ----------
const ACTIVE = ['new', 'preparing'];
function recompute(o) {
  if (o.status === 'served' || o.status === 'cancelled') return;
  const vals = Object.values(o.stations);
  const before = o.status;
  if (vals.every(v => v === 'ready')) o.status = 'ready';
  else if (vals.some(v => v !== 'new')) o.status = 'preparing';
  else o.status = 'new';
  if (o.status === 'ready' && before !== 'ready' && !o.readyAt) o.readyAt = Date.now();
}
function avgPrepMinutes(e) {
  const done = e.orders.filter(o => o.readyAt).slice(-30).map(o => (o.readyAt - o.createdAt) / 60000).sort((a, b) => a - b);
  if (!done.length) return 8;
  return Math.min(40, Math.max(3, done[Math.floor(done.length / 2)]));
}
function etaFor(e, o) {
  if (!ACTIVE.includes(o.status)) return null;
  const ahead = e.orders.filter(x => ACTIVE.includes(x.status) && x.createdAt < o.createdAt).length;
  const total = avgPrepMinutes(e) + ahead * 1.5;
  const elapsed = (Date.now() - o.createdAt) / 60000;
  return Math.max(1, Math.round(total - elapsed));
}
function publicOrder(e, o) {
  return { id: o.id, number: o.number, table: o.table, status: o.status, stations: o.stations, items: o.items, total: o.total,
    note: o.note, serveTogether: o.serveTogether, createdAt: o.createdAt, readyAt: o.readyAt || null, servedAt: o.servedAt || null,
    eta: etaFor(e, o), rated: e.feedback.some(f => f.orderId === o.id) };
}
function nextNumber(e) {
  const today = algiersParts().date;
  const t = e.orders.filter(o => algiersParts(o.createdAt).date === today);
  return t.length ? Math.max(...t.map(o => o.number)) + 1 : 1;
}

// ---------- public shop data ----------
function publicShop(e) {
  const s = e.shop;
  return { id: s.id, name: s.name, tagline: s.tagline, slogan: s.slogan, logo: s.logo, colors: s.colors, currency: s.currency,
    instagram: s.instagram, googleReviewUrl: s.googleReviewUrl, languages: s.languages, defaultLang: s.defaultLang,
    banner: s.banner, happyHour: { active: happyHourActive(s), percent: s.happyHour.percent, start: s.happyHour.start, end: s.happyHour.end } };
}
function publicMenu(e) {
  const now = Date.now();
  return {
    shop: publicShop(e),
    categories: e.menu.categories.map(c => ({
      id: c.id, name: c.name, station: c.station,
      items: c.items.map(i => { const p = priceOf(e, c, i, now); return { ...i, price: p, originalPrice: p !== i.price ? i.price : null }; }),
    })),
  };
}

// ---------- validation for the menu editor ----------
const TAGS = ['new', 'best', 'veg', 'spicy', 'nuts', 'gluten', 'lactose'];
function cleanMenu(shopId, input) {
  const ids = new Set();
  const slug = (v, fallback) => {
    let s = String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || fallback;
    while (ids.has(s)) s += '-2';
    ids.add(s); return s;
  };
  if (!Array.isArray(input.categories) || input.categories.length > 50) throw new Error('bad menu');
  return {
    categories: input.categories.map((c, ci) => ({
      id: slug(c.id || (c.name && (c.name.fr || c.name.en)), 'cat-' + ci),
      station: c.station === 'kitchen' ? 'kitchen' : 'bar',
      name: tr3(c.name, 60),
      items: (Array.isArray(c.items) ? c.items : []).slice(0, 200).map((i, ii) => {
        const price = Math.round(Number(i.price));
        if (!Number.isFinite(price) || price < 0 || price > 1e7) throw new Error('bad price: ' + str(i.name && i.name.fr, 40));
        const photo = str(i.photo, 200);
        return {
          id: slug(i.id || (i.name && (i.name.fr || i.name.en)), `item-${ci}-${ii}`),
          name: tr3(i.name, 80), desc: tr3(i.desc, 300), price,
          available: i.available !== false,
          photo: photo.startsWith(`/u/${shopId}/`) ? photo : '',
          tags: (Array.isArray(i.tags) ? i.tags : []).filter(t => TAGS.includes(t)),
        };
      }),
    })),
  };
}
function cleanSettings(s, input) {
  const out = {};
  if (input.name !== undefined) { out.name = str(input.name, 60).trim(); if (!out.name) throw new Error('name required'); }
  if (input.tagline) out.tagline = tr3(input.tagline, 120);
  if (input.slogan !== undefined) out.slogan = str(input.slogan, 80);
  if (input.logo !== undefined) { const l = str(input.logo, 200); out.logo = l.startsWith(`/u/${s.id}/`) || l === '' ? l : s.logo; }
  if (input.colors) {
    out.colors = { ...s.colors };
    for (const k of ['brand', 'accent', 'bg']) if (isHex(input.colors[k])) out.colors[k] = input.colors[k];
  }
  if (input.instagram !== undefined) { if (!isUrl(str(input.instagram, 200))) throw new Error('Instagram: full link starting with https://'); out.instagram = str(input.instagram, 200); }
  if (input.googleReviewUrl !== undefined) { if (!isUrl(str(input.googleReviewUrl, 300))) throw new Error('Google: full link starting with https://'); out.googleReviewUrl = str(input.googleReviewUrl, 300); }
  if (input.languages) {
    const l = input.languages.filter(x => ['fr', 'en', 'ar'].includes(x));
    if (!l.length) throw new Error('choose at least one language');
    out.languages = l;
    out.defaultLang = l.includes(input.defaultLang) ? input.defaultLang : l[0];
  }
  if (input.tables !== undefined) { const n = parseInt(input.tables, 10); if (!(n >= 1 && n <= 200)) throw new Error('tables: 1 to 200'); out.tables = n; }
  if (input.lateMinutes !== undefined) { const n = parseInt(input.lateMinutes, 10); if (n >= 3 && n <= 120) out.lateMinutes = n; }
  if (input.banner) out.banner = { enabled: !!input.banner.enabled, ...tr3(input.banner, 160) };
  if (input.happyHour) {
    const h = input.happyHour, okTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    if (!okTime(h.start) || !okTime(h.end)) throw new Error('happy hour: time as HH:MM');
    const pct = parseInt(h.percent, 10);
    if (!(pct >= 1 && pct <= 90)) throw new Error('happy hour: discount 1 to 90 %');
    out.happyHour = { enabled: !!h.enabled, start: h.start, end: h.end, percent: pct,
      days: (h.days || []).map(Number).filter(d => d >= 0 && d <= 6),
      categories: (h.categories || []).map(String).filter(id => true) };
  }
  return out;
}

// ---------- reports ----------
function reports(e, days) {
  const today = algiersParts().date;
  const keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(algiersParts(Date.now() - i * 864e5).date);
  const keySet = new Set(keys);
  const list = e.orders.filter(o => o.status !== 'cancelled' && keySet.has(algiersParts(o.createdAt).date));
  const byDay = Object.fromEntries(keys.map(k => [k, { date: k, orders: 0, revenue: 0 }]));
  const byHour = Array(24).fill(0);
  const sales = {};
  for (const o of list) {
    const p = algiersParts(o.createdAt);
    byDay[p.date].orders++; byDay[p.date].revenue += o.total; byHour[p.hour]++;
    for (const l of o.items) { sales[l.id] = sales[l.id] || { qty: 0, revenue: 0 }; sales[l.id].qty += l.qty; sales[l.id].revenue += l.price * l.qty; }
  }
  const items = e.menu.categories.flatMap(c => c.items).map(i => ({ id: i.id, name: i.name, qty: (sales[i.id] || {}).qty || 0, revenue: (sales[i.id] || {}).revenue || 0 }));
  items.sort((a, b) => b.qty - a.qty);
  const prep = list.filter(o => o.readyAt).map(o => (o.readyAt - o.createdAt) / 60000);
  const fb = e.feedback.filter(f => keySet.has(algiersParts(f.createdAt).date));
  const revenue = list.reduce((s, o) => s + o.total, 0);
  return {
    days, today, orders: list.length, revenue, avgTicket: list.length ? Math.round(revenue / list.length) : 0,
    avgPrep: prep.length ? Math.round(prep.reduce((a, b) => a + b, 0) / prep.length * 10) / 10 : null,
    byDay: keys.map(k => byDay[k]), byHour,
    best: items.filter(i => i.qty > 0).slice(0, 5), worst: items.slice().reverse().slice(0, 5),
    rating: fb.length ? Math.round(fb.reduce((s, f) => s + f.rating, 0) / fb.length * 10) / 10 : null, ratings: fb.length,
  };
}

// ================= routes =================
async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);
  const M = req.method;
  let m;

  // ---------- pages ----------
  if (M === 'GET' && p === '/') return serveFrom(res, PUBLIC_DIR, 'index.html');
  if (M === 'GET' && /^\/t\/[\w-]+$/.test(p)) return serveFrom(res, PUBLIC_DIR, 'guest.html', 'no-cache');
  if (M === 'GET' && (p === '/admin' || p === '/admin/')) {
    // old link: send to the only café (or Bonjour, the first one) so existing bookmarks keep working
    const target = shops.size === 1 ? [...shops.keys()][0] : (shops.has('bonjour') ? 'bonjour' : null);
    if (target) { res.writeHead(302, { Location: '/admin/' + target }); return res.end(); }
    return serveFrom(res, PUBLIC_DIR, 'admin.html', 'no-cache');
  }
  if (M === 'GET' && /^\/admin\/[a-z0-9-]+\/?$/.test(p)) return serveFrom(res, PUBLIC_DIR, 'admin.html', 'no-cache');
  if (M === 'GET' && p === '/super') return serveFrom(res, PUBLIC_DIR, 'super.html', 'no-cache');
  if (M === 'GET' && p === '/health') return send(res, 200, { ok: true });
  if (M === 'GET' && (m = /^\/u\/([a-z0-9-]+)\/([\w.-]+)$/.exec(p))) {
    if (!shops.has(m[1])) return send(res, 404, 'Not found');
    return serveFrom(res, store.uploadsDir(m[1]), m[2], 'public, max-age=86400');
  }

  // ---------- guest API: /api/g/<tableCode>/... ----------
  if ((m = /^\/api\/g\/([\w-]+)(\/.*)?$/.exec(p))) {
    const ref = codeIndex.get(m[1]);
    if (!ref) return send(res, 404, { error: 'unknown table' });
    const e = shops.get(ref.shopId), table = ref.table, sub = m[2] || '';

    if (M === 'GET' && sub === '') return send(res, 200, { table, ...publicMenu(e) });

    if (M === 'POST' && sub === '/orders') {
      const body = await readBody(req);
      if (!rateOk(`o:${e.shop.id}:${table}`, 10, 10 * 60e3)) return send(res, 429, { error: 'too many orders' });
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) return send(res, 400, { error: 'empty order' });
      const items = [], unavailable = [], now = Date.now();
      for (const line of body.items) {
        const f = findItem(e, String(line.id));
        if (!f) return send(res, 400, { error: 'unknown item' });
        if (!f.item.available) { unavailable.push(f.item.id); continue; }
        const qty = Math.max(1, Math.min(20, parseInt(line.qty, 10) || 1));
        const ex = items.find(x => x.id === f.item.id);
        if (ex) ex.qty = Math.min(20, ex.qty + qty);
        else items.push({ id: f.item.id, name: f.item.name, price: priceOf(e, f.cat, f.item, now), qty, station: f.cat.station || 'bar' });
      }
      if (unavailable.length) return send(res, 409, { error: 'unavailable', items: unavailable });
      const stations = {};
      for (const l of items) stations[l.station] = 'new';
      const o = { id: crypto.randomUUID(), number: nextNumber(e), table, items, stations,
        total: items.reduce((s, l) => s + l.price * l.qty, 0), note: str(body.note, 300),
        serveTogether: !!body.serveTogether, status: 'new', createdAt: now, lang: str(body.lang, 2) };
      e.orders.push(o); store.save(e.shop.id, 'orders');
      broadcast(e.shop.id, 'order', publicOrder(e, o));
      return send(res, 201, publicOrder(e, o));
    }

    if (M === 'GET' && (m = /^\/orders\/([\w-]+)$/.exec(sub))) {
      const o = e.orders.find(o => o.id === m[1] && o.table === table);
      return o ? send(res, 200, publicOrder(e, o)) : send(res, 404, { error: 'not found' });
    }

    if (M === 'POST' && sub === '/call') {
      const body = await readBody(req);
      if (!rateOk(`c:${e.shop.id}:${table}`, 3, 2 * 60e3)) return send(res, 429, { error: 'already called' });
      const call = { id: crypto.randomUUID(), table, kind: body.kind === 'bill' ? 'bill' : 'waiter', createdAt: Date.now() };
      e.calls.push(call); broadcast(e.shop.id, 'call', call);
      return send(res, 201, { ok: true });
    }

    if (M === 'POST' && sub === '/feedback') {
      const body = await readBody(req);
      const o = e.orders.find(o => o.id === String(body.orderId) && o.table === table);
      const rating = parseInt(body.rating, 10);
      if (!o || !(rating >= 1 && rating <= 5)) return send(res, 400, { error: 'bad feedback' });
      if (e.feedback.some(f => f.orderId === o.id)) return send(res, 409, { error: 'already rated' });
      const f = { id: crypto.randomUUID(), orderId: o.id, number: o.number, table, rating, comment: str(body.comment, 500), createdAt: Date.now() };
      e.feedback.push(f); store.save(e.shop.id, 'feedback');
      broadcast(e.shop.id, 'feedback', f);
      return send(res, 201, { ok: true });
    }
    return send(res, 404, { error: 'not found' });
  }

  // ---------- super admin (you, the developer) ----------
  if (p.startsWith('/api/super/')) {
    if (M === 'POST' && p === '/api/super/login') {
      const body = await readBody(req);
      if (!SUPER_PASSWORD) return send(res, 403, { error: 'Set SUPER_ADMIN_PASSWORD on the server first.' });
      if (!rateOk('superlogin', 5, 60e3)) return send(res, 429, { error: 'wait a minute' });
      const a = Buffer.from(String(body.password || '')), b = Buffer.from(SUPER_PASSWORD);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(res, 401, { error: 'wrong password' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'pf_super', makeToken({ v: sign('super:' + SUPER_PASSWORD).slice(0, 10) }), 30 * 86400) });
    }
    if (M === 'POST' && p === '/api/super/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'pf_super', '', 0) });
    if (!isSuper(req)) return send(res, 401, { error: 'login required' });
    if (M === 'GET' && p === '/api/super/shops') {
      const today = algiersParts().date;
      return send(res, 200, { shops: [...shops.values()].map(e => ({ id: e.shop.id, name: e.shop.name, logo: e.shop.logo, tables: e.shop.tables,
        items: e.menu.categories.reduce((s, c) => s + c.items.length, 0),
        ordersToday: e.orders.filter(o => algiersParts(o.createdAt).date === today).length,
        users: e.shop.users.map(u => ({ username: u.username, role: u.role })) })) });
    }
    if (M === 'POST' && p === '/api/super/shops') {
      const body = await readBody(req);
      if (String(body.ownerPassword || '').length < 6) return send(res, 400, { error: 'owner password: at least 6 characters' });
      let menu = null;
      if (body.sampleMenu) { const s = store.readJSON(path.join(__dirname, 'seed', 'menu.json'), null); menu = s ? { categories: s.categories } : null; }
      try {
        const e = store.createShop({ id: str(body.id, 30), name: str(body.name, 60) || body.id, ownerUsername: str(body.ownerUsername, 30) || 'owner', ownerPassword: body.ownerPassword, menu });
        rebuildCodes();
        return send(res, 201, { id: e.shop.id });
      } catch (err) { return send(res, 400, { error: err.message }); }
    }
    return send(res, 404, { error: 'not found' });
  }

  // ---------- café dashboard API: /api/s/<shop>/... ----------
  if ((m = /^\/api\/s\/([a-z0-9-]+)(\/.*)$/.exec(p))) {
    const e = shops.get(m[1]);
    if (!e) return send(res, 404, { error: 'unknown café' });
    const sub = m[2], id = e.shop.id;

    if (M === 'GET' && sub === '/info') return send(res, 200, { name: e.shop.name, logo: e.shop.logo, colors: e.shop.colors });
    if (M === 'POST' && sub === '/login') {
      const body = await readBody(req);
      if (!rateOk('login:' + id, 10, 60e3)) return send(res, 429, { error: 'wait a minute' });
      const user = e.shop.users.find(u => u.username.toLowerCase() === String(body.username || '').trim().toLowerCase());
      if (!store.checkPassword(user, body.password)) return send(res, 401, { error: 'wrong username or password' });
      return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'pf_sess', makeToken({ s: id, u: user.id, v: user.hash.slice(0, 10) }), 30 * 86400) });
    }
    if (M === 'POST' && sub === '/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': cookie(req, 'pf_sess', '', 0) });

    const auth = shopAuth(req, e);
    if (!auth) return send(res, 401, { error: 'login required' });
    const owner = auth.role === 'owner';
    const ownerOnly = () => send(res, 403, { error: "owner only" });

    if (M === 'GET' && sub === '/me') {
      return send(res, 200, { role: auth.role, username: auth.user.username, shop: { ...publicShop(e), tables: e.shop.tables, lateMinutes: e.shop.lateMinutes } });
    }

    if (M === 'GET' && sub === '/stream') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n');
      if (!streams.has(id)) streams.set(id, new Set());
      streams.get(id).add(res);
      req.on('close', () => streams.get(id).delete(res));
      return;
    }

    if (M === 'GET' && sub === '/orders') {
      const since = Date.now() - 24 * 3600e3;
      return send(res, 200, { orders: e.orders.filter(o => o.createdAt > since || ACTIVE.includes(o.status) || o.status === 'ready').map(o => publicOrder(e, o)), calls: e.calls });
    }
    if (M === 'PATCH' && (m = /^\/orders\/([\w-]+)$/.exec(sub))) {
      const body = await readBody(req);
      const o = e.orders.find(o => o.id === m[1]);
      if (!o) return send(res, 404, { error: 'not found' });
      if (body.station) {
        if (!(body.station in o.stations) || !['new', 'preparing', 'ready'].includes(body.status)) return send(res, 400, { error: 'bad station status' });
        o.stations[body.station] = body.status;
        if (o.status !== 'cancelled' && o.status !== 'served') recompute(o);
      } else if (['preparing', 'ready'].includes(body.status)) {
        for (const k in o.stations) o.stations[k] = body.status;
        recompute(o);
      } else if (body.status === 'served') {
        for (const k in o.stations) o.stations[k] = 'ready';
        if (!o.readyAt) o.readyAt = Date.now();
        o.status = 'served'; o.servedAt = Date.now();
      } else if (body.status === 'cancelled') {
        o.status = 'cancelled';
      } else return send(res, 400, { error: 'bad status' });
      o.updatedAt = Date.now();
      store.save(id, 'orders');
      broadcast(id, 'order', publicOrder(e, o));
      return send(res, 200, publicOrder(e, o));
    }
    if (M === 'DELETE' && (m = /^\/calls\/([\w-]+)$/.exec(sub))) {
      e.calls = e.calls.filter(c => c.id !== m[1]);
      broadcast(id, 'callDone', { id: m[1] });
      return send(res, 200, { ok: true });
    }

    // menu
    if (M === 'GET' && sub === '/menu') return send(res, 200, { categories: e.menu.categories, happyHourActive: happyHourActive(e.shop) });
    if (M === 'PATCH' && (m = /^\/items\/([\w-]+)$/.exec(sub))) { // availability: staff can do it
      const body = await readBody(req);
      const f = findItem(e, m[1]);
      if (!f) return send(res, 404, { error: 'not found' });
      if (typeof body.available === 'boolean') f.item.available = body.available;
      if (body.price !== undefined) {
        if (!owner) return ownerOnly();
        const price = Math.round(Number(body.price));
        if (!Number.isFinite(price) || price < 0) return send(res, 400, { error: 'bad price' });
        f.item.price = price;
      }
      store.save(id, 'menu');
      broadcast(id, 'menu', { id: f.item.id, available: f.item.available });
      return send(res, 200, f.item);
    }
    if (M === 'PUT' && sub === '/menu') {
      if (!owner) return ownerOnly();
      try { e.menu = cleanMenu(id, await readBody(req, 2e6)); } catch (err) { return send(res, 400, { error: err.message }); }
      store.save(id, 'menu');
      broadcast(id, 'menuReload', {});
      return send(res, 200, e.menu);
    }
    if (M === 'POST' && sub === '/upload') {
      if (!owner) return ownerOnly();
      const body = await readBody(req, 4e6);
      const dm = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.dataUrl || ''));
      if (!dm) return send(res, 400, { error: 'JPEG, PNG or WebP only' });
      const buf = Buffer.from(dm[2], 'base64');
      if (buf.length > 3e6) return send(res, 400, { error: 'image too large (max 3 MB)' });
      const name = (body.kind === 'logo' ? 'logo-' : 'img-') + crypto.randomBytes(6).toString('hex') + '.' + (dm[1] === 'jpeg' ? 'jpg' : dm[1]);
      fs.mkdirSync(store.uploadsDir(id), { recursive: true });
      fs.writeFileSync(path.join(store.uploadsDir(id), name), buf);
      return send(res, 201, { url: `/u/${id}/${name}` });
    }

    // tables & QR
    if (M === 'GET' && sub === '/tables') {
      const list = [];
      for (let n = 1; n <= e.shop.tables; n++) list.push({ table: n, code: tableCode(e.shop, n) });
      return send(res, 200, { tables: list });
    }
    if (M === 'GET' && (m = /^\/qr\/(\d+)\.svg$/.exec(sub))) {
      const n = parseInt(m[1], 10);
      if (!(n >= 1 && n <= e.shop.tables)) return send(res, 404, 'Not found');
      const proto = req.headers['x-forwarded-proto'] || 'http';
      const base = (process.env.PUBLIC_URL || `${proto}://${req.headers.host}`).replace(/\/$/, '');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      return res.end(qrSvg(`${base}/t/${tableCode(e.shop, n)}`, 200));
    }

    // feedback
    if (M === 'GET' && sub === '/feedback') {
      if (!owner) return ownerOnly();
      return send(res, 200, { feedback: e.feedback.slice(-200).reverse() });
    }

    // reports
    if (M === 'GET' && sub === '/reports') {
      if (!owner) return ownerOnly();
      const days = [1, 7, 30].includes(Number(url.searchParams.get('days'))) ? Number(url.searchParams.get('days')) : 1;
      return send(res, 200, reports(e, days));
    }

    // settings
    if (M === 'GET' && sub === '/settings') {
      if (!owner) return ownerOnly();
      const { users, ...s } = e.shop;
      return send(res, 200, s);
    }
    if (M === 'PUT' && sub === '/settings') {
      if (!owner) return ownerOnly();
      try { Object.assign(e.shop, cleanSettings(e.shop, await readBody(req))); } catch (err) { return send(res, 400, { error: err.message }); }
      store.save(id, 'shop'); rebuildCodes();
      broadcast(id, 'menuReload', {});
      const { users, ...s } = e.shop;
      return send(res, 200, s);
    }

    // staff accounts
    if (sub === '/users' || sub.startsWith('/users/')) {
      if (!owner) return ownerOnly();
      const list = () => e.shop.users.map(u => ({ id: u.id, username: u.username, role: u.role }));
      if (M === 'GET' && sub === '/users') return send(res, 200, { users: list() });
      if (M === 'POST' && sub === '/users') {
        const body = await readBody(req);
        const username = str(body.username, 30).trim();
        if (!/^[\w.-]{2,30}$/.test(username)) return send(res, 400, { error: 'username: letters, numbers, . _ -' });
        if (e.shop.users.some(u => u.username.toLowerCase() === username.toLowerCase())) return send(res, 400, { error: 'username already used' });
        if (String(body.password || '').length < 6) return send(res, 400, { error: 'password: at least 6 characters' });
        e.shop.users.push({ id: crypto.randomUUID(), username, role: body.role === 'owner' ? 'owner' : 'staff', ...store.hashPassword(body.password) });
        store.save(id, 'shop');
        return send(res, 201, { users: list() });
      }
      if ((m = /^\/users\/([\w-]+)$/.exec(sub))) {
        const u = e.shop.users.find(u => u.id === m[1]);
        if (!u) return send(res, 404, { error: 'not found' });
        if (M === 'DELETE') {
          if (u.role === 'owner' && e.shop.users.filter(x => x.role === 'owner').length === 1) return send(res, 400, { error: 'cannot remove the last owner' });
          e.shop.users = e.shop.users.filter(x => x !== u);
          store.save(id, 'shop');
          return send(res, 200, { users: list() });
        }
        if (M === 'PATCH') {
          const body = await readBody(req);
          if (String(body.password || '').length < 6) return send(res, 400, { error: 'password: at least 6 characters' });
          Object.assign(u, store.hashPassword(body.password));
          store.save(id, 'shop');
          return send(res, 200, { users: list() });
        }
      }
    }
    return send(res, 404, { error: 'not found' });
  }

  // ---------- static files ----------
  if (M === 'GET') return serveFrom(res, PUBLIC_DIR, p.slice(1));
  send(res, 404, 'Not found');
}

http.createServer((req, res) => {
  handle(req, res).catch(err => {
    if (!res.headersSent) send(res, 400, { error: err.message || 'error' });
    else res.end();
  });
}).listen(PORT, () => console.log(`Ordering platform running on http://localhost:${PORT} (${shops.size} café${shops.size === 1 ? '' : 's'})`));
