'use strict';
const T = {
  fr: { table: 'Table', cart: 'Voir ma commande', empty: 'Choisissez vos articles', yourOrder: 'Votre commande', note: 'Une remarque ? (sans sucre, extra chaud...)',
    send: 'Envoyer la commande', total: 'Total', close: 'Fermer', sent: 'Commande envoyée !', orderNo: 'Commande n°',
    s_new: 'Reçue', s_preparing: 'En préparation', s_ready: 'Prête', s_served: 'Servie', s_cancelled: 'Annulée',
    waiter: '🙋 Serveur', bill: '🧾 Addition', called: 'Le serveur arrive !', billCalled: 'On vous apporte l\'addition.',
    off: 'Épuisé', unavailable: 'Désolé, un article vient d\'être épuisé. Il a été retiré.', err: 'Erreur, veuillez réessayer.',
    orders: '📋 Mes commandes', myOrders: 'Mes commandes', again: 'Commander autre chose', badTable: 'Ce QR code n\'est pas valide. Demandez au serveur.', wait: 'Merci de patienter un instant.',
    together: 'Servir tout ensemble', togetherHint: 'On attend que tout soit prêt (boissons et plats) pour vous servir en une seule fois.',
    eta: 'Prête dans environ {n} min', etaSoon: 'Presque prête…', rate: 'Comment était votre commande ?', comment: 'Un mot pour nous ? (facultatif)', sendRating: 'Envoyer',
    thanks: 'Merci pour votre avis ! 💛', google: '⭐ Laisser un avis sur Google', insta: 'Suivez-nous sur Instagram', all: 'Tout',
    t_new: 'Nouveau', t_best: 'Best-seller', t_veg: 'Végétarien', t_spicy: 'Épicé', t_nuts: 'Fruits à coque', t_gluten: 'Gluten', t_lactose: 'Lactose',
    hh: '🎉 Happy hour : -{p}% jusqu\'à {end} sur une sélection', hhAll: '🎉 Happy hour : -{p}% jusqu\'à {end}' },
  en: { table: 'Table', cart: 'View my order', empty: 'Choose your items', yourOrder: 'Your order', note: 'Any request? (no sugar, extra hot...)',
    send: 'Send order', total: 'Total', close: 'Close', sent: 'Order sent!', orderNo: 'Order #',
    s_new: 'Received', s_preparing: 'Preparing', s_ready: 'Ready', s_served: 'Served', s_cancelled: 'Cancelled',
    waiter: '🙋 Waiter', bill: '🧾 Bill', called: 'A waiter is coming!', billCalled: 'Your bill is on its way.',
    off: 'Sold out', unavailable: 'Sorry, an item just sold out. It was removed.', err: 'Something went wrong, please try again.',
    orders: '📋 My orders', myOrders: 'My orders', again: 'Order something else', badTable: 'This QR code is not valid. Please ask a waiter.', wait: 'Please wait a moment.',
    together: 'Serve everything together', togetherHint: 'We wait until everything (drinks and food) is ready and bring it all at once.',
    eta: 'Ready in about {n} min', etaSoon: 'Almost ready…', rate: 'How was your order?', comment: 'Anything to tell us? (optional)', sendRating: 'Send',
    thanks: 'Thank you for your feedback! 💛', google: '⭐ Leave a Google review', insta: 'Follow us on Instagram', all: 'All',
    t_new: 'New', t_best: 'Best seller', t_veg: 'Vegetarian', t_spicy: 'Spicy', t_nuts: 'Nuts', t_gluten: 'Gluten', t_lactose: 'Lactose',
    hh: '🎉 Happy hour: -{p}% until {end} on selected items', hhAll: '🎉 Happy hour: -{p}% until {end}' },
  ar: { table: 'طاولة', cart: 'عرض طلبي', empty: 'اختر طلباتك', yourOrder: 'طلبك', note: 'ملاحظة؟ (بدون سكر، ساخن جدا...)',
    send: 'إرسال الطلب', total: 'المجموع', close: 'إغلاق', sent: 'تم إرسال الطلب!', orderNo: 'طلب رقم ',
    s_new: 'تم الاستلام', s_preparing: 'قيد التحضير', s_ready: 'جاهز', s_served: 'تم التقديم', s_cancelled: 'ملغى',
    waiter: '🙋 النادل', bill: '🧾 الحساب', called: 'النادل قادم!', billCalled: 'سنحضر لك الحساب.',
    off: 'نفد', unavailable: 'عذرا، أحد المنتجات نفد للتو وتمت إزالته.', err: 'حدث خطأ، حاول مرة أخرى.',
    orders: '📋 طلباتي', myOrders: 'طلباتي', again: 'اطلب شيئا آخر', badTable: 'رمز QR غير صالح. اطلب المساعدة من النادل.', wait: 'يرجى الانتظار قليلا.',
    together: 'قدّموا كل شيء معا', togetherHint: 'ننتظر حتى يجهز كل شيء (المشروبات والأطباق) ونقدمه دفعة واحدة.',
    eta: 'جاهز خلال {n} دقيقة تقريبا', etaSoon: 'على وشك الجهوزية…', rate: 'كيف كان طلبك؟', comment: 'كلمة لنا؟ (اختياري)', sendRating: 'إرسال',
    thanks: 'شكرا على رأيك! 💛', google: '⭐ اترك تقييما على Google', insta: 'تابعونا على إنستغرام', all: 'الكل',
    t_new: 'جديد', t_best: 'الأكثر طلبا', t_veg: 'نباتي', t_spicy: 'حار', t_nuts: 'مكسرات', t_gluten: 'غلوتين', t_lactose: 'لاكتوز',
    hh: '🎉 ساعة السعادة: خصم {p}% حتى {end} على منتجات مختارة', hhAll: '🎉 ساعة السعادة: خصم {p}% حتى {end}' },
};
const FILTER_TAGS = ['veg', 'new', 'best', 'spicy'];
const code = location.pathname.split('/').pop();
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let data = null, table = null, lang = 'fr', filter = null, serveTogether = false, noteText = '';
const cart = {};
let myOrders = [];
try { myOrders = JSON.parse(sessionStorage.getItem('pf_orders_' + code) || '[]'); } catch {}
const t = (k, vars) => { let s = (T[lang] && T[lang][k]) || T.fr[k] || k; for (const v in vars || {}) s = s.replace('{' + v + '}', vars[v]); return s; };
const tr = o => (o && (o[lang] || o.fr || o.en || o.ar)) || '';
const money = n => { const c = data.shop.currency || 'DA'; return Number(n).toLocaleString('fr-DZ') + ' ' + (lang === 'ar' && c === 'DA' ? 'دج' : c); };
const items = () => data.categories.flatMap(c => c.items);
const item = id => items().find(i => i.id === id);
function toast(msg) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 3200); }
function saveOrders() { try { sessionStorage.setItem('pf_orders_' + code, JSON.stringify(myOrders)); } catch {} }
const api = (path, body) => fetch('/api/g/' + code + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);

