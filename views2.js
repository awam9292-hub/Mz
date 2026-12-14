// شاشات: المخزون والتغذية، الصحة، التحصينات، البيض، الديوك والتزاوج، التفريخ
import * as db from './db.js';
import * as C from './calc.js';
import { esc, fmt, fmtDate, fmtPct, money, todayStr, addDays, addMonths, diffDays, num, sum, monthKey, monthLabel, MONTHS, uniq } from './util.js';
import { ACTS, tabsBar, tabVal, tile, rowItem, section, empty, chip, editBtns, addBtn, table, photoStrip, toast, canWrite } from './ui.js';
import { lineChart, barChart, groupedBars, progress } from './charts.js';
import { ITEM_CATS, EVENT_LABEL, SPECIES } from './defaults.js';
import { DISEASES, DISCLAIMER } from './data.js';
import { healthCard, vaccRow, eggRow, flockRow } from './views.js';
import { flockFromCycle, editRecord } from './entities.js';

const fl = id => C.flockLabel(db.get('flocks', id));

// ————— المخزون والتغذية —————
const inventory = {
  title: 'التغذية والمخزون',
  render() {
    const tab = tabVal('inv', 'stock'); const bar = tabsBar('inv', [['stock', 'المخزون'], ['moves', 'الحركات'], ['use', 'الاستهلاك'], ['water', 'المياه'], ['sup', 'الموردون']], 'stock');
    return bar + INV[tab]();
  }
};
const INV = {
  stock() {
    const items = db.all('inventory').sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, 'ar'));
    const val = sum(items, i => C.itemStock(i.id) * 0 + 0);
    const feedTotal = sum(items.filter(i => i.category === 'feed'), i => C.itemStock(i.id));
    const today = todayStr(); const used14 = sum(db.all('moves').filter(m => m.dir === 'out' && m.date >= addDays(today, -13) && db.get('inventory', m.itemId)?.category === 'feed'), m => m.qty) / 14;
    return `<div class="grid g3"><div class="tile good"><div class="tv">${fmt(feedTotal, 1)}</div><div class="tl">أعلاف متوفرة (كجم)</div></div><div class="tile"><div class="tv">${fmt(used14, 1)}</div><div class="tl">استهلاك يومي (كجم)</div></div><div class="tile ${used14 > 0 && feedTotal / used14 < num(C.S('lowStockDays')) ? 'warn' : ''}"><div class="tv">${used14 > 0 ? fmt(feedTotal / used14, 0) : '—'}</div><div class="tl">يكفي (يوم)</div></div></div>
    <div class="row" style="margin:10px 0"><button class="btn small" data-add="inventory">＋ صنف جديد</button><button class="btn small ghost" data-add="moves" data-preset='{"dir":"in"}'>🛒 شراء</button><button class="btn small ghost" data-add="moves" data-preset='{"dir":"out","reason":"consumption"}'>⬇️ صرف</button></div>
    ${Object.entries(ITEM_CATS).map(([cat, label]) => { const list = items.filter(i => i.category === cat); if (!list.length) return ''; return section(label, list.map(i => { const st = C.itemStock(i.id); const low = num(i.minStock) > 0 && st <= num(i.minStock); return rowItem({ icon: { feed: '🌾', supplement: '🧂', medicine: '💊', vaccine: '💉', equipment: '🧰', other: '📦' }[cat], title: esc(i.name) + (i.feedType ? ' ' + chip(i.feedType) : '') + (low ? ' ' + chip('منخفض', 'bad') : ''), sub: esc(i.manufacturer || ''), value: `${fmt(st, 2)}`, vsub: esc(i.unit || ''), actions: `<button class="ib" data-add="moves" data-preset='${esc(JSON.stringify({ dir: 'in', itemId: i.id }))}'>🛒</button><button class="ib" data-add="moves" data-preset='${esc(JSON.stringify({ dir: 'out', itemId: i.id, reason: 'consumption' }))}'>⬇️</button>${editBtns('inventory', i.id)}` }); }).join('')); }).join('') || empty('لا أصناف في المخزون. ابدأ بإضافة صنف (علف، دواء، معدّة…) ثم سجّل شراءه.', `<button class="btn" data-add="inventory">＋ إضافة صنف</button>`)}`;
  },
  moves() {
    const q = (tabVal('mvq', '') || '').trim(); let ms = db.all('moves').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || '') > (a.createdAt || '') ? 1 : -1));
    if (q) ms = ms.filter(m => (db.get('inventory', m.itemId)?.name || '').includes(q));
    return `<input class="search" placeholder="بحث باسم الصنف…" value="${esc(q)}" data-act="filter" data-arg="mvq">` + section('📒 سجل حركة المخزون (دخول وخروج)', ms.slice(0, 120).map(m => { const it = db.get('inventory', m.itemId); const inn = m.dir === 'in'; return rowItem({ icon: inn ? '⬆️' : '⬇️', title: esc(it?.name || '—'), sub: `${fmtDate(m.date)} · ${inn ? 'شراء' + (m.supplierId ? ' من ' + esc(db.get('suppliers', m.supplierId)?.name || '') : '') + (num(m.unitPrice) ? ' · ' + fmt(m.unitPrice, 2) + '/وحدة' : '') : 'صرف' + (m.flockId ? ' إلى ' + esc(fl(m.flockId)) : '')}${m.note ? ' · ' + esc(m.note) : ''}`, value: `<span style="color:${inn ? 'var(--g2)' : 'var(--red)'}">${inn ? '+' : '−'}${fmt(m.qty, 2)}</span>`, actions: m.refType ? `<button class="ib" data-del="moves:${m.id}">🗑️</button>` : editBtns('moves', m.id) }); }).join('') || empty('لا حركات'));
  },
  use() {
    const to = todayStr(); const from = addDays(to, -29); const rows = C.activeFlocks().map(f => { const c = C.consumption(f.id, from > f.startDate ? from : f.startDate, to); const gpb = C.feedPerBirdG(f, from > f.startDate ? from : f.startDate, to); const all = C.consumption(f.id, f.startDate, to); return [esc(C.flockLabel(f)), fmt(c.feedKg, 1), gpb != null ? fmt(gpb, 0) : '—', money(all.cost.feed), money(all.cost.supplement)]; });
    const days = []; for (let i = 13; i >= 0; i--) { const d = addDays(to, -i); days.push({ d, v: sum(db.all('moves').filter(m => m.dir === 'out' && m.date === d && db.get('inventory', m.itemId)?.category === 'feed'), m => m.qty) }); }
    return section('🌾 استهلاك العلف لكل مجموعة (آخر 30 يوماً)', rows.length ? table(['المجموعة', 'كجم', 'غ/طائر/يوم', 'تكلفة العلف (كلي)', 'إضافات (كلي)'], rows) : empty('لا مجموعات نشطة')) + section('الاستهلاك اليومي للعلف (14 يوماً)', barChart({ labels: days.map(x => x.d.slice(8)), values: days.map(x => x.v), color: '#7a5230' }));
  },
  water() {
    const wl = db.all('waterLogs').sort((a, b) => (a.date < b.date ? 1 : -1)); const days = []; const to = todayStr(); for (let i = 13; i >= 0; i--) { const d = addDays(to, -i); days.push({ d, v: sum(wl.filter(x => x.date === d), x => x.liters) }); }
    return section('💧 استهلاك المياه', barChart({ labels: days.map(x => x.d.slice(8)), values: days.map(x => x.v), color: '#2d6a8f' }), addBtn('waterLogs')) + section('السجل', wl.slice(0, 60).map(x => rowItem({ icon: '💧', title: `${fmt(x.liters, 1)} لتر — ${esc(fl(x.flockId))}`, sub: fmtDate(x.date) + (x.note ? ' · ' + esc(x.note) : ''), actions: editBtns('waterLogs', x.id) })).join('') || empty('لا سجلات'));
  },
  sup() {
    const sups = db.all('suppliers'); return section('🚚 الموردون', sups.map(s => { const ms = db.all('moves').filter(m => m.supplierId === s.id && m.dir === 'in'); const tx = db.all('transactions').filter(t => t.supplierId === s.id && t.type === 'expense'); return rowItem({ icon: '🚚', title: esc(s.name), sub: `${esc(s.phone || '')} ${s.address ? '· ' + esc(s.address) : ''}`, value: money(sum(tx, t => t.amount), 0), vsub: `${tx.length} عملية`, actions: editBtns('suppliers', s.id) }); }).join('') || empty('لا موردين'), addBtn('suppliers'));
  }
};

