// Bonjour ya helou - QR table ordering platform
// Zero dependencies: runs with plain Node.js 18+ (node server.js)
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const qrSvg = require('./lib/qrcode/svg');

const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-me';
const SECRET = process.env.SECRET || 'dev-secret-change-me';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');

if (ADMIN_PASSWORD === 'change-me' || SECRET === 'dev-secret-change-me') {
  console.warn('WARNING: set ADMIN_PASSWORD and SECRET environment variables before going live.');
}

// ---------- storage ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
function load(name, fallback) {
  const p = path.join(DATA_DIR, name);
  if (!fs.existsSync(p)) {
    const seed = path.join(__dirname, 'seed', name);
    if (fs.existsSync(seed)) fs.copyFileSync(seed, p);
    else return fallback;
  }
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function save(name, data) {
  const p = path.join(DATA_DIR, name);
  fs.writeFileSync(p + '.tmp', JSON.stringify(data, null, 2));
  fs.renameSync(p + '.tmp', p);
}

let menu = load('menu.json', { shop: { name: 'Bonjour ya helou', currency: 'DA' }, categories: [] });
let settings = load('settings.json', { tables: 15 });
let orders = load('orders.json', []);
let calls = []; // waiter / bill requests (in memory)

// keep only last 7 days of orders
function pruneOrders() {
  const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
  orders = orders.filter(o => o.createdAt > cutoff);
}
pruneOrders();

// ---------- table codes (each table gets its own unguessable code) ----------
function tableCode(n) {
  return crypto.createHmac('sha256', SECRET).update('table:' + n).digest('base64url').slice(0, 10);
}
function tableFromCode(code) {
  for (let n = 1; n <= settings.tables; n++) if (tableCode(n) === code) return n;
  return null;
}

// ---------- admin auth (signed cookie) ----------
function sign(v) { return crypto.createHmac('sha256', SECRET).update(v).digest('base64url'); }
function makeToken() {
  const exp = Date.now() + 30 * 24 * 3600 * 1000;
  return exp + '.' + sign('admin:' + exp);
}
function isAdmin(req) {
  const m = /(?:^|;\s*)bya_admin=([^;]+)/.exec(req.headers.cookie || '');
  if (!m) return false;
  const [exp, sig] = m[1].split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = sign('admin:' + exp);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}

// ---------- live updates for the dashboard (Server-Sent Events) ----------
const streams = new Set();
function broadcast(type, payload) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of streams) res.write(msg);
}
setInterval(() => { for (const res of streams) res.write(': ping\n\n'); }, 25000);

