// منطق الأعمال والحسابات التلقائية — كل الأقسام تقرأ من نفس قاعدة البيانات
import * as db from './db.js';
import { todayStr, addDays, diffDays, num, sum, ratio, monthKey, monthLabel, fmt, fmtDate, addMonths, lastDayOfMonth } from './util.js';
import { DEFAULTS, STAGE } from './defaults.js';

const memoMap = new Map(); let memoVer = -1;
export function memo(key, fn) {
  const v = db.version(); if (v !== memoVer) { memoMap.clear(); memoVer = v; }
  if (!memoMap.has(key)) memoMap.set(key, fn());
  return memoMap.get(key);
}
export const by = (store, field) => memo(`by:${store}:${field}`, () => {
  const m = new Map();
  for (const r of db.all(store)) { const k = r[field]; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
});
export const S = k => { const v = db.setting(k); return v === undefined ? DEFAULTS[k] : v; };
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.createdAt || '') < (b.createdAt || '') ? -1 : 1);
export const flockLabel = f => (f ? `${f.code ? f.code + ' · ' : ''}${f.name}` : '—');
export const flocks = () => memo('flocks', () => db.all('flocks').sort((a, b) => (a.startDate < b.startDate ? 1 : -1)));
export const activeFlocks = () => memo('activeFlocks', () => flocks().filter(f => f.status !== 'closed' && stateNow(f).count > 0));

// ————— حالة المجموعة (العدد من سجل الحركات) —————
export function flockState(f, asOf = todayStr()) {
  const evs = (by('flockEvents', 'flockId').get(f.id) || []).filter(e => e.date <= asOf).sort(byDate);
  let count = num(f.initialCount), m = num(f.initialMales), fe = num(f.initialFemales);
  const t = { deaths: 0, sold: 0, culled: 0, added: 0, tin: 0, tout: 0, soldRevenue: 0 };
  for (const e of evs) {
    const q = num(e.qty), mq = num(e.maleQty), fq = num(e.femaleQty);
    switch (e.type) {
      case 'death': count -= q; t.deaths += q; m -= mq; fe -= fq; break;
      case 'cull': count -= q; t.culled += q; m -= mq; fe -= fq; break;
      case 'sale': count -= q; t.sold += q; t.soldRevenue += num(e.total); m -= mq; fe -= fq; break;
      case 'purchase': count += q; t.added += q; m += mq; fe += fq; break;
      case 'transfer_in': count += q; t.tin += q; m += mq; fe += fq; break;
      case 'transfer_out': count -= q; t.tout += q; m -= mq; fe -= fq; break;
      case 'adjust': count += q; m += mq; fe += fq; break;
      case 'sexing': m = mq; fe = fq; break;
    }
  }
  count = Math.max(0, count); m = Math.max(0, m); fe = Math.max(0, fe);
  const intake = num(f.initialCount) + t.added + t.tin;
  return { count, males: m, females: fe, unknown: Math.max(0, count - m - fe), ...t, intake, mortality: intake > 0 ? (t.deaths / intake) * 100 : 0 };
}
export const stateNow = f => memo('st:' + f.id, () => flockState(f));
export const flockAge = (f, asOf = todayStr()) => Math.max(0, diffDays(f.startDate, asOf)) + num(f.ageAtStart);
export function stageOf(f, asOf = todayStr()) {
  if (f.stageOverride) return f.stageOverride;
  const a = flockAge(f, asOf);
  return a < S('stageChickDays') ? 'chick' : a < S('stageAdultDays') ? 'grower' : 'adult';
}
export const stageName = f => STAGE[stageOf(f)];