// ————— الصحة —————
const health = {
  title: 'الصحة والأمراض',
  render() {
    const tab = tabVal('hl', 'active'); const bar = tabsBar('hl', [['active', 'قيد المتابعة'], ['all', 'كل الحالات'], ['mort', 'النفوق'], ['book', 'الموسوعة']], 'active');
    const hs = db.all('health').sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
    const top = `<div class="row" style="margin-bottom:8px"><button class="btn small" data-add="health">＋ تسجيل حالة مرضية</button></div>`;
    if (tab === 'book') return bar + encBody();
    if (tab === 'mort') {
      const ds = db.all('flockEvents').filter(e => e.type === 'death').sort((a, b) => (a.date < b.date ? 1 : -1)); const causes = {}; ds.forEach(e => { const c = e.cause || 'غير محدد'; causes[c] = (causes[c] || 0) + num(e.qty); });
      const rows = C.flocks().filter(f => C.stateNow(f).deaths > 0).map(f => { const s = C.stateNow(f); return [esc(C.flockLabel(f)), fmt(s.intake), fmt(s.deaths), fmtPct(s.mortality)]; });
      return bar + section('☠️ نسبة النفوق لكل مجموعة', rows.length ? table(['المجموعة', 'إجمالي الطيور', 'النافق', 'النسبة'], rows) : empty('لا نفوق مسجَّل 👍')) + section('أسباب النفوق', Object.entries(causes).sort((a, b) => b[1] - a[1]).map(([c, n]) => `<div class="kv"><span>${esc(c)}</span><b>${n}</b></div>`).join('') || empty('—')) + section('سجل النفوق', ds.slice(0, 60).map(e => rowItem({ icon: '💀', title: `${e.qty} — ${esc(fl(e.flockId))}`, sub: `${fmtDate(e.date)}${e.cause ? ' · ' + esc(e.cause) : ''}`, actions: `<button class="ib" data-event="${e.flockId}:death:${e.id}">✏️</button><button class="ib" data-del="flockEvents:${e.id}">🗑️</button>` })).join('') || empty('—'), `<button class="btn small" data-act="deathNew">＋ تسجيل نفوق</button>`);
    }
    const list = tab === 'active' ? hs.filter(h => h.status === 'active') : hs;
    return bar + top + (list.map(healthCard).join('') || empty('لا حالات صحية 👍'));
  }
};
ACTS.deathNew = () => ACTS.pickEvent('death');