function applyBrand() {
  const c = data.shop.colors || {};
  for (const k of ['brand', 'accent', 'bg']) if (c[k]) document.documentElement.style.setProperty('--' + k, c[k]);
  document.title = data.shop.name;
  const m = document.querySelector('meta[name=theme-color]'); if (m && c.brand) m.content = c.brand;
  if (data.shop.logo) { let l = document.querySelector('link[rel=icon]'); if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); } l.href = data.shop.logo; }
}

function render() {
  const s = data.shop;
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  const hh = s.happyHour && s.happyHour.active;
  const hhAll = hh && data.categories.every(c => c.items.every(i => i.originalPrice != null || !i.price));
  const visible = c => c.items.filter(i => !filter || (i.tags || []).includes(filter));
  const usedTags = FILTER_TAGS.filter(tg => items().some(i => (i.tags || []).includes(tg)));
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const total = Object.entries(cart).reduce((sum, [id, q]) => sum + item(id).price * q, 0);
  $('#root').innerHTML = `
  <header class="g-header ${s.logo ? 'has-logo' : ''}">
    ${s.instagram ? `<a class="insta" href="${esc(s.instagram)}" target="_blank" rel="noopener">📷 Instagram</a>` : ''}
    ${s.languages.length > 1 ? `<div class="lang">${s.languages.map(l => `<button data-l="${l}" class="${l === lang ? 'on' : ''}">${l === 'ar' ? 'ع' : l.toUpperCase()}</button>`).join('')}</div>` : ''}
    ${s.logo ? `<img class="logo" src="${esc(s.logo)}" alt="${esc(s.name)}">` : ''}
    <h1>${esc(s.name)}</h1>
    ${s.slogan ? `<div class="slogan">${esc(s.slogan)}</div>` : ''}
    <div class="muted">${esc(tr(s.tagline))}</div>
    <div class="table-tag">${t('table')} ${table}</div>
  </header>
  ${hh ? `<div class="banner hh">${esc(t(hhAll ? 'hhAll' : 'hh', { p: s.happyHour.percent, end: s.happyHour.end }))}</div>` : ''}
  ${s.banner && s.banner.enabled && tr(s.banner) ? `<div class="banner">${esc(tr(s.banner))}</div>` : ''}
  <nav class="cats">
    <div class="chips">${data.categories.filter(c => visible(c).length).map(c => `<a href="#c-${esc(c.id)}">${esc(tr(c.name))}</a>`).join('')}</div>
    ${usedTags.length ? `<div class="chips filters"><button data-f="" class="${!filter ? 'on' : ''}">${t('all')}</button>${usedTags.map(tg => `<button data-f="${tg}" class="${filter === tg ? 'on' : ''}">${t('t_' + tg)}</button>`).join('')}</div>` : ''}
  </nav>
  <main class="g">
    ${data.categories.filter(c => visible(c).length).map(c => `
      <section class="cat"><h2 id="c-${esc(c.id)}">${esc(tr(c.name))}</h2>
      ${visible(c).map(i => `
        <div class="item ${i.available ? '' : 'off'}">
          ${i.photo ? `<img class="ph" src="${esc(i.photo)}" alt="" loading="lazy" data-zoom="${esc(i.photo)}">` : ''}
          <div class="info">
            <div class="name">${esc(tr(i.name))}</div>
            ${tr(i.desc) ? `<div class="desc">${esc(tr(i.desc))}</div>` : ''}
            ${(i.tags || []).length ? `<div class="tags">${i.tags.map(tg => `<span class="tag ${tg}">${t('t_' + tg)}</span>`).join('')}</div>` : ''}
            <div class="price">${money(i.price)}${i.originalPrice ? `<s>${money(i.originalPrice)}</s>` : ''}</div>
          </div>
          ${i.available ? `<div class="qty">
            ${cart[i.id] ? `<button data-minus="${esc(i.id)}" aria-label="-">−</button><span>${cart[i.id]}</span>` : ''}
            <button class="add" data-plus="${esc(i.id)}" aria-label="+">+</button></div>` : `<span class="soldout">${t('off')}</span>`}
        </div>`).join('')}
      </section>`).join('')}
  </main>
  <div class="cartbar">
    <div class="helpers">
      <button data-call="waiter">${t('waiter')}</button>
      <button data-call="bill">${t('bill')}</button>
      ${myOrders.length ? `<button id="myOrdersBtn">${t('orders')}</button>` : ''}
    </div>
    <div class="inner"><button class="btn" id="openCart" ${count ? '' : 'disabled'}>${count ? `${t('cart')} · ${count} · ${money(total)}` : t('empty')}</button></div>
  </div>
  <div class="sheet-bg hidden" id="sheetBg"><div class="sheet" id="sheet"></div></div>`;
}