// السلسلة الزمنية للأعداد (لحساب أيام الطيور)
function timeline(f) {
  return memo('tl:' + f.id, () => {
    const pts = [[f.startDate, num(f.initialCount)]]; let c = num(f.initialCount);
    for (const e of (by('flockEvents', 'flockId').get(f.id) || []).slice().sort(byDate)) {
      const q = num(e.qty);
      if (['death', 'cull', 'sale', 'transfer_out'].includes(e.type)) c -= q; else if (['purchase', 'transfer_in', 'adjust'].includes(e.type)) c += q;
      pts.push([e.date, Math.max(0, c)]);
    }
    return pts;
  });
}
export function countOn(f, d) {
  if (d < f.startDate) return 0; let c = 0;
  for (const [pd, pc] of timeline(f)) { if (pd <= d) c = pc; else break; }
  return c;
}
export function birdDays(f, from, to) {
  const start = from > f.startDate ? from : f.startDate; if (start > to) return 0;
  return memo(`bd:${f.id}:${start}:${to}`, () => {
    let total = 0; const n = diffDays(start, to);
    for (let i = 0; i <= n; i++) total += countOn(f, addDays(start, i));
    return total;
  });
}

// ————— إجماليات المزرعة —————
export function farmTotals() {
  return memo('farmTotals', () => {
    const today = todayStr(); const t = { total: 0, chicks: 0, growers: 0, adultHens: 0, roosters: 0, layers: 0, activeFlocks: 0 };
    for (const f of flocks()) {
      if (f.status === 'closed') continue; const s = stateNow(f); if (s.count <= 0) continue;
      t.activeFlocks++; t.total += s.count; const st = stageOf(f);
      if (st === 'chick') t.chicks += s.count; else if (st === 'grower') t.growers += s.count;
      else {
        t.roosters += s.males; t.adultHens += s.count - s.males;
        const since = addDays(today, -14);
        if ((by('eggLogs', 'flockId').get(f.id) || []).some(l => l.date >= since)) t.layers += s.count - s.males;
      }
    }
    const solo = db.all('roosters').filter(r => !r.flockId && r.status !== 'gone').length;
    t.roosters += solo; t.total += solo; t.soloRoosters = solo;
    const evs = db.all('flockEvents').filter(e => e.type === 'death');
    t.deathsTotal = sum(evs, e => e.qty); t.deaths30 = sum(evs.filter(e => e.date >= addDays(today, -30)), e => e.qty);
    t.eggsToday = sum(db.all('eggLogs').filter(l => l.date === today), eggTotal);
    t.eggsLoggedToday = db.all('eggLogs').some(l => l.date === today);
    t.eggsInIncubators = sum(db.all('cycles').filter(c => c.status === 'incubating'), c => cycleInfo(c).current);
    t.feedStock = sum(db.all('inventory').filter(i => i.category === 'feed'), i => itemStock(i.id));
    return t;
  });
}

// ————— الأوزان —————
export const weightsOf = id => (by('weights', 'flockId').get(id) || []).slice().sort(byDate);
export const stdFor = f => {
  const key = f.standardKey || (f.type === 'layer' ? 'layer' : f.type === 'broiler' ? 'broiler' : 'dual');
  return db.all('standards').find(s => s.key === key) || null;
};
export function refWeight(f, age) {
  const s = stdFor(f); if (!s || !s.points?.length) return null;
  const p = s.points.slice().sort((a, b) => a[0] - b[0]);
  if (age < p[0][0] || age > p[p.length - 1][0]) return null;
  for (let i = 1; i < p.length; i++) if (age <= p[i][0]) { const [d0, w0] = p[i - 1], [d1, w1] = p[i]; return w0 + ((w1 - w0) * (age - d0)) / (d1 - d0 || 1); }
  return p[p.length - 1][1];
}
export function weightInfo(f) {
  const ws = weightsOf(f.id); if (!ws.length) return null;
  const last = ws[ws.length - 1], prev = ws[ws.length - 2];
  const age = flockAge(f, last.date); const ref = refWeight(f, age);
  const pr = ref ? (num(last.avgWeight) / ref) * 100 : null;
  const adgRecent = prev ? (num(last.avgWeight) - num(prev.avgWeight)) / Math.max(1, diffDays(prev.date, last.date)) : null;
  const adgTotal = num(f.initialWeight) > 0 ? (num(last.avgWeight) - num(f.initialWeight)) / Math.max(1, diffDays(f.startDate, last.date)) : null;
  const lag = pr != null && pr < 100 - S('weightLagPct');
  const drop = !!prev && stageOf(f) !== 'adult' && num(last.avgWeight) < num(prev.avgWeight) * 0.99;
  return { last, prev, age, ref, pr, adgRecent, adgTotal, lag, drop };
}