function encBody() {
  const q = (tabVal('encq', '') || '').trim();
  const list = DISEASES.filter(d => !q || (d.name + d.signs + d.kind).includes(q));
  return `<div class="disclaimer">⚠️ ${DISCLAIMER}</div><input class="search" placeholder="ابحث عن مرض أو عَرَض…" value="${esc(q)}" data-act="filter" data-arg="encq">` +
    list.map(d => `<details class="dz"><summary>${esc(d.name)} ${chip(d.kind, 'blue')}</summary><p><b>الأعراض:</b> ${esc(d.signs)}</p><p><b>الوقاية:</b> ${esc(d.prevention)}</p>${d.note ? `<p><b>ملاحظة:</b> ${esc(d.note)}</p>` : ''}</details>`).join('') || empty('لا نتائج');
}
const encyclopedia = { title: 'موسوعة الأمراض', render: () => encBody() };

// ————— التحصينات —————
const vacc = {
  title: 'التحصينات',
  render() {
    const tab = tabVal('vc', 'up'); const bar = tabsBar('vc', [['up', 'القادمة'], ['done', 'المنفذة'], ['tpl', 'قالب الجدول']], 'up'); const today = todayStr();
    const act = db.all('vaccinations').filter(v => db.get('flocks', v.flockId));
    if (tab === 'tpl') {
      const t = db.all('vaccSchedule').sort((a, b) => num(a.ageDays) - num(b.ageDays));
      return bar + `<div class="disclaimer">⚠️ هذا القالب استرشادي عام فقط. عدّله وفق سلالتك ومنطقتك وتوصيات الطبيب البيطري ونشرة كل لقاح.</div>` + section('📋 جدول التحصينات القياسي', t.map(s => rowItem({ icon: '💉', title: esc(s.name), sub: `${esc(s.route || '')} · ${esc(s.doseNote || '')}`, value: `${s.ageDays} يوم`, actions: editBtns('vaccSchedule', s.id) })).join('') || empty('القالب فارغ'), addBtn('vaccSchedule')) + `<div class="card"><b>تطبيق القالب على مجموعة</b><div class="small muted">يُنشئ مواعيد حسب عمر المجموعة (دون تكرار الموجود).</div><div class="row" style="margin-top:8px">${C.activeFlocks().map(f => `<button class="btn small ghost" data-act="genVacc" data-arg="${f.id}">${esc(f.name)}</button>`).join('') || '<span class="muted">لا مجموعات</span>'}</div></div>`;
    }
    const list = tab === 'done' ? act.filter(v => v.status === 'done').sort((a, b) => (a.doneDate < b.doneDate ? 1 : -1)) : act.filter(v => v.status !== 'done').sort((a, b) => (a.plannedDate < b.plannedDate ? -1 : 1));
    return bar + `<div class="row" style="margin-bottom:8px">${addBtn('vaccinations', {}, '＋ تحصين')}</div>` + section(tab === 'done' ? '✅ تحصينات منفذة' : '📅 تحصينات مجدولة', list.map(vaccRow).join('') || empty(tab === 'done' ? 'لا تحصينات منفذة' : 'لا تحصينات مجدولة. أضف مجموعة وسيُنشأ الجدول تلقائياً، أو أضف تحصيناً يدوياً.'));
  }
};

