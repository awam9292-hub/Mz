// نقطة الدخول: التشغيل، التوجيه، الأحداث العامة، الدخول بالمستخدمين
import * as db from './db.js';
import * as C from './calc.js';
import { $, $$, esc, cfg, sha256, todayStr } from './util.js';
import { DEFAULTS, SEED_STANDARDS, SEED_VACC, ROLES } from './defaults.js';
import { ACTS, UI, session, toast, closeAll, hydratePhotos, canWrite } from './ui.js';
import { editRecord, removeRecord, openEventForm } from './entities.js';
import { VIEWS as V1 } from './views.js';
import { VIEWS as V2 } from './views2.js';
import { VIEWS as V3 } from './views3.js';
import { VIEWS as V4 } from './reports.js';

const VIEWS = { ...V1, ...V2, ...V3, ...V4 };
const NAV = [['#/dashboard', '🏠', 'الرئيسية'], ['#/flocks', '🐔', 'المجموعات'], ['#/eggs', '🥚', 'البيض'], ['#/finance', '💰', 'المالية'], ['#/more', '☰', 'المزيد']];
const MORE_OF = { '#/inventory': 1, '#/health': 1, '#/vacc': 1, '#/breeding': 1, '#/incubation': 1, '#/journal': 1, '#/alerts': 1, '#/reports': 1, '#/tools': 1, '#/search': 1, '#/settings': 1, '#/more': 1, '#/encyclopedia': 1 };

let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; });
ACTS.install = async () => { if (installEvt) { installEvt.prompt(); installEvt = null; } else toast('على أندرويد: من قائمة Chrome ⋮ اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية»', 'warn'); };

async function seed() {
  if (db.setting('seeded')) return;
  for (const s of SEED_STANDARDS) await db.put('standards', { id: 'std_' + s.key, ...s }, { noAudit: true });
  for (const v of SEED_VACC) await db.put('vaccSchedule', v, { noAudit: true });
  await db.setSetting('currency', DEFAULTS.currency); await db.setSetting('seeded', true);
}
function applySettings() { cfg.currency = C.S('currency') || '₪'; document.title = (C.S('farmName') || 'مزرعتي') + ' – My Poultry Farm'; }

function parseHash() { const h = location.hash || '#/dashboard'; const [, name, ...rest] = h.split('/'); return { key: '#/' + name, name, param: decodeURIComponent(rest.join('/')), hash: h }; }
let lastKey = '';
export function render() {
  if (!session.ready) return;
  const r = parseHash(); const view = VIEWS[r.name] || VIEWS.dashboard; const app = $('#app');
  const alerts = C.computeAlerts(); const nA = alerts.filter(a => a.level !== 'info').length;
  const navKey = MORE_OF[r.key] ? '#/more' : r.key === '#/flock' ? '#/flocks' : r.key;
  const y = window.scrollY; const same = lastKey === r.hash;
  let title = typeof view.title === 'function' ? view.title(r.param) : view.title;
  let body; try { body = view.render(r.param); } catch (e) { console.error(e); body = `<div class="card"><b>حدث خطأ في عرض الصفحة</b><p class="muted">${esc(e.message)}</p></div>`; }
  const back = r.name !== 'dashboard' && !NAV.some(n => n[0] === r.key) ? `<button class="hb" data-act="back" aria-label="رجوع">➜</button>` : '';
  app.innerHTML = `<header class="top">${back}<h1>${esc(title)}</h1><button class="hb" data-go="#/search" aria-label="بحث">🔍</button><button class="hb" data-go="#/alerts" aria-label="التنبيهات">🔔${nA ? `<span class="dot">${nA}</span>` : ''}</button></header><main>${body}</main><nav class="bottom">${NAV.map(n => `<a href="${n[0]}" class="${n[0] === navKey ? 'on' : ''}"><i>${n[1]}</i>${n[2]}</a>`).join('')}</nav>`;
  view.after?.($('main'), r.param); hydratePhotos(app);
  window.scrollTo(0, same ? y : 0); lastKey = r.hash;
}
ACTS.back = () => { if (history.length > 1) history.back(); else location.hash = '#/dashboard'; };
ACTS.tab = arg => { const i = arg.indexOf(':'); UI[arg.slice(0, i)] = arg.slice(i + 1); render(); };
ACTS.filter = (arg, el) => { UI[arg] = el.value; render(); };