// ————— المخزون —————
export const itemStock = id => sum(by('moves', 'itemId').get(id) || [], m => (m.dir === 'in' ? 1 : -1) * num(m.qty));
function avgCostAt(itemId, date) {
  const ins = memo('ins:' + itemId, () => (by('moves', 'itemId').get(itemId) || []).filter(m => m.dir === 'in' && num(m.unitPrice) > 0).sort(byDate));
  let q = 0, c = 0;
  for (const m of ins) if (m.date <= date) { q += num(m.qty); c += num(m.qty) * num(m.unitPrice); }
  if (!q) for (const m of ins) { q += num(m.qty); c += num(m.qty) * num(m.unitPrice); }
  return q ? c / q : 0;
}
export const moveCost = m => (m.dir === 'out' ? num(m.qty) * avgCostAt(m.itemId, m.date) : num(m.qty) * num(m.unitPrice));
export function consumption(flockId, from, to) {
  const g = { feed: 0, supplement: 0, meds: 0, other: 0 }, kg = { feed: 0 }; const rows = new Map();
  for (const m of by('moves', 'flockId').get(flockId) || []) {
    if (m.dir !== 'out' || m.date < from || m.date > to) continue;
    const it = db.get('inventory', m.itemId); if (!it) continue; const c = moveCost(m);
    const grp = it.category === 'feed' ? 'feed' : it.category === 'supplement' ? 'supplement' : ['medicine', 'vaccine'].includes(it.category) ? 'meds' : 'other';
    g[grp] += c; if (grp === 'feed') kg.feed += num(m.qty);
    const r = rows.get(it.id) || { item: it, qty: 0, cost: 0 }; r.qty += num(m.qty); r.cost += c; rows.set(it.id, r);
  }
  return { cost: g, feedKg: kg.feed, rows: [...rows.values()], total: g.feed + g.supplement + g.meds + g.other };
}
export function feedPerBirdG(f, from, to) {
  const c = consumption(f.id, from, to); const bd = birdDays(f, from, to);
  return bd > 0 ? (c.feedKg * 1000) / bd : null;
}
export function expectedFeed(f, age) {
  const [b1, b2] = (S('feedStages')[f.type] || S('feedStages').other);
  return age < b1 ? 'بادئ' : age < b2 ? 'نامي' : f.type === 'broiler' ? 'ناهي' : 'بياض';
}

// ————— البيض —————
export const eggTotal = l => num(l.good) + num(l.broken) + num(l.dirty);
export const eggRate = l => ratio(eggTotal(l), num(l.hens));
export function eggStats(from, to, flockId) {
  const logs = db.all('eggLogs').filter(l => l.date >= from && l.date <= to && (!flockId || l.flockId === flockId));
  const days = new Set(logs.map(l => l.date)).size; const total = sum(logs, eggTotal);
  return {
    logs, days, total, good: sum(logs, l => l.good), broken: sum(logs, l => l.broken), dirty: sum(logs, l => l.dirty), hatching: sum(logs, l => l.hatching),
    sold: sum(logs, l => l.sold), home: sum(logs, l => l.home), revenue: sum(logs, l => num(l.sold) * num(l.unitPrice)),
    avgDaily: days ? total / days : 0, rate: ratio(total, sum(logs, l => l.hens))
  };
}