// ————— البيض —————
const weekStart = d => { const dow = new Date(d + 'T00:00:00Z').getUTCDay(); return addDays(d, -((dow + 1) % 7)); };
function eggGroups(mode, n) {
  const logs = db.all('eggLogs'); const to = todayStr();
  const keyOf = d => (mode === 'day' ? d : mode === 'week' ? weekStart(d) : monthKey(d)); const keys = [];
  for (let i = n - 1; i >= 0; i--) keys.push(mode === 'day' ? addDays(to, -i) : mode === 'week' ? addDays(weekStart(to), -7 * i) : addMonths(to.slice(0, 7) + '-01', -i).slice(0, 7));
  return keys.map(k => { const ls = logs.filter(l => keyOf(l.date) === k); const days = new Set(ls.map(l => l.date)).size; const t = sum(ls, C.eggTotal); return { k, total: t, avg: days ? t / days : 0, rate: ls.length ? (t / sum(ls, l => l.hens)) * 100 : null }; });
}
const eggs = {
  title: 'إنتاج البيض',
  render() {
    const tab = tabVal('eg', 'log'); const bar = tabsBar('eg', [['log', 'السجل'], ['stats', 'الإحصائيات'], ['cmp', 'المقارنة']], 'log'); const to = todayStr();
    const t = C.eggStats(to, to); const m = C.eggStats(to.slice(0, 7) + '-01', to);
    const head = `<div class="grid g3"><div class="tile ${t.logs.length ? 'good' : 'warn'}"><div class="tv">${fmt(t.total)}</div><div class="tl">بيض اليوم</div></div><div class="tile"><div class="tv">${fmt(m.total)}</div><div class="tl">هذا الشهر</div></div><div class="tile"><div class="tv">${fmtPct(m.rate)}</div><div class="tl">نسبة الإنتاج (الشهر)</div></div></div><div class="row" style="margin:10px 0"><button class="btn" data-add="eggLogs">＋ تسجيل إنتاج اليوم</button></div>`;
    if (tab === 'stats') {
      const mode = tabVal('egm', 'day'); const n = mode === 'day' ? 30 : mode === 'week' ? 12 : 6; const g = eggGroups(mode, n); const lab = k => (mode === 'month' ? MONTHS[+k.slice(5) - 1].slice(0, 4) : k.slice(5).replace('-', '/'));
      const ec = C.eggCost(addDays(to, -29), to); const s30 = C.eggStats(addDays(to, -29), to);
      return bar + head + tabsBar('egm', [['day', 'يومي'], ['week', 'أسبوعي'], ['month', 'شهري']], 'day') + section('📈 تطور الإنتاج', barChart({ labels: g.map(x => lab(x.k)), values: g.map(x => x.total), color: '#e0a526' })) + section('نسبة الإنتاج %', lineChart({ labels: g.map(x => lab(x.k)), series: [{ values: g.map(x => x.rate || 0), color: '#2f6b3a' }], ymax: 100, yFmt: v => fmt(v) + '%' })) +
        section('آخر 30 يوماً', `<div class="kv"><span>إجمالي البيض</span><b>${fmt(s30.total)}</b></div><div class="kv"><span>المتوسط اليومي</span><b>${fmt(s30.avgDaily, 1)}</b></div><div class="kv"><span>سليم / مكسور / متسخ</span><b>${s30.good} / ${s30.broken} / ${s30.dirty}</b></div><div class="kv"><span>للتفريخ / مباع / منزلي</span><b>${s30.hatching} / ${s30.sold} / ${s30.home}</b></div><div class="kv"><span>إيرادات بيع البيض</span><b>${money(s30.revenue)}</b></div><div class="kv"><span>تكلفة إنتاج البيضة</span><b>${ec.perEgg != null ? money(ec.perEgg) : '—'}</b></div>`);
    }
    if (tab === 'cmp') {
      const w = (a, b) => C.eggStats(addDays(to, a), addDays(to, b)); const cur = w(-6, 0), prev = w(-13, -7); const cm = C.eggStats(to.slice(0, 7) + '-01', to); const pmk = addDays(to.slice(0, 7) + '-01', -1); const pm = C.eggStats(pmk.slice(0, 7) + '-01', pmk);
      const d = (a, b) => (b > 0 ? `${a >= b ? '▲' : '▼'} ${fmt(Math.abs(((a - b) / b) * 100), 0)}%` : '—');
      return bar + head + section('مقارنة الأسبوع بالأسبوع السابق', table(['', 'هذا الأسبوع', 'السابق', 'التغيّر'], [['الإجمالي', fmt(cur.total), fmt(prev.total), d(cur.total, prev.total)], ['المتوسط اليومي', fmt(cur.avgDaily, 1), fmt(prev.avgDaily, 1), d(cur.avgDaily, prev.avgDaily)], ['نسبة الإنتاج', fmtPct(cur.rate), fmtPct(prev.rate), '']])) + section('مقارنة الشهر بالسابق', table(['', 'هذا الشهر', 'السابق', 'التغيّر'], [['الإجمالي', fmt(cm.total), fmt(pm.total), d(cm.total, pm.total)], ['المتوسط اليومي', fmt(cm.avgDaily, 1), fmt(pm.avgDaily, 1), d(cm.avgDaily, pm.avgDaily)], ['نسبة الإنتاج', fmtPct(cm.rate), fmtPct(pm.rate), '']])) +
        section('أداء المجموعات (30 يوماً)', table(['المجموعة', 'إجمالي', 'متوسط/يوم', 'النسبة'], uniq(db.all('eggLogs').map(l => l.flockId)).map(id => { const s = C.eggStats(addDays(to, -29), to, id); return [esc(fl(id)), fmt(s.total), fmt(s.avgDaily, 1), fmtPct(s.rate)]; })));
    }
    const logs = db.all('eggLogs').sort((a, b) => (a.date < b.date ? 1 : -1));
    const starts = uniq(logs.map(l => l.flockId)).map(id => { const ls = logs.filter(l => l.flockId === id); const first = ls.reduce((m, l) => (l.date < m ? l.date : m), '9999'); const ex = ls.find(l => l.layStart)?.layStart; return `<div class="kv"><span>بداية وضع البيض — ${esc(fl(id))}</span><b>${fmtDate(ex || first)}</b></div>`; }).join('');
    return bar + head + section('السجل اليومي', logs.slice(0, 60).map(eggRow).join('') || empty('لا سجلات بيض بعد. سجّل أول إنتاج للدجاج البياض.')) + (starts ? section('بداية الإنتاج', starts) : '');
  }
};

