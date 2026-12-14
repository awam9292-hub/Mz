// مكونات الواجهة المشتركة: النوافذ، النماذج، الصور، الصلاحيات
import * as db from './db.js';
import { $, $$, esc, todayStr, num } from './util.js';

export const ACTS = {};          // أوامر الأزرار data-act
export const UI = {};            // حالة الواجهة المؤقتة (التبويبات والفلاتر)
export const tabsBar = (key, opts, def) => { const cur = UI[key] ?? def; return `<div class="tabs">${opts.map(([v, t]) => `<button data-act="tab" data-arg="${key}:${v}" class="${cur === v ? 'on' : ''}">${t}</button>`).join('')}</div>`; };
export const tabVal = (key, def) => UI[key] ?? def;
export const session = { user: null };
export const canWrite = () => !db.all('users').length || ['admin', 'editor'].includes(session.user?.role);
export const canAdmin = () => !db.all('users').length || session.user?.role === 'admin';

export function toast(msg, type = '') {
  const t = $('#toast'); t.textContent = msg; t.className = 'show ' + type;
  clearTimeout(toast._t); toast._t = setTimeout(() => (t.className = ''), 2800);
}

// ————— النوافذ —————
const root = () => $('#modal-root');
export function closeModal() { const r = root(); r.lastElementChild?.remove(); if (!r.children.length) document.body.classList.remove('noscroll'); }
export function closeAll() { root().innerHTML = ''; document.body.classList.remove('noscroll'); }
export function modal({ title, body, wide = false, onOpen }) {
  const o = document.createElement('div'); o.className = 'overlay';
  o.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true"><div class="sheet-h"><b>${esc(title || '')}</b><button class="x" data-close aria-label="إغلاق">✕</button></div><div class="sheet-b"></div></div>`;
  const b = $('.sheet-b', o); if (typeof body === 'string') b.innerHTML = body; else b.appendChild(body);
  o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-close]')) closeModal(); });
  root().appendChild(o); document.body.classList.add('noscroll'); hydratePhotos(o); onOpen?.(o); return o;
}
export function confirmDlg(msg, { ok = 'تأكيد', danger = false, title = 'تأكيد' } = {}) {
  return new Promise(res => {
    const o = document.createElement('div'); o.className = 'overlay center';
    o.innerHTML = `<div class="dlg"><b>${esc(title)}</b><p>${esc(msg).replace(/\n/g, '<br>')}</p><div class="row end"><button class="btn ghost" data-v="0">إلغاء</button><button class="btn ${danger ? 'danger' : ''}" data-v="1">${esc(ok)}</button></div></div>`;
    o.addEventListener('click', e => { const v = e.target.closest('[data-v]'); if (v || e.target === o) { o.remove(); if (!root().children.length) document.body.classList.remove('noscroll'); res(v?.dataset.v === '1'); } });
    root().appendChild(o); document.body.classList.add('noscroll');
  });
}
export function alertDlg(msg, title = 'تنبيه') {
  return new Promise(res => {
    const o = document.createElement('div'); o.className = 'overlay center';
    o.innerHTML = `<div class="dlg"><b>${esc(title)}</b><p>${esc(msg).replace(/\n/g, '<br>')}</p><div class="row end"><button class="btn" data-v="1">حسناً</button></div></div>`;
    o.addEventListener('click', e => { if (e.target.closest('[data-v]') || e.target === o) { o.remove(); if (!root().children.length) document.body.classList.remove('noscroll'); res(); } });
    root().appendChild(o);
  });
}

// ————— الصور —————
export async function resizeImage(file, max = 1280, q = 0.8) {
  const bmp = await createImageBitmap(file); const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', q));
}
export const photoStrip = ids => (ids?.length ? `<div class="photos">${ids.map(i => `<img data-photo="${i}" alt="صورة" loading="lazy">`).join('')}</div>` : '');
export async function hydratePhotos(rootEl = document) {
  for (const img of $$('img[data-photo]:not([src])', rootEl)) { const u = await db.photoURL(img.dataset.photo); if (u) img.src = u; }
}
document.addEventListener('click', async e => {
  const img = e.target.closest('img[data-photo]'); if (!img || !img.src || img.closest('.thumb')) return;
  const o = document.createElement('div'); o.className = 'overlay center lightbox'; o.innerHTML = `<img src="${img.src}" alt="">`; o.onclick = () => o.remove(); root().appendChild(o);
});

