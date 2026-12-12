'use strict';
// File-based storage: one folder per café under DATA_DIR/shops/<id>/
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT, 'data');
const SHOPS_DIR = path.join(DATA_DIR, 'shops');
fs.mkdirSync(SHOPS_DIR, { recursive: true });

function readJSON(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function writeJSON(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p + '.tmp', JSON.stringify(data, null, 1));
  fs.renameSync(p + '.tmp', p);
}

// ---------- passwords ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(pw), salt, 32).toString('hex');
  return { salt, hash };
}
function checkPassword(user, pw) {
  if (!user || !user.salt) return false;
  const h = crypto.scryptSync(String(pw), user.salt, 32);
  const want = Buffer.from(user.hash, 'hex');
  return h.length === want.length && crypto.timingSafeEqual(h, want);
}

// ---------- defaults ----------
function defaultShop(id, name) {
  return {
    id, name, legacyCodes: false, currency: 'DA',
    tagline: { fr: 'Commandez depuis votre table', en: 'Order from your table', ar: 'اطلب من طاولتك' },
    slogan: '',
    logo: '',
    colors: { brand: '#4a2e1f', accent: '#3d6b3f', bg: '#f7f0e8' },
    instagram: '', googleReviewUrl: '',
    languages: ['fr', 'en', 'ar'], defaultLang: 'fr',
    tables: 10,
    banner: { enabled: false, fr: '', en: '', ar: '' },
    happyHour: { enabled: false, days: [0, 1, 2, 3, 4, 5, 6], start: '15:00', end: '17:00', percent: 20, categories: [] },
    lateMinutes: 15,
    users: [],
    createdAt: Date.now(),
  };
}

// ---------- in-memory cache ----------
const shops = new Map(); // id -> { shop, menu, orders, feedback, calls }

function shopDir(id) { return path.join(SHOPS_DIR, id); }
function uploadsDir(id) { return path.join(shopDir(id), 'uploads'); }

function loadShop(id) {
  const dir = shopDir(id);
  const shop = readJSON(path.join(dir, 'shop.json'), null);
  if (!shop) return null;
  const entry = {
    shop: { ...defaultShop(id, shop.name), ...shop },
    menu: readJSON(path.join(dir, 'menu.json'), { categories: [] }),
    orders: readJSON(path.join(dir, 'orders.json'), []),
    feedback: readJSON(path.join(dir, 'feedback.json'), []),
    calls: [],
  };
  // keep 90 days of history
  const cutoff = Date.now() - 90 * 24 * 3600 * 1000;
  entry.orders = entry.orders.filter(o => o.createdAt > cutoff);
  shops.set(id, entry);
  return entry;
}

function loadAll() {
  for (const id of fs.readdirSync(SHOPS_DIR)) {
    if (fs.existsSync(path.join(SHOPS_DIR, id, 'shop.json'))) loadShop(id);
  }
}

function save(id, what) {
  const e = shops.get(id);
  if (!e) return;
  const dir = shopDir(id);
  if (what === 'shop') writeJSON(path.join(dir, 'shop.json'), e.shop);
  if (what === 'menu') writeJSON(path.join(dir, 'menu.json'), e.menu);
  if (what === 'orders') writeJSON(path.join(dir, 'orders.json'), e.orders);
  if (what === 'feedback') writeJSON(path.join(dir, 'feedback.json'), e.feedback);
}

function createShop({ id, name, ownerUsername, ownerPassword, legacyCodes = false, menu = null, overrides = {} }) {
  if (!/^[a-z0-9-]{2,30}$/.test(id)) throw new Error('id: lowercase letters, numbers and dashes only');
  if (shops.has(id)) throw new Error('this id already exists');
  const shop = { ...defaultShop(id, name), ...overrides, legacyCodes };
  shop.users = [{ id: crypto.randomUUID(), username: ownerUsername || 'owner', role: 'owner', ...hashPassword(ownerPassword) }];
  fs.mkdirSync(uploadsDir(id), { recursive: true });
  writeJSON(path.join(shopDir(id), 'shop.json'), shop);
  writeJSON(path.join(shopDir(id), 'menu.json'), menu || { categories: [] });
  return loadShop(id);
}

// First start: turn the single-café setup into the "bonjour" shop,
// keeping the same table codes so printed QR codes keep working.
function migrate() {
  if (shops.size) return;
  const legacyMenu = readJSON(path.join(DATA_DIR, 'menu.json'), null) || readJSON(path.join(ROOT, 'seed', 'menu.json'), null);
  const legacySettings = readJSON(path.join(DATA_DIR, 'settings.json'), { tables: 15 });
  const legacyOrders = readJSON(path.join(DATA_DIR, 'orders.json'), []);
  if (!legacyMenu) return;
  const shopInfo = legacyMenu.shop || {};
  const menu = { categories: legacyMenu.categories || [] };
  const e = createShop({
    id: 'bonjour', name: shopInfo.name || 'Bonjour ya helou',
    ownerUsername: 'owner', ownerPassword: process.env.ADMIN_PASSWORD || 'change-me',
    legacyCodes: true, menu,
    overrides: {
      tables: legacySettings.tables || 15,
      slogan: 'Good vibes, best memories',
      tagline: { fr: 'Bienvenue ! Commandez depuis votre table', en: 'Welcome! Order from your table', ar: 'مرحبا! اطلب من طاولتك' },
    },
  });
  const logo = path.join(ROOT, 'public', 'logo.png');
  if (fs.existsSync(logo)) {
    fs.copyFileSync(logo, path.join(uploadsDir('bonjour'), 'logo.png'));
    e.shop.logo = '/u/bonjour/logo.png';
  }
  e.orders = legacyOrders.map(o => ({ ...o, stations: o.stations || {}, serveTogether: false }));
  save('bonjour', 'shop'); save('bonjour', 'orders');
  console.log('Migrated single-café data into shop "bonjour".');
}

module.exports = { DATA_DIR, shops, loadAll, migrate, save, createShop, uploadsDir, hashPassword, checkPassword, readJSON };