let sheetMode = null;
function closeSheet() { sheetMode = null; $('#sheetBg').classList.add('hidden'); }
function openSheet(html, mode) { sheetMode = mode; $('#sheet').innerHTML = html; $('#sheetBg').classList.remove('hidden'); }
function rerender() { const m = sheetMode; render(); if (m === 'cart') openCart(); else if (m === 'orders') showOrders(); }

document.addEventListener('click', async e => {
  const el = e.target.closest('button, img[data-zoom], .zoom');
  if (e.target.id === 'sheetBg') return closeSheet();
  if (!el) return;
  if (el.classList.contains('zoom')) return el.remove();
  if (el.dataset.zoom) { const z = document.createElement('div'); z.className = 'zoom'; z.innerHTML = `<img src="${esc(el.dataset.zoom)}" alt="">`; document.body.appendChild(z); return; }
  if (el.dataset.plus) { cart[el.dataset.plus] = Math.min(20, (cart[el.dataset.plus] || 0) + 1); return rerender(); }
  if (el.dataset.minus) { const id = el.dataset.minus; cart[id]--; if (cart[id] <= 0) delete cart[id]; if (!Object.keys(cart).length && sheetMode === 'cart') sheetMode = null; return rerender(); }
  if (el.dataset.l) { lang = el.dataset.l; try { localStorage.setItem('pf_lang', lang); } catch {} return rerender(); }
  if (el.dataset.f !== undefined) { filter = el.dataset.f || null; return render(); }
  if (el.dataset.call) return call(el.dataset.call);
  if (el.id === 'openCart') return openCart();
  if (el.id === 'myOrdersBtn') return showOrders();
  if (el.id === 'closeBtn' || el.id === 'againBtn') return closeSheet();
  if (el.id === 'sendBtn') return sendOrder(el);
  if (el.dataset.star) { const box = el.closest('.fb-box'); box.dataset.rating = el.dataset.star; box.querySelectorAll('[data-star]').forEach(b => b.classList.toggle('on', Number(b.dataset.star) <= Number(el.dataset.star))); box.querySelector('.fb-more').classList.remove('hidden'); return; }
  if (el.dataset.rate) return sendRating(el);
});
document.addEventListener('input', e => { if (e.target.id === 'note') noteText = e.target.value; });
document.addEventListener('change', e => { if (e.target.id === 'together') serveTogether = e.target.checked; });