// ————— الفقاسات —————
export function cycleInfo(c) {
  const cands = by('candlings', 'cycleId').get(c.id) || [];
  const infertile = sum(cands, x => x.infertile), dead = sum(cands, x => x.earlyDead), eggs = num(c.eggCount);
  const days = c.setDate ? diffDays(c.setDate, todayStr()) : null;
  const expected = c.expectedHatch || (c.setDate ? addDays(c.setDate, num(c.incubationDays, 21)) : null);
  const lockdown = expected ? addDays(expected, -num(c.lockdownBefore, S('lockdownBeforeHatch'))) : null;
  const fertile = cands.length ? eggs - infertile : null;
  const hatched = c.status === 'hatched' ? num(c.hatchedCount) : null;
  return {
    cands, infertile, dead, eggs, days, expected, lockdown, fertile, hatched,
    current: c.status === 'incubating' ? Math.max(0, eggs - infertile - dead) : 0,
    hatchRate: hatched != null ? ratio(hatched, eggs) : null,
    hatchOfFertile: hatched != null && fertile ? ratio(hatched, fertile) : null,
    unhatched: hatched != null ? eggs - hatched : null
  };
}

// ————— المالية —————
const ALLTIME = ['0000-01-01', '9999-12-31'];
export const txIn = (from, to) => db.all('transactions').filter(t => t.date >= from && t.date <= to);
// إهلاك أصل واحد (قسط يومي ثابت على العمر الافتراضي) ولا يتجاوز تاريخ اليوم
export function assetDep(t, from, to) {
  const days = Math.max(1, Math.round(num(t.usefulLifeMonths, 36) * 30.4375)); const end = addDays(t.date, days - 1); const cap = todayStr();
  const a = t.date > from ? t.date : from, b = [end, to, cap].reduce((m, x) => (x < m ? x : m)); if (b < a) return 0;
  return (num(t.amount) / days) * (diffDays(a, b) + 1);
}
export function depreciation(from, to) { return sum(db.all('transactions').filter(t => t.isAsset && t.type === 'expense'), t => assetDep(t, from, to)); }
export function financeSummary(from = ALLTIME[0], to = ALLTIME[1], flockId = null) {
  const list = txIn(from, to).filter(t => !flockId || t.flockId === flockId);
  const incomeBy = {}, expBy = {}; let income = 0, opExp = 0, assetBuy = 0;
  for (const t of list) {
    const a = num(t.amount);
    if (t.type === 'income') { income += a; incomeBy[t.category] = (incomeBy[t.category] || 0) + a; }
    else if (t.isAsset) assetBuy += a;
    else { opExp += a; expBy[t.category] = (expBy[t.category] || 0) + a; }
  }
  const dep = flockId ? 0 : depreciation(from > '1900' ? from : '1900-01-01', to < '2999' ? to : '2999-12-31');
  return { income, opExp, assetBuy, net: income - opExp, dep, netAfterDep: income - opExp - dep, incomeBy, expBy };
}
// تكلفة المجموعة على أساس الاستهلاك + حصتها من المصروفات العامة
export function flockCost(f, from = f.startDate, to = todayStr(), opts = {}) {
  const c = consumption(f.id, from, to);
  const direct = sum(txIn(from, to).filter(t => t.type === 'expense' && !t.isAsset && t.flockId === f.id && !t.stockPurchase && !(opts.noChicks && t.category === 'chicks')), t => t.amount);
  let overhead = 0;
  if (S('allocateOverhead')) {
    const pool = sum(txIn(from, to).filter(t => t.type === 'expense' && !t.isAsset && !t.flockId && !t.stockPurchase), t => t.amount);
    if (pool > 0) {
      const mine = birdDays(f, from, to); const totalBD = sum(flocks(), x => birdDays(x, from, to));
      overhead = totalBD > 0 ? (pool * mine) / totalBD : 0;
    }
  }
  const total = c.total + direct + overhead;
  return { feed: c.cost.feed, supplement: c.cost.supplement, meds: c.cost.meds, other: c.cost.other, direct, overhead, total, feedKg: c.feedKg };
}
export const flockRevenue = (f, from = '0000-01-01', to = '9999-12-31') => sum(txIn(from, to).filter(t => t.type === 'income' && t.flockId === f.id), t => t.amount);
export function flockEconomics(f) {
  const s = stateNow(f); const cost = flockCost(f); const rev = flockRevenue(f);
  return { cost, rev, profit: rev - cost.total, perBirdIntake: s.intake ? cost.total / s.intake : null, perBirdAlive: s.count ? cost.total / s.count : null };
}
export function eggCost(from, to) {
  const ids = new Set(db.all('eggLogs').filter(l => l.date >= from && l.date <= to).map(l => l.flockId));
  const fl = [...ids].map(i => db.get('flocks', i)).filter(Boolean);
  const cost = sum(fl, f => flockCost(f, from > f.startDate ? from : f.startDate, to, { noChicks: true }).total);
  const eggs = eggStats(from, to).total;
  return { cost, eggs, perEgg: eggs > 0 ? cost / eggs : null, flocks: fl.length };
}
export function monthlySeries(n = 6) {
  const now = todayStr().slice(0, 7); const keys = []; for (let i = n - 1; i >= 0; i--) keys.push(addMonths(now + '-01', -i).slice(0, 7));
  return keys.map(k => { const s = financeSummary(k + '-01', lastDayOfMonth(k)); return { key: k, label: monthLabel(k), income: s.income, exp: s.opExp }; });
}
export function birdsSeries(weeks = 12) {
  const out = []; const today = todayStr();
  for (let i = weeks - 1; i >= 0; i--) { const d = addDays(today, -i * 7); out.push({ d, v: sum(flocks(), f => countOn(f, d)) }); }
  return out;
}
export function eggsSeries(days = 30) {
  const today = todayStr(); const m = new Map();
  for (const l of db.all('eggLogs')) m.set(l.date, (m.get(l.date) || 0) + eggTotal(l));
  const out = []; for (let i = days - 1; i >= 0; i--) { const d = addDays(today, -i); out.push({ d, v: m.get(d) || 0 }); } return out;
}