// ————— الديوك والتزاوج —————
const breeding = {
  title: 'الديوك والتزاوج',
  render() {
    const tab = tabVal('br', 'roo'); const bar = tabsBar('br', [['roo', 'الديوك'], ['grp', 'مجموعات التزاوج'], ['res', 'نتائج التفريخ والنسب']], 'br');
    if (tab === 'grp') {
      const gs = db.all('breedGroups'); return bar + section('💞 مجموعات التزاوج', gs.map(g => { const hens = sum((g.henFlockIds || []).map(i => db.get('flocks', i)).filter(Boolean), f => { const s = C.stateNow(f); return s.females + s.unknown; }); const ms = db.all('matings').filter(m => m.groupId === g.id).sort((a, b) => (a.date < b.date ? 1 : -1)); return `<div class="card" style="background:var(--bg)"><b>${esc(g.name)}</b><div class="small muted">منذ ${fmtDate(g.startDate)} · دجاجات: ${hens}</div><div class="small">الديوك: ${(g.roosterIds || []).map(i => esc(db.get('roosters', i)?.tag || '?')).join('، ') || '—'}</div><div class="small">المجموعات: ${(g.henFlockIds || []).map(i => esc(fl(i))).join('، ') || '—'}</div>${ms.slice(0, 4).map(m => `<div class="item"><div class="im"><div class="is">${fmtDate(m.date)} ${esc(m.note || '')}</div></div><div class="ia">${editBtns('matings', m.id)}</div></div>`).join('')}<div class="row" style="margin-top:6px"><button class="btn small ghost" data-add="matings" data-preset='${esc(JSON.stringify({ groupId: g.id }))}'>＋ تسجيل تزاوج</button><button class="btn small ghost" data-add="cycles" data-preset='${esc(JSON.stringify({ eggSource: 'breedGroup', breedGroupId: g.id }))}'>🐣 دورة تفريخ</button>${editBtns('breedGroups', g.id)}</div></div>`; }).join('') || empty('لا مجموعات تزاوج'), addBtn('breedGroups'));
    }
    if (tab === 'res') {
      const gs = db.all('breedGroups'); return bar + section('🧬 نتائج التفريخ لكل مجموعة تزاوج', gs.map(g => { const cs = db.all('cycles').filter(c => c.breedGroupId === g.id); const done = cs.filter(c => c.status === 'hatched'); const eg = sum(done, c => c.eggCount), ha = sum(done, c => c.hatchedCount); const chicks = db.all('flocks').filter(f => cs.some(c => c.id === f.cycleId)); return `<div class="kv"><span><b>${esc(g.name)}</b><br><small>${cs.length} دورة · ${chicks.map(f => esc(f.name)).join('، ') || 'لا مجموعات ناتجة'}</small></span><b>${eg ? fmtPct((ha / eg) * 100) : '—'}<br><small>${ha}/${eg}</small></b></div>`; }).join('') || empty('أنشئ مجموعة تزاوج وادخل بيضها الفقاسة لتظهر النتائج'));
    }
    const rs = db.all('roosters'); return bar + section('🐓 الديوك', rs.map(r => rowItem({ icon: '🐓', title: esc(r.tag) + (r.status === 'gone' ? ' ' + chip('خرج', 'gray') : ''), sub: [r.breed, r.color && 'اللون: ' + r.color, r.feather && 'الريش: ' + r.feather, r.bodyShape && 'الجسم: ' + r.bodyShape, r.toes && r.toes + ' أصابع', r.birthDate && 'فقس ' + fmtDate(r.birthDate), r.flockId && fl(r.flockId)].filter(Boolean).map(esc).join(' · ') + photoStrip(r.photos), actions: editBtns('roosters', r.id) })).join('') || empty('لا ديوك مسجلة'), addBtn('roosters'));
  }
};