function openCart() {
  const lines = Object.entries(cart);
  if (!lines.length) return closeSheet();
  const total = lines.reduce((s, [id, q]) => s + item(id).price * q, 0);
  const stations = new Set(lines.map(([id]) => data.categories.find(c => c.items.some(i => i.id === id)).station));
  openSheet(`<h3>${t('yourOrder')} · ${t('table')} ${table}</h3>
    ${lines.map(([id, q]) => `<div class="line"><div>${esc(tr(item(id).name))}<div class="muted" style="font-size:13px">${money(item(id).price)}</div></div>
      <div class="qty"><button data-minus="${esc(id)}">−</button><span>${q}</span><button class="add" data-plus="${esc(id)}">+</button></div></div>`).join('')}
    <div class="total"><span>${t('total')}</span><span>${money(total)}</span></div>
    <textarea id="note" rows="2" maxlength="300" placeholder="${esc(t('note'))}">${esc(noteText)}</textarea>
    ${stations.size > 1 ? `<label class="check"><input type="checkbox" id="together" ${serveTogether ? 'checked' : ''}><span><b>${t('together')}</b><br><span class="muted">${t('togetherHint')}</span></span></label>` : ''}
    <div class="row" style="margin-top:14px"><button class="btn ghost" style="flex:1" id="closeBtn">${t('close')}</button>
    <button class="btn" style="flex:2" id="sendBtn">${t('send')}</button></div>`, 'cart');
}

async function sendOrder(btn) {
  btn.disabled = true;
  try {
    const r = await api('/orders', { lang, note: noteText, serveTogether, items: Object.entries(cart).map(([id, qty]) => ({ id, qty })) });
    const d = await r.json();
    if (r.status === 409) { d.items.forEach(id => { delete cart[id]; const it = item(id); if (it) it.available = false; }); toast(t('unavailable')); return rerender(); }
    if (r.status === 429) { toast(t('wait')); btn.disabled = false; return; }
    if (!r.ok) throw new Error();
    for (const k in cart) delete cart[k];
    noteText = ''; serveTogether = false;
    myOrders.push(d.id); saveOrders();
    toast(t('sent')); sheetMode = null; render(); showOrders();
  } catch { toast(t('err')); btn.disabled = false; }
}