// ---------- helpers ----------
function send(res, status, body, headers = {}) {
  const isObj = typeof body === 'object' && !Buffer.isBuffer(body);
  res.writeHead(status, {
    'Content-Type': isObj ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', c => { data += c; if (data.length > 1e6) { reject(new Error('too large')); req.destroy(); } });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('bad json')); } });
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon' };
function serveFile(res, file) {
  const p = path.join(PUBLIC_DIR, file);
  if (!p.startsWith(PUBLIC_DIR) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) return send(res, 404, 'Not found');
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'public, max-age=300' });
  fs.createReadStream(p).pipe(res);
}
function findItem(id) {
  for (const c of menu.categories) for (const it of c.items) if (it.id === id) return it;
  return null;
}
function publicOrder(o) {
  return { id: o.id, number: o.number, table: o.table, status: o.status, items: o.items, total: o.total, note: o.note, createdAt: o.createdAt };
}
function nextNumber() {
  const today = new Date().toDateString();
  const todays = orders.filter(o => new Date(o.createdAt).toDateString() === today);
  return todays.length ? Math.max(...todays.map(o => o.number)) + 1 : 1;
}
const STATUSES = ['new', 'preparing', 'ready', 'served', 'cancelled'];

// simple rate limit per table: max 10 orders / 10 min
const recent = new Map();
function rateOk(key, max, windowMs) {
  const now = Date.now();
  const arr = (recent.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) return false;
  arr.push(now); recent.set(key, arr); return true;
}

// ---------- routes ----------
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const p = url.pathname;
  try {
    // pages
    if (req.method === 'GET' && (p === '/' )) return serveFile(res, 'index.html');
    if (req.method === 'GET' && /^\/t\/[\w-]+$/.test(p)) return serveFile(res, 'guest.html');
    if (req.method === 'GET' && (p === '/admin' || p === '/admin/')) return serveFile(res, 'admin.html');
    if (req.method === 'GET' && p === '/health') return send(res, 200, { ok: true });

    // ----- guest API -----
    if (req.method === 'GET' && p === '/api/menu') return send(res, 200, menu);

    if (req.method === 'GET' && p.startsWith('/api/table/')) {
      const n = tableFromCode(p.split('/')[3]);
      return n ? send(res, 200, { table: n }) : send(res, 404, { error: 'unknown table' });
    }

    if (req.method === 'POST' && p === '/api/orders') {
      const body = await readBody(req);
      const table = tableFromCode(String(body.code || ''));
      if (!table) return send(res, 400, { error: 'unknown table' });
      if (!rateOk('t' + table, 10, 10 * 60 * 1000)) return send(res, 429, { error: 'too many orders' });
      if (!Array.isArray(body.items) || !body.items.length || body.items.length > 50) return send(res, 400, { error: 'empty order' });
      const items = [];
      const unavailable = [];
      for (const line of body.items) {
        const it = findItem(String(line.id));
        const qty = Math.max(1, Math.min(20, parseInt(line.qty, 10) || 1));
        if (!it) return send(res, 400, { error: 'unknown item' });
        if (!it.available) { unavailable.push(it.id); continue; }
        items.push({ id: it.id, name: it.name, price: it.price, qty });
      }
      if (unavailable.length) return send(res, 409, { error: 'unavailable', items: unavailable });
      const order = {
        id: crypto.randomUUID(),
        number: nextNumber(),
        table,
        items,
        total: items.reduce((s, l) => s + l.price * l.qty, 0),
        note: String(body.note || '').slice(0, 300),
        status: 'new',
        createdAt: Date.now(),
      };
      orders.push(order); save('orders.json', orders);
      broadcast('order', publicOrder(order));
      return send(res, 201, publicOrder(order));
    }

    if (req.method === 'GET' && p.startsWith('/api/orders/')) {
      const o = orders.find(o => o.id === p.split('/')[3]);
      return o ? send(res, 200, publicOrder(o)) : send(res, 404, { error: 'not found' });
    }

    if (req.method === 'POST' && p === '/api/call') {
      const body = await readBody(req);
      const table = tableFromCode(String(body.code || ''));
      const kind = body.kind === 'bill' ? 'bill' : 'waiter';
      if (!table) return send(res, 400, { error: 'unknown table' });
      if (!rateOk('c' + table, 3, 2 * 60 * 1000)) return send(res, 429, { error: 'already called' });
      const call = { id: crypto.randomUUID(), table, kind, createdAt: Date.now() };
      calls.push(call);
      broadcast('call', call);
      return send(res, 201, { ok: true });
    }

    // ----- admin API -----
    if (req.method === 'POST' && p === '/api/admin/login') {
      const body = await readBody(req);
      if (!rateOk('login', 10, 60 * 1000)) return send(res, 429, { error: 'wait a minute' });
      const a = Buffer.from(String(body.password || '')), b = Buffer.from(ADMIN_PASSWORD);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return send(res, 401, { error: 'wrong password' });
      return send(res, 200, { ok: true }, {
        'Set-Cookie': `bya_admin=${makeToken()}; HttpOnly; Path=/; Max-Age=${30 * 24 * 3600}; SameSite=Lax` + (req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''),
      });
    }
    if (req.method === 'POST' && p === '/api/admin/logout') {
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'bya_admin=; Path=/; Max-Age=0' });
    }

    if (p.startsWith('/api/admin/')) {
      if (!isAdmin(req)) return send(res, 401, { error: 'login required' });

      if (req.method === 'GET' && p === '/api/admin/me') return send(res, 200, { ok: true });

      if (req.method === 'GET' && p === '/api/admin/stream') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.write('retry: 3000\n\n');
        streams.add(res);
        req.on('close', () => streams.delete(res));
        return;
      }

      if (req.method === 'GET' && p === '/api/admin/orders') {
        pruneOrders();
        return send(res, 200, { orders: orders.map(publicOrder), calls });
      }

      const m = /^\/api\/admin\/orders\/([\w-]+)$/.exec(p);
      if (req.method === 'PATCH' && m) {
        const body = await readBody(req);
        const o = orders.find(o => o.id === m[1]);
        if (!o) return send(res, 404, { error: 'not found' });
        if (!STATUSES.includes(body.status)) return send(res, 400, { error: 'bad status' });
        o.status = body.status; o.updatedAt = Date.now();
        save('orders.json', orders);
        broadcast('order', publicOrder(o));
        return send(res, 200, publicOrder(o));
      }

      const c = /^\/api\/admin\/calls\/([\w-]+)$/.exec(p);
      if (req.method === 'DELETE' && c) {
        calls = calls.filter(x => x.id !== c[1]);
        broadcast('callDone', { id: c[1] });
        return send(res, 200, { ok: true });
      }

      const it = /^\/api\/admin\/items\/([\w-]+)$/.exec(p);
      if (req.method === 'PATCH' && it) {
        const body = await readBody(req);
        const item = findItem(it[1]);
        if (!item) return send(res, 404, { error: 'not found' });
        if (typeof body.available === 'boolean') item.available = body.available;
        if (body.price !== undefined) {
          const price = Number(body.price);
          if (!Number.isFinite(price) || price < 0) return send(res, 400, { error: 'bad price' });
          item.price = Math.round(price);
        }
        save('menu.json', menu);
        broadcast('menu', { id: item.id, available: item.available, price: item.price });
        return send(res, 200, item);
      }

      if (req.method === 'GET' && p === '/api/admin/tables') {
        const list = [];
        for (let n = 1; n <= settings.tables; n++) list.push({ table: n, code: tableCode(n) });
        return send(res, 200, { tables: list });
      }
      const qm = /^\/api\/admin\/qr\/(\d+)\.svg$/.exec(p);
      if (req.method === 'GET' && qm) {
        const n = parseInt(qm[1], 10);
        if (!(n >= 1 && n <= settings.tables)) return send(res, 404, 'Not found');
        const proto = req.headers['x-forwarded-proto'] || 'http';
        const base = (process.env.PUBLIC_URL || `${proto}://${req.headers.host}`).replace(/\/$/, '');
        res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
        return res.end(qrSvg(`${base}/t/${tableCode(n)}`, 200));
      }
      if (req.method === 'PUT' && p === '/api/admin/tables') {
        const body = await readBody(req);
        const n = parseInt(body.count, 10);
        if (!(n >= 1 && n <= 200)) return send(res, 400, { error: 'between 1 and 200' });
        settings.tables = n; save('settings.json', settings);
        return send(res, 200, { ok: true });
      }

      if (req.method === 'GET' && p === '/api/admin/stats') {
        const today = new Date().toDateString();
        const t = orders.filter(o => new Date(o.createdAt).toDateString() === today && o.status !== 'cancelled');
        const counts = {};
        for (const o of t) for (const l of o.items) counts[l.id] = (counts[l.id] || 0) + l.qty;
        const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5)
          .map(([id, qty]) => ({ name: (findItem(id) || {}).name || { fr: id, en: id }, qty }));
        return send(res, 200, { orders: t.length, revenue: t.reduce((s, o) => s + o.total, 0), top });
      }

      return send(res, 404, { error: 'not found' });
    }

    // static files (logo, css, js)
    if (req.method === 'GET') return serveFile(res, p.slice(1));
    send(res, 404, 'Not found');
  } catch (e) {
    console.error(e);
    send(res, 400, { error: e.message || 'error' });
  }
});

server.listen(PORT, () => console.log(`Bonjour ya helou running on http://localhost:${PORT}`));