// ————— محرك النماذج —————
const optsOf = f => (typeof f.options === 'function' ? f.options() : f.options || []).map(o => (Array.isArray(o) ? { v: o[0], t: o[1] } : typeof o === 'object' ? o : { v: o, t: o }));
function control(f, val) {
  const id = 'f_' + f.key, ro = f.readonly ? 'readonly' : '', ph = f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '';
  switch (f.type) {
    case 'textarea': return `<textarea id="${id}" name="${f.key}" rows="${f.rows || 3}" ${ph}>${esc(val ?? '')}</textarea>`;
    case 'number': return `<input id="${id}" name="${f.key}" type="number" inputmode="decimal" step="${f.step || 'any'}" ${f.min != null ? `min="${f.min}"` : ''} ${f.max != null ? `max="${f.max}"` : ''} value="${val ?? ''}" ${ph} ${ro}>`;
    case 'date': return `<input id="${id}" name="${f.key}" type="date" value="${val ?? ''}">`;
    case 'time': return `<input id="${id}" name="${f.key}" type="time" value="${val ?? ''}">`;
    case 'select': return `<select id="${id}" name="${f.key}">${f.required && val ? '' : `<option value="">${esc(f.placeholder || '— اختر —')}</option>`}${optsOf(f).map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(val ?? '') ? 'selected' : ''}>${esc(o.t)}</option>`).join('')}</select>`;
    case 'check': return `<label class="chk"><input id="${id}" name="${f.key}" type="checkbox" ${val ? 'checked' : ''}><span>${esc(f.text || f.label)}</span></label>`;
    case 'checks': return `<div class="checks" id="${id}">${optsOf(f).map(o => `<label class="chk"><input type="checkbox" value="${esc(o.v)}" ${(val || []).includes(o.v) ? 'checked' : ''}><span>${esc(o.t)}</span></label>`).join('')}</div>`;
    case 'photos': return `<div class="photo-field" id="${id}"><div class="thumbs"></div><label class="btn ghost small">📷 إضافة صورة<input type="file" accept="image/*" multiple hidden></label></div>`;
    case 'info': return `<div class="info">${f.html || ''}</div>`;
    default: return `<input id="${id}" name="${f.key}" type="text" ${f.suggest ? `list="dl_${f.key}"` : ''} value="${esc(val ?? '')}" ${ph} ${ro} autocomplete="off">${f.suggest ? `<datalist id="dl_${f.key}">${f.suggest().map(s => `<option value="${esc(s)}">`).join('')}</datalist>` : ''}`;
  }
}
export function openForm({ title, fields, values = {}, submit = 'حفظ', onSubmit, extraButtons = '' }) {
  if (!canWrite()) { toast('صلاحيتك للعرض فقط', 'err'); return; }
  const vals = { ...values };
  for (const f of fields) if (vals[f.key] === undefined && f.default !== undefined) vals[f.key] = typeof f.default === 'function' ? f.default(vals) : f.default;
  const photoState = {};
  const html = `<form class="form" novalidate>${fields.map(f => f.type === 'hidden' ? '' : `<div class="f ${f.half ? 'half' : ''}" data-key="${f.key}">${f.type === 'check' || f.type === 'info' ? '' : `<label for="f_${f.key}">${esc(f.label)}${f.required ? ' <em>*</em>' : ''}</label>`}${control(f, vals[f.key])}<div class="hint">${f.hint ? esc(f.hint) : ''}</div><div class="note"></div></div>`).join('')}<div class="err" role="alert"></div><div class="row end sticky">${extraButtons}<button type="button" class="btn ghost" data-close>إلغاء</button><button type="submit" class="btn">${esc(submit)}</button></div></form>`;
  const o = modal({ title, body: html, wide: true });
  const form = $('form', o);
  for (const f of fields) if (f.type === 'photos') {
    const el = $('#f_' + f.key, o); photoState[f.key] = [...(vals[f.key] || [])];
    const draw = async () => {
      $('.thumbs', el).innerHTML = photoState[f.key].map(id => `<div class="thumb"><img data-photo="${id}" alt=""><button type="button" data-rm="${id}">✕</button></div>`).join('');
      hydratePhotos(el);
    };
    el.addEventListener('click', e => { const r = e.target.closest('[data-rm]'); if (r) { photoState[f.key] = photoState[f.key].filter(i => i !== r.dataset.rm); draw(); } });
    $('input[type=file]', el).addEventListener('change', async e => {
      for (const file of e.target.files) { try { const blob = await resizeImage(file); photoState[f.key].push(await db.putPhoto(blob, file.name)); } catch { toast('تعذر قراءة الصورة', 'err'); } }
      e.target.value = ''; draw();
    });
    draw();
  }
  const read = () => {
    const v = { ...vals };
    for (const f of fields) {
      if (f.type === 'info' || f.type === 'hidden') continue; const el = $('#f_' + f.key, form); if (!el) continue;
      if (f.type === 'number') v[f.key] = el.value === '' ? null : +el.value;
      else if (f.type === 'check') v[f.key] = el.checked;
      else if (f.type === 'checks') v[f.key] = $$('input:checked', el).map(i => i.value);
      else if (f.type === 'photos') v[f.key] = photoState[f.key];
      else v[f.key] = el.value.trim();
    }
    return v;
  };
  const refresh = () => {
    const v = read();
    for (const f of fields) {
      const w = $(`.f[data-key="${f.key}"]`, form); if (!w) continue;
      w.style.display = f.show && !f.show(v) ? 'none' : '';
      if (f.note) $('.note', w).innerHTML = f.note(v) || '';
    }
  };
  form.addEventListener('input', refresh); form.addEventListener('change', refresh); refresh();
  form.addEventListener('submit', async e => {
    e.preventDefault(); const v = read(); const err = $('.err', form); err.textContent = '';
    for (const f of fields) {
      if (f.type === 'info') continue; if (f.show && !f.show(v)) continue;
      const val = v[f.key];
      if (f.required && (val == null || val === '' || (Array.isArray(val) && !val.length))) { err.textContent = `الحقل «${f.label}» مطلوب`; $('#f_' + f.key, form)?.focus(); return; }
      if (f.type === 'number' && val != null) {
        if (f.min != null && val < f.min) { err.textContent = `«${f.label}» يجب ألا يقل عن ${f.min}`; return; }
        if (f.max != null && val > f.max) { err.textContent = `«${f.label}» يجب ألا يزيد عن ${f.max}`; return; }
      }
    }
    for (const f of fields) if (f.show && !f.show(v)) { if (f.type !== 'info') v[f.key] = f.type === 'number' ? null : f.type === 'check' ? false : f.type === 'checks' ? [] : ''; }
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try { const r = await onSubmit(v, o); if (typeof r === 'string') { err.textContent = r; btn.disabled = false; return; } o.remove(); if (!root().children.length) document.body.classList.remove('noscroll'); }
    catch (ex) { console.error(ex); err.textContent = 'تعذر الحفظ: ' + (ex.message || ex); btn.disabled = false; }
  });
  setTimeout(() => $('input:not([type=hidden]):not([readonly]),select', form)?.focus(), 80);
  return o;
}

// ————— عناصر عرض صغيرة —————
export const editBtns = (store, id) => `<button class="ib" data-edit="${store}:${id}" aria-label="تعديل">✏️</button><button class="ib" data-del="${store}:${id}" aria-label="حذف">🗑️</button>`;
export const chip = (t, cls = '') => `<span class="chip ${cls}">${esc(t)}</span>`;
export const empty = (msg, btn = '') => `<div class="empty"><div class="big">🌱</div><p>${esc(msg)}</p>${btn}</div>`;
export const tile = (icon, label, value, sub = '', cls = '', go = '') => `<div class="tile ${cls}" ${go ? `data-go="${go}"` : ''}><div class="ti">${icon}</div><div class="tv">${value}</div><div class="tl">${esc(label)}</div>${sub ? `<div class="ts">${sub}</div>` : ''}</div>`;
export function rowItem({ icon = '', title, sub = '', value = '', vsub = '', actions = '', cls = '', attrs = '' }) {
  return `<div class="item ${cls}" ${attrs}>${icon ? `<div class="ic">${icon}</div>` : ''}<div class="im"><div class="it">${title}</div>${sub ? `<div class="is">${sub}</div>` : ''}</div>${value || vsub ? `<div class="iv">${value}${vsub ? `<small>${vsub}</small>` : ''}</div>` : ''}<div class="ia">${actions}</div></div>`;
}
export const table = (head, rows) => `<div class="tw"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c ?? '—'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
export const section = (title, body, actions = '') => `<section class="card"><div class="card-h"><h3>${title}</h3><div>${actions}</div></div>${body}</section>`;
export const addBtn = (store, preset = {}, label = '＋ إضافة') => `<button class="btn small" data-add="${store}" data-preset='${esc(JSON.stringify(preset))}'>${label}</button>`;
export const dateDefault = () => todayStr();