let pollTimer = null;
async function showOrders() {
  const steps = ['new', 'preparing', 'ready', 'served'];
  const list = (await Promise.all(myOrders.map(id => api('/orders/' + id).then(r => r.ok ? r.json() : null).catch(() => null)))).filter(Boolean).reverse();
  // keep a half-written rating
  const rating = sheetMode === 'orders' && document.querySelector('.fb-box[data-rating]');
  if (rating) { clearTimeout(pollTimer); pollTimer = setTimeout(() => { if (sheetMode === 'orders') showOrders(); }, 6000); return; }
  openSheet(`<h3>${t('myOrders')}</h3>` + list.map(o => `
    <div style="margin-bottom:18px">
      <div style="font-weight:700">${t('orderNo')}${o.number} · ${money(o.total)}</div>
      <div class="muted" style="font-size:14px">${o.items.map(l => l.qty + '× ' + esc(tr(l.name))).join(', ')}</div>
      ${o.status === 'cancelled' ? `<p><b>${t('s_cancelled')}</b></p>` :
        `<div class="status-steps">${steps.map((s, i) => `<div class="${i <= steps.indexOf(o.status) ? 'done' : ''}">${t('s_' + s)}</div>`).join('')}</div>`}
      ${o.eta ? `<div class="eta">⏱ ${o.eta <= 1 ? t('etaSoon') : t('eta', { n: o.eta })}</div>` : ''}
      ${(o.status === 'served' || o.status === 'ready') && !o.rated ? feedbackBox(o) : ''}
      ${o.rated ? afterRating() : ''}
    </div>`).join('') + `<button class="btn" style="width:100%" id="againBtn">${t('again')}</button>`, 'orders');
  clearTimeout(pollTimer);
  if (list.some(o => !['served', 'cancelled'].includes(o.status))) pollTimer = setTimeout(() => { if (sheetMode === 'orders') showOrders(); }, 6000);
}
function feedbackBox(o) {
  return `<div class="fb-box" data-order="${esc(o.id)}"><b>${t('rate')}</b>
    <div class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-star="${n}" aria-label="${n}">★</button>`).join('')}</div>
    <div class="fb-more hidden"><textarea class="fb-comment" rows="2" maxlength="500" placeholder="${esc(t('comment'))}"></textarea>
    <button class="btn" style="width:100%;margin-top:8px" data-rate="${esc(o.id)}">${t('sendRating')}</button></div></div>`;
}
function afterRating() {
  const s = data.shop;
  return `<div class="fb-box">${t('thanks')}
    ${s.googleReviewUrl ? `<a class="linkbtn" href="${esc(s.googleReviewUrl)}" target="_blank" rel="noopener">${t('google')}</a>` : ''}
    ${s.instagram ? `<a class="linkbtn" href="${esc(s.instagram)}" target="_blank" rel="noopener">📷 ${t('insta')}</a>` : ''}</div>`;
}
async function sendRating(btn) {
  const box = btn.closest('.fb-box');
  btn.disabled = true;
  const r = await api('/feedback', { orderId: box.dataset.order, rating: Number(box.dataset.rating), comment: box.querySelector('.fb-comment').value }).catch(() => null);
  if (!r || (!r.ok && r.status !== 409)) { btn.disabled = false; return toast(t('err')); }
  box.outerHTML = afterRating();
}

async function call(kind) {
  const r = await api('/call', { kind }).catch(() => null);
  if (!r) return toast(t('err'));
  toast(r.status === 429 ? t('wait') : (kind === 'bill' ? t('billCalled') : t('called')));
}

async function refresh() {
  const r = await api('').catch(() => null);
  if (!r || !r.ok) return;
  const d = await r.json();
  data = d; applyBrand();
  for (const id in cart) { const it = item(id); if (!it || !it.available) delete cart[id]; }
  if (!document.querySelector('.fb-box[data-rating]')) rerender();
}

(async function init() {
  const r = await api('').catch(() => null);
  if (!r || !r.ok) { document.getElementById('root').innerHTML = `<div class="error-page"><p>${T.fr.badTable}<br>${T.en.badTable}<br><span dir="rtl">${T.ar.badTable}</span></p></div>`; return; }
  data = await r.json(); table = data.table;
  let saved = null; try { saved = localStorage.getItem('pf_lang'); } catch {}
  const nav = (navigator.language || '').slice(0, 2);
  lang = [saved, nav, data.shop.defaultLang].find(l => l && data.shop.languages.includes(l)) || data.shop.languages[0];
  applyBrand(); render();
  setInterval(refresh, 30000);
})();
