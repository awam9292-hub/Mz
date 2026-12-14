// أدوات عامة: تواريخ، تنسيق أرقام، HTML آمن
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : 'id' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

const pad = n => String(n).padStart(2, '0');
export const toStr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayStr = () => toStr(new Date());
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const fromUTC = d => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const addDays = (s, n) => { const d = parse(s); d.setUTCDate(d.getUTCDate() + n); return fromUTC(d); };
export const diffDays = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const addMonths = (s, n) => { const d = parse(s); d.setUTCMonth(d.getUTCMonth() + n); return fromUTC(d); };
export const monthKey = s => s.slice(0, 7);
export const fmtDate = s => (s ? s.split('-').reverse().join('/') : '—');
export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const monthLabel = k => { const [y, m] = k.split('-'); return `${MONTHS[+m - 1]} ${y}`; };
export const lastDayOfMonth = k => { const [y, m] = k.split('-').map(Number); return fromUTC(new Date(Date.UTC(y, m, 0))); };

export const num = (v, d = 0) => (v === '' || v == null || isNaN(+v) ? d : +v);
export const fmt = (n, dec = 0) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: dec, minimumFractionDigits: 0 });
export const ratio = (a, b) => (b > 0 ? (a / b) * 100 : null);
export const fmtPct = (v, dec = 1) => (v == null || isNaN(v) ? '—' : fmt(v, dec) + '%');

export const cfg = { currency: '₪' };
export const money = (n, dec = 2) => `${fmt(n, dec)} ${cfg.currency}`;

export function ageLabel(days) {
  if (days == null || days < 0) return '—';
  const w = Math.floor(days / 7), d = days % 7;
  let s = `${days} يوم`;
  if (days >= 7) s += ` (${w} أسبوع${d ? ' و' + d + ' يوم' : ''})`;
  if (days >= 30) s += ` ≈ ${fmt(days / 30.4375, 1)} شهر`;
  return s;
}

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const sum = (arr, f = x => x) => arr.reduce((a, x) => a + num(f(x)), 0);
export const uniq = a => [...new Set(a)];
export async function download(blob, name) {
  // داخل تطبيق أندرويد (Capacitor) لا تعمل روابط التنزيل: نحفظ الملف ثم نشاركه
  const P = window.Capacitor?.Plugins;
  if (window.Capacitor?.isNativePlatform?.() && P?.Filesystem && P?.Share) {
    try {
      const data = await new Promise(res => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
      const w = await P.Filesystem.writeFile({ path: name, data, directory: 'CACHE' });
      await P.Share.share({ title: name, url: w.uri, dialogTitle: 'حفظ / مشاركة الملف' }); return;
    } catch (e) { console.warn('native save failed', e); }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