// ————— التفريخ —————
const cycleCard = c => {
  const ci = C.cycleInfo(c); const inc = db.get('incubators', c.incubatorId); const total = num(c.incubationDays, 21); const d = ci.days; const logs = (C.by('incLogs', 'cycleId').get(c.id) || []).sort((a, b) => (a.date < b.date ? 1 : -1));
  const active = c.status === 'incubating';
  return `<div class="card" style="background:var(--bg)"><div class="row between"><b>🐣 دورة #${c.number} — ${esc(c.species || 'دجاج')} ${esc(c.breed || '')}</b>${chip({ incubating: 'قيد التفريخ', hatched: 'تم الفقس', failed: 'فشلت' }[c.status], c.status === 'failed' ? 'bad' : c.status === 'hatched' ? '' : 'warn')}</div>
    <div class="small muted">${inc ? esc(inc.name) + ' · ' : ''}${fmt(c.eggCount)} بيضة · دخلت ${fmtDate(c.setDate)}${c.collectDate ? ' · جُمع ' + fmtDate(c.collectDate) : ''} · ${c.temp ?? '—'}°م · رطوبة ${c.humidity ?? '—'}%${c.turnTimes ? ' · تقليب: ' + esc(c.turnTimes) : ''}</div>
    ${active && d != null ? `<div style="margin:8px 0">${progress((d / total) * 100)}<div class="small">اليوم ${Math.max(0, d)} من ${total} · الفقس المتوقع <b>${fmtDate(ci.expected)}</b>${diffDays(todayStr(), ci.expected) >= 0 ? ` (بعد ${diffDays(todayStr(), ci.expected)} يوم)` : ' (تجاوز الموعد)'} · النقل لسلة الفقس <b>${fmtDate(ci.lockdown)}</b></div></div>` : ''}
    <div class="grid g3" style="margin-top:6px"><div class="tile">${ci.fertile != null ? ci.fertile : '—'}<div class="tl">مخصب</div></div><div class="tile">${ci.cands.length ? ci.infertile : '—'}<div class="tl">غير مخصب</div></div><div class="tile">${ci.cands.length ? ci.dead : '—'}<div class="tl">أجنة نافقة</div></div></div>
    ${c.status === 'hatched' ? `<div class="kv"><span>الفاقس</span><b>${ci.hatched} (نسبة النجاح ${fmtPct(ci.hatchRate)})</b></div><div class="kv"><span>لم يفقس</span><b>${ci.unhatched}</b></div><div class="kv"><span>نسبة الفقس من المخصب</span><b>${fmtPct(ci.hatchOfFertile)}</b></div>` : ''}
    ${ci.cands.map(x => `<div class="item"><div class="ic">🔦</div><div class="im"><div class="is">فحص ${fmtDate(x.date)} — غير مخصب ${x.infertile} · نافق ${x.earlyDead}${x.note ? ' · ' + esc(x.note) : ''}</div></div><div class="ia">${editBtns('candlings', x.id)}</div></div>`).join('')}
    ${logs.length ? `<details class="dz"><summary>سجل الظروف اليومي (${logs.length})</summary>${logs.slice(0, 20).map(x => `<div class="item"><div class="im"><div class="is">${fmtDate(x.date)} ${x.time || ''} · ${x.temp ?? '—'}°م · ${x.humidity ?? '—'}% ${x.turned ? '· قُلِّب' : ''} ${esc(x.note || '')}</div></div><div class="ia">${editBtns('incLogs', x.id)}</div></div>`).join('')}</details>` : ''}
    <div class="row" style="margin-top:8px">${active ? `<button class="btn small ghost" data-add="candlings" data-preset='${esc(JSON.stringify({ cycleId: c.id }))}'>🔦 فحص</button><button class="btn small ghost" data-add="incLogs" data-preset='${esc(JSON.stringify({ cycleId: c.id, temp: c.temp, humidity: c.humidity }))}'>🌡️ سجل</button><button class="btn small" data-act="recordHatch" data-arg="${c.id}">🐣 تسجيل النتيجة</button>` : ''}${c.status === 'hatched' && !(c.flockId && db.get('flocks', c.flockId)) ? `<button class="btn small sun" data-act="cycleToFlock" data-arg="${c.id}">🐥 إنشاء مجموعة من الكتاكيت</button>` : ''}${c.flockId && db.get('flocks', c.flockId) ? `<button class="btn small ghost" data-go="#/flock/${c.flockId}">← المجموعة الناتجة</button>` : ''}${editBtns('cycles', c.id)}</div></div>`;
};
ACTS.recordHatch = id => editRecord('cycles', id, { status: 'hatched', hatchDate: todayStr() });
ACTS.cycleToFlock = id => flockFromCycle(id);
const incubation = {
  title: 'التفريخ والفقاسات',
  render() {
    const tab = tabVal('inc', 'act'); const bar = tabsBar('inc', [['act', 'الدورات الجارية'], ['done', 'المنتهية'], ['inc', 'الفقاسات والإحصاء']], 'act');
    const cs = db.all('cycles').sort((a, b) => num(b.number) - num(a.number));
    const top = `<div class="row" style="margin-bottom:8px"><button class="btn small" data-add="cycles">＋ دورة تفريخ جديدة</button></div>`;
    if (tab === 'inc') {
      const done = cs.filter(c => c.status === 'hatched'); const eg = sum(done, c => c.eggCount), ha = sum(done, c => c.hatchedCount);
      return bar + section('📊 إحصاء الفقس', `<div class="kv"><span>دورات منتهية</span><b>${done.length}</b></div><div class="kv"><span>إجمالي البيض / الفاقس</span><b>${eg} / ${ha}</b></div><div class="kv"><span>متوسط نسبة نجاح الفقس</span><b>${eg ? fmtPct((ha / eg) * 100) : '—'}</b></div>`) + section('🔌 الفقاسات', db.all('incubators').map(i => { const run = cs.filter(c => c.incubatorId === i.id && c.status === 'incubating'); return rowItem({ icon: '🔌', title: esc(i.name), sub: `السعة ${i.capacity || '—'} · دورات جارية: ${run.length} · بيض داخلها: ${sum(run, c => C.cycleInfo(c).current)}`, actions: editBtns('incubators', i.id) }); }).join('') || empty('أضف فقاسة لتتمكن من تشغيل أكثر من فقاسة بالتزامن'), addBtn('incubators', {}, '＋ فقاسة'));
    }
    const list = cs.filter(c => (tab === 'act' ? c.status === 'incubating' : c.status !== 'incubating'));
    return bar + top + (list.map(cycleCard).join('') || empty(tab === 'act' ? 'لا دورات جارية. ابدأ دورة تفريخ جديدة.' : 'لا دورات منتهية'));
  }
};

export const VIEWS = { inventory, health, encyclopedia, vacc, eggs, breeding, incubation };