// ————— الأحداث العامة —————
document.addEventListener('click', e => {
  const t = e.target;
  const go = t.closest('[data-go]'); const act = t.closest('[data-act]'); const add = t.closest('[data-add]'); const ed = t.closest('[data-edit]'); const del = t.closest('[data-del]'); const ev = t.closest('[data-event]');
  if (t.closest('[data-stop]') && !act && !add && !ed && !del && !ev) return;
  if (act) { e.preventDefault(); ACTS[act.dataset.act]?.(act.dataset.arg, act); return; }
  if (add) { editRecord(add.dataset.add, null, add.dataset.preset ? JSON.parse(add.dataset.preset) : {}); return; }
  if (ed) { const [s, id] = ed.dataset.edit.split(':'); editRecord(s, id); return; }
  if (del) { const [s, id] = del.dataset.del.split(':'); removeRecord(s, id); return; }
  if (ev) { const [fid, type, id] = ev.dataset.event.split(':'); openEventForm(fid, type, id || null); return; }
  if (go) { closeAll(); location.hash = go.dataset.go; }
});
document.addEventListener('change', e => { const el = e.target.closest('select[data-act="filter"]'); if (el) ACTS.filter(el.dataset.arg, el); });
let st; document.addEventListener('input', e => { const el = e.target.closest('input[data-act="filter"]'); if (!el) return; clearTimeout(st); st = setTimeout(() => { UI[el.dataset.arg] = el.value; const p = el.selectionStart; render(); const n = $(`input[data-arg="${el.dataset.arg}"]`); if (n) { n.focus(); try { n.setSelectionRange(p, p); } catch { /* */ } } }, 250); });
window.addEventListener('hashchange', () => { closeAll(); render(); });
db.onChange(() => { applySettings(); render(); });

// ————— الدخول والمستخدمون —————
export async function loginScreen() {
  const users = db.all('users'); const app = $('#app');
  app.innerHTML = `<div class="login card"><div style="font-size:3rem">🐔</div><h2>مزرعتي</h2><p class="muted">سجّل الدخول للمتابعة</p><div class="f"><label>المستخدم</label><select id="lu">${users.map(u => `<option value="${u.id}">${esc(u.name)} — ${ROLES[u.role]?.split(' ')[0]}</option>`).join('')}</select></div><div class="f"><label>الرمز السري</label><input id="lp" type="password" inputmode="numeric" autocomplete="off"></div><div class="err" id="le"></div><button class="btn block" id="lb" style="margin-top:10px">دخول</button></div>`;
  const go = async () => {
    const u = db.get('users', $('#lu').value); const h = await sha256($('#lp').value);
    if (u && u.pinHash === h) { session.user = u; sessionStorage.setItem('uid', u.id); session.ready = true; start(); } else $('#le').textContent = 'الرمز السري غير صحيح';
  };
  $('#lb').onclick = go; $('#lp').addEventListener('keydown', e => e.key === 'Enter' && go()); $('#lp').focus();
}
ACTS.logout = () => { sessionStorage.removeItem('uid'); session.user = null; session.ready = false; loginScreen(); };

function notifyOS() {
  if (!C.S('notifyOS') || !('Notification' in window) || Notification.permission !== 'granted') return;
  let seen = {}; try { seen = JSON.parse(localStorage.getItem('notified') || '{}'); } catch { /* */ }
  const t = todayStr(); const fresh = C.computeAlerts().filter(a => a.level !== 'info' && seen[a.id] !== t);
  for (const a of fresh.slice(0, 5)) { try { new Notification(a.title, { body: a.detail, icon: 'icons/icon-192.png', tag: a.id }); seen[a.id] = t; } catch { /* */ } }
  try { localStorage.setItem('notified', JSON.stringify(seen)); } catch { /* */ }
}
function start() { applySettings(); if (!location.hash) location.hash = '#/dashboard'; render(); setTimeout(notifyOS, 1500); }

async function boot() {
  try { await db.open(); } catch (e) { $('#app').innerHTML = `<div class="login card"><b>تعذر فتح قاعدة البيانات</b><p class="muted">${esc(e.message || e)}<br>تأكد أن التخزين غير معطّل (وضع التصفح الخاص قد يمنعه).</p></div>`; return; }
  await seed(); applySettings();
  const users = db.all('users');
  if (users.length) { const u = db.get('users', sessionStorage.getItem('uid') || ''); if (u) { session.user = u; session.ready = true; start(); } else loginScreen(); }
  else { session.ready = true; start(); }
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => { });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && session.ready) render(); });
}
window.__app = { db, C, render, ACTS, UI, session }; // لأغراض الاختبار
boot();