// ————— التنبيهات —————
export function computeAlerts() {
  const today = todayStr(); const on = { ...DEFAULTS.alertsOn, ...(S('alertsOn') || {}) }; const A = [];
  const add = a => A.push(a);
  const fname = id => flockLabel(db.get('flocks', id));
  if (on.vacc) for (const v of db.all('vaccinations')) {
    if (v.status === 'done') continue; const f = db.get('flocks', v.flockId); if (!f || f.status === 'closed') continue;
    const d = diffDays(today, v.plannedDate);
    if (d < 0) add({ id: `vacc:${v.id}`, level: 'danger', icon: '💉', title: `تحصين متأخر: ${v.name}`, detail: `${fname(v.flockId)} — كان مقرراً ${fmtDate(v.plannedDate)} (متأخر ${-d} يوم)`, link: '#/vacc' });
    else if (d <= num(S('vaccineAlertDays'))) add({ id: `vacc:${v.id}`, level: 'warn', icon: '💉', title: `تحصين قادم: ${v.name}`, detail: `${fname(v.flockId)} — ${d === 0 ? 'اليوم' : 'بعد ' + d + ' يوم'} (${fmtDate(v.plannedDate)})`, link: '#/vacc' });
  }
  if (on.treatment) for (const t of db.all('treatments')) {
    const h = db.get('health', t.healthId); if (!h) continue;
    if (t.startDate <= today && (!t.endDate || t.endDate >= today)) add({ id: `trt:${t.id}`, level: 'info', icon: '💊', title: `علاج جارٍ: ${t.drug}`, detail: `${fname(h.flockId)}${t.endDate ? ' — ينتهي ' + fmtDate(t.endDate) : ''}${t.dose ? ' — الجرعة: ' + t.dose : ''}`, link: '#/health' });
    else if (t.endDate && t.endDate < today && h.status === 'active' && diffDays(t.endDate, today) <= 7) add({ id: `trtend:${t.id}`, level: 'warn', icon: '🩺', title: `انتهى العلاج — تحقق من الشفاء`, detail: `${fname(h.flockId)} — ${t.drug}`, link: '#/health' });
  }
  for (const c of db.all('cycles')) {
    if (c.status !== 'incubating' || !c.setDate) continue; const ci = cycleInfo(c); const tag = `دورة #${c.number || ''}`;
    if (on.hatch && ci.expected) {
      const d = diffDays(today, ci.expected);
      if (d < 0) add({ id: `hatch:${c.id}`, level: 'danger', icon: '🐣', title: `${tag}: تجاوزت موعد الفقس`, detail: `كان متوقعاً ${fmtDate(ci.expected)} — سجّل النتيجة`, link: '#/incubation' });
      else if (d <= num(S('hatchAlertDays'))) add({ id: `hatch:${c.id}`, level: 'warn', icon: '🐣', title: `${tag}: الفقس ${d === 0 ? 'اليوم' : 'بعد ' + d + ' يوم'}`, detail: `الموعد المتوقع ${fmtDate(ci.expected)}`, link: '#/incubation' });
      if (ci.lockdown && today >= ci.lockdown && today < ci.expected) add({ id: `lock:${c.id}`, level: 'warn', icon: '🧺', title: `${tag}: انقل البيض إلى سلة الفقس`, detail: `توقف عن التقليب وارفع الرطوبة — الفقس ${fmtDate(ci.expected)}`, link: '#/incubation' });
    }
    if (on.candling) (S('candlingDays') || []).forEach((dd, i) => {
      const due = addDays(c.setDate, dd);
      if (ci.cands.length <= i && today >= due && today < (ci.expected || '9999')) add({ id: `cand:${c.id}:${dd}`, level: 'warn', icon: '🔦', title: `${tag}: موعد فحص البيض (يوم ${dd})`, detail: `الموعد ${fmtDate(due)}`, link: '#/incubation' });
    });
  }
  if (on.feedLow) for (const it of db.all('inventory').filter(i => i.category === 'feed')) {
    const st = itemStock(it.id); const used = sum((by('moves', 'itemId').get(it.id) || []).filter(m => m.dir === 'out' && m.date >= addDays(today, -14)), m => m.qty) / 14;
    const left = used > 0 ? st / used : null;
    if ((num(it.minStock) > 0 && st <= num(it.minStock)) || (left != null && left <= num(S('lowStockDays'))))
      add({ id: `low:${it.id}`, level: st <= 0 ? 'danger' : 'warn', icon: '🌾', title: `مخزون منخفض: ${it.name}`, detail: `المتبقي ${fmt(st, 1)} ${it.unit || 'كجم'}${left != null ? ' — يكفي ≈ ' + fmt(left, 0) + ' يوم' : ''}`, link: '#/inventory' });
  }
  for (const f of activeFlocks()) {
    const age = flockAge(f); const s = stateNow(f);
    if (on.feedChange) {
      const [b1, b2] = S('feedStages')[f.type] || S('feedStages').other; const exp = expectedFeed(f, age);
      const next = [b1, b2].find(b => b > age); const lastFeed = (by('moves', 'flockId').get(f.id) || []).filter(m => m.dir === 'out' && db.get('inventory', m.itemId)?.category === 'feed').sort(byDate).pop();
      const lastType = lastFeed ? db.get('inventory', lastFeed.itemId).feedType : null; const norm = x => (x === 'تسمين' ? 'ناهي' : x);
      if (lastType && lastType !== 'أخرى' && norm(lastType) !== exp) add({ id: `feedchg:${f.id}:${exp}`, level: 'warn', icon: '🔄', title: `حان تغيير العلف إلى «${exp}»`, detail: `${fname(f.id)} — العمر ${age} يوم، وآخر علف مسجّل: ${lastType}`, link: `#/flock/${f.id}` });
      else if (next && next - age <= 3 && next - age > 0) add({ id: `feedsoon:${f.id}:${next}`, level: 'info', icon: '🔄', title: `قرب تغيير نوع العلف بعد ${next - age} يوم`, detail: `${fname(f.id)} — العلف المناسب بعدها: ${expectedFeed(f, next)}`, link: `#/flock/${f.id}` });
    }
    if (on.mortality) {
      const d7 = sum((by('flockEvents', 'flockId').get(f.id) || []).filter(e => e.type === 'death' && e.date >= addDays(today, -7)), e => e.qty);
      const r7 = ratio(d7, s.count + d7);
      if (r7 != null && d7 > 0 && r7 > num(S('mortalityWeekPct'))) add({ id: `mort7:${f.id}:${today.slice(0, 7)}`, level: 'danger', icon: '⚠️', title: `ارتفاع النفوق (${fmt(r7, 1)}% خلال 7 أيام)`, detail: `${fname(f.id)} — ${d7} طائر`, link: `#/flock/${f.id}` });
      else if (s.mortality > num(S('mortalityTotalPct'))) add({ id: `mortT:${f.id}`, level: 'warn', icon: '⚠️', title: `نسبة النفوق الكلية ${fmt(s.mortality, 1)}%`, detail: fname(f.id), link: `#/flock/${f.id}` });
    }
    if (on.weight) {
      const w = weightInfo(f);
      if (w && w.last.date >= addDays(today, -21)) {
        if (w.lag) add({ id: `wlag:${f.id}:${w.last.date}`, level: 'warn', icon: '⚖️', title: `تأخر في النمو (${fmt(w.pr, 0)}% من المرجع)`, detail: `${fname(f.id)} — ${fmt(w.last.avgWeight, 0)} غ بعمر ${w.age} يوم مقابل ≈ ${fmt(w.ref, 0)} غ`, link: `#/flock/${f.id}` });
        else if (w.drop) add({ id: `wdrop:${f.id}:${w.last.date}`, level: 'warn', icon: '⚖️', title: 'تراجع في متوسط الوزن', detail: `${fname(f.id)} — من ${fmt(w.prev.avgWeight, 0)} إلى ${fmt(w.last.avgWeight, 0)} غ`, link: `#/flock/${f.id}` });
      }
    }
    if (on.eggDrop) {
      const logs = by('eggLogs', 'flockId').get(f.id) || [];
      const a = logs.filter(l => l.date > addDays(today, -7)), b = logs.filter(l => l.date <= addDays(today, -7) && l.date > addDays(today, -14));
      if (a.length >= 3 && b.length >= 3) {
        const ma = sum(a, eggTotal) / a.length, mb = sum(b, eggTotal) / b.length;
        if (mb > 0 && (mb - ma) / mb * 100 >= num(S('eggDropPct'))) add({ id: `egg:${f.id}:${today.slice(0, 7)}`, level: 'warn', icon: '🥚', title: `انخفاض إنتاج البيض ${fmt((mb - ma) / mb * 100, 0)}%`, detail: `${fname(f.id)} — من ${fmt(mb, 1)} إلى ${fmt(ma, 1)} بيضة/يوم`, link: '#/eggs' });
      }
    }
  }
  if (on.reminders) for (const r of db.all('reminders')) {
    if (r.done) continue; const d = diffDays(today, r.date);
    if (d <= 1) add({ id: `rem:${r.id}:${r.date}`, level: d < 0 ? 'danger' : 'warn', icon: '⏰', title: r.title, detail: `${d < 0 ? 'متأخر منذ ' + fmtDate(r.date) : d === 0 ? 'اليوم' : 'غداً'}${r.flockId ? ' — ' + fname(r.flockId) : ''}`, link: '#/alerts' });
  }
  if (on.backup && db.all('flocks').length) {
    const lb = S('lastBackup'); const d = lb ? diffDays(lb.slice(0, 10), today) : null;
    if (d == null || d >= 14) add({ id: 'backup', level: 'info', icon: '💾', title: d == null ? 'لم تأخذ نسخة احتياطية بعد' : `آخر نسخة احتياطية قبل ${d} يوم`, detail: 'احفظ نسخة من بياناتك (الإعدادات ← النسخ الاحتياطي)', link: '#/settings' });
  }
  const snoozed = new Map(db.all('alertStates').map(a => [a.id, a.snoozeUntil]));
  const rank = { danger: 0, warn: 1, info: 2 };
  return A.filter(a => !(snoozed.get(a.id) > today)).sort((a, b) => rank[a.level] - rank[b.level]);
}
