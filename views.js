// الشاشات: لوحة التحكم، المجموعات وتفاصيلها، التنبيهات، قائمة المزيد
import * as db from './db.js';
import * as C from './calc.js';
import { esc, fmt, fmtDate, fmtPct, money, todayStr, addDays, diffDays, num, sum, ageLabel, monthKey, MONTHS } from './util.js';
import { ACTS, UI, tabsBar, tabVal, tile, rowItem, section, empty, chip, editBtns, addBtn, table, photoStrip, openForm, toast, confirmDlg, canWrite } from './ui.js';
import { lineChart, barChart, groupedBars, xyChart, progress } from './charts.js';
import { FLOCK_TYPES, SOURCES, STAGE, EVENT_LABEL, ITEM_CATS, EXP_CATS, INC_CATS, DEFAULTS } from './defaults.js';
import { openEventForm, generateVaccPlan, editRecord, flockFromCycle } from './entities.js';

const stageChip = f => chip(C.stageName(f), C.stageOf(f) === 'adult' ? '' : C.stageOf(f) === 'chick' ? 'warn' : 'blue');
const coopName = id => db.get('coops', id)?.name || '—';

function flockRow(f) {
  const s = C.stateNow(f); const age = C.flockAge(f); const w = C.weightInfo(f);
  return rowItem({
    icon: C.stageOf(f) === 'chick' ? '🐥' : C.stageOf(f) === 'grower' ? '🐤' : '🐔', attrs: `data-go="#/flock/${f.id}"`,
    title: esc(C.flockLabel(f)) + (f.status === 'closed' ? ' ' + chip('مغلقة', 'gray') : ''),
    sub: `${esc(f.breed || FLOCK_TYPES[f.type])} · ${age} يوم (${fmt(age / 7, 1)} أسبوع) · ${stageChip(f)}${f.coopId ? ' · ' + esc(coopName(f.coopId)) : ''}${w ? ' · ' + fmt(w.last.avgWeight) + ' غ' : ''}`,
    value: fmt(s.count), vsub: s.deaths ? `نفوق ${s.mortality.toFixed(1)}%` : 'طائر'
  });
}

// ————— لوحة التحكم —————
const dashboard = {
  title: () => C.S('farmName') || 'مزرعتي',
  render() {
    const t = C.farmTotals(); const today = todayStr(); const fin = C.financeSummary(); const mkey = monthKey(today);
    const fm = C.financeSummary(mkey + '-01', today);
    const alerts = C.computeAlerts(); const health = alerts.filter(a => ['💊', '🩺', '⚠️'].includes(a.icon)); const vacc = db.all('vaccinations').filter(v => v.status !== 'done' && diffDays(today, v.plannedDate) <= 14 && db.get('flocks', v.flockId)?.status !== 'closed').sort((a, b) => (a.plannedDate < b.plannedDate ? -1 : 1));
    if (!db.all('flocks').length) {
      return `<div class="hero"><h2>أهلاً بك في مزرعتي 🌿</h2><p>ابدأ بتسجيل أول مجموعة من الكتاكيت أو الدجاج، وسيتولى التطبيق حساب العمر والتكاليف والتنبيهات تلقائياً.</p><div class="row"><button class="btn sun" data-add="flocks">＋ إضافة مجموعة</button><button class="btn ghost" style="color:#fff;border-color:#fff" data-add="cycles">🐣 بدء دورة تفريخ</button></div></div>
        ${section('خطوات مقترحة', `<div class="item" data-go="#/settings"><div class="ic">🏠</div><div class="im"><div class="it">أضف الحظائر</div><div class="is">من الإعدادات ← الحظائر</div></div></div><div class="item" data-go="#/inventory"><div class="ic">🌾</div><div class="im"><div class="it">سجّل مخزون الأعلاف</div><div class="is">لتُحسب التكاليف والاستهلاك تلقائياً</div></div></div><div class="item" data-go="#/settings"><div class="ic">💾</div><div class="im"><div class="it">استعادة نسخة احتياطية</div><div class="is">إن كان لديك بيانات سابقة</div></div></div>`)}`;
    }
    const birds = C.birdsSeries(10), eggs = C.eggsSeries(14), ms = C.monthlySeries(6);
    const netCls = fin.net >= 0 ? 'good' : 'bad';
    return `
    <div class="hero"><div class="small">إجمالي الطيور</div><span class="big">${fmt(t.total)}</span><div class="small">${t.activeFlocks} مجموعة نشطة · ${fmt(t.chicks)} كتكوت · ${fmt(t.growers)} نامي · ${fmt(t.adultHens)} دجاجة · ${fmt(t.roosters)} ديك</div></div>
    <div class="grid g4">
      ${tile('🐥', 'الكتاكيت', fmt(t.chicks), `+${fmt(t.growers)} في طور النمو`, '', '#/flocks')}
      ${tile('🐔', 'الدجاج البالغ', fmt(t.adultHens), '', '', '#/flocks')}
      ${tile('🐓', 'الديوك', fmt(t.roosters), '', '', '#/breeding')}
      ${tile('🥚', 'الدجاج البياض', fmt(t.layers), 'سجّلت بيضاً آخر 14 يوماً', '', '#/eggs')}
      ${tile('📦', 'المجموعات النشطة', fmt(t.activeFlocks), '', '', '#/flocks')}
      ${tile('🥚', 'بيض اليوم', fmt(t.eggsToday), t.eggsLoggedToday ? 'مسجَّل' : 'لم يُسجَّل بعد', t.eggsLoggedToday ? 'good' : 'warn', '#/eggs')}
      ${tile('🐣', 'بيض في الفقاسات', fmt(t.eggsInIncubators), `${db.all('cycles').filter(c => c.status === 'incubating').length} دورة`, '', '#/incubation')}
      ${tile('💀', 'حالات النفوق', fmt(t.deathsTotal), `آخر 30 يوماً: ${fmt(t.deaths30)}`, t.deaths30 ? 'warn' : '', '#/health')}
      ${tile('🌾', 'الأعلاف المتوفرة', fmt(t.feedStock, 1) + ' كجم', '', t.feedStock <= 0 && db.all('inventory').some(i => i.category === 'feed') ? 'bad' : '', '#/inventory')}
      ${tile('🩺', 'تنبيهات صحية', fmt(health.length), '', health.length ? 'warn' : '', '#/alerts')}
      ${tile('💉', 'تحصينات قادمة', fmt(vacc.length), 'خلال 14 يوماً', vacc.some(v => v.plannedDate < today) ? 'bad' : '', '#/vacc')}
      ${tile('🔔', 'كل التنبيهات', fmt(alerts.length), '', alerts.length ? 'warn' : 'good', '#/alerts')}
    </div>
    <div class="sec">الماليات</div>
    <div class="grid g3">
      ${tile('📤', 'إجمالي المصروفات', money(fin.opExp, 0), `هذا الشهر ${money(fm.opExp, 0)}`, '', '#/finance')}
      ${tile('📥', 'إجمالي الإيرادات', money(fin.income, 0), `هذا الشهر ${money(fm.income, 0)}`, '', '#/finance')}
      ${tile(fin.net >= 0 ? '📈' : '📉', fin.net >= 0 ? 'صافي الربح' : 'صافي الخسارة', money(Math.abs(fin.net), 0), fin.assetBuy ? `+ أصول ${money(fin.assetBuy, 0)} (غير محتسبة)` : '', netCls, '#/finance')}
    </div>
    ${alerts.length ? section('🔔 تنبيهات تحتاج انتباهك', alerts.slice(0, 4).map(alertHtml).join('') + (alerts.length > 4 ? `<div class="center"><button class="btn ghost small" data-go="#/alerts">عرض الكل (${alerts.length})</button></div>` : '')) : ''}
    ${vacc.length ? section('💉 التحصينات القادمة', vacc.slice(0, 5).map(v => rowItem({ icon: '💉', title: esc(v.name), sub: esc(C.flockLabel(db.get('flocks', v.flockId))), value: fmtDate(v.plannedDate), vsub: v.plannedDate < today ? '<span style="color:var(--red)">متأخر</span>' : diffDays(today, v.plannedDate) === 0 ? 'اليوم' : `بعد ${diffDays(today, v.plannedDate)} يوم`, attrs: 'data-go="#/vacc"' })).join('')) : ''}
    ${section('📈 تطور أعداد الطيور (آخر 10 أسابيع)', lineChart({ labels: birds.map(b => fmtDate(b.d).slice(0, 5)), series: [{ values: birds.map(b => b.v), color: '#2f6b3a' }] }))}
    ${section('🥚 إنتاج البيض (آخر 14 يوماً)', barChart({ labels: eggs.map(b => b.d.slice(8)), values: eggs.map(b => b.v), color: '#e0a526' }))}
    ${section('💰 المصروفات والإيرادات (6 أشهر)', groupedBars({ labels: ms.map(m => MONTHS[+m.key.slice(5) - 1].slice(0, 4)), series: [{ name: 'إيرادات', values: ms.map(m => m.income), color: '#2f6b3a' }, { name: 'مصروفات', values: ms.map(m => m.exp), color: '#c0392b' }] }))}
    ${section('🐔 المجموعات النشطة', C.activeFlocks().slice(0, 6).map(flockRow).join('') || empty('لا مجموعات نشطة'), `<button class="btn ghost small" data-go="#/flocks">الكل</button>`)}
    <button class="fab no-print" data-go="#/quick" aria-label="إضافة سريعة">＋</button>`;
  }
};

const quick = {
  title: 'إضافة سريعة',
  render() {
    const a = (icon, t, attr) => `<a href="javascript:void(0)" ${attr}><i>${icon}</i>${t}</a>`;
    const f = C.activeFlocks()[0]?.id || '';
    return `<div class="menu">
      ${a('🥚', 'سجل بيض اليوم', 'data-add="eggLogs"')}${a('💀', 'تسجيل نفوق', `data-act="pickEvent" data-arg="death"`)}${a('🌾', 'صرف علف', `data-add="moves" data-preset='{"dir":"out","reason":"consumption"}'`)}
      ${a('⚖️', 'تسجيل وزن', 'data-add="weights"')}${a('📝', 'ملاحظة يومية', 'data-add="journal"')}${a('💸', 'مصروف / إيراد', 'data-add="transactions"')}
      ${a('💉', 'تسجيل تحصين', 'data-add="vaccinations"')}${a('🩺', 'حالة صحية', 'data-add="health"')}${a('🛒', 'شراء مخزون', `data-add="moves" data-preset='{"dir":"in"}'`)}
      ${a('🐔', 'مجموعة جديدة', 'data-add="flocks"')}${a('🐣', 'دورة تفريخ', 'data-add="cycles"')}${a('💧', 'استهلاك مياه', 'data-add="waterLogs"')}
      ${a('💰', 'بيع طيور', `data-act="pickEvent" data-arg="sale"`)}</div>`;
  }
};
ACTS.pickEvent = type => {
  const fl = C.activeFlocks(); if (!fl.length) return toast('لا توجد مجموعات نشطة', 'err');
  if (fl.length === 1) return openEventForm(fl[0].id, type);
  openForm({ title: 'اختر المجموعة', submit: 'متابعة', fields: [{ type: 'select', key: 'flockId', label: 'المجموعة', options: fl.map(f => [f.id, C.flockLabel(f)]), required: true }], onSubmit: v => { setTimeout(() => openEventForm(v.flockId, type), 50); } });
};

// ————— المجموعات —————
const flocks = {
  title: 'المجموعات',
  render() {
    const mode = tabVal('flk', 'active'); const q = (tabVal('flq', '') || '').trim();
    let list = C.flocks().filter(f => (mode === 'active' ? f.status !== 'closed' && C.stateNow(f).count > 0 : mode === 'closed' ? f.status === 'closed' || C.stateNow(f).count === 0 : true));
    if (q) list = list.filter(f => [f.name, f.code, f.breed].join(' ').includes(q));
    const t = C.farmTotals();
    return `${tabsBar('flk', [['active', 'النشطة'], ['closed', 'المنتهية'], ['all', 'الكل']], 'active')}<input class="search" placeholder="بحث باسم المجموعة أو السلالة…" value="${esc(q)}" data-act="filter" data-arg="flq">
      <div class="card"><div class="row between"><span>إجمالي الطيور: <b>${fmt(t.total)}</b></span><button class="btn small" data-add="flocks">＋ مجموعة جديدة</button></div></div>
      <div class="card">${list.map(flockRow).join('') || empty('لا توجد مجموعات هنا', `<button class="btn" data-add="flocks">＋ إضافة مجموعة</button>`)}</div>`;
  }
};

// ————— تفاصيل مجموعة —————
const FTABS = [['ov', 'نظرة عامة'], ['ev', 'الحركات'], ['wt', 'الأوزان'], ['fd', 'التغذية'], ['hl', 'الصحة'], ['vc', 'التحصينات'], ['eg', 'البيض'], ['fn', 'المالية']];
const flock = {
  title: id => { const f = db.get('flocks', id); return f ? C.flockLabel(f) : 'المجموعة'; },
  render(id) {
    const f = db.get('flocks', id); if (!f) return empty('المجموعة غير موجودة أو حُذفت', `<button class="btn" data-go="#/flocks">رجوع للمجموعات</button>`);
    const tab = tabVal('ft:' + id, 'ov'); const s = C.stateNow(f);
    const head = `<div class="card"><div class="row between"><div><b style="font-size:1.1rem">${esc(f.name)}</b> ${stageChip(f)}${f.status === 'closed' ? chip('مغلقة', 'gray') : ''}<div class="small muted">${esc(f.code || '')} · ${esc(f.breed || FLOCK_TYPES[f.type])} · ${ageLabel(C.flockAge(f))}</div></div><div class="center"><div style="font-size:1.8rem;font-weight:800">${fmt(s.count)}</div><div class="small muted">طائر</div></div></div></div>`;
    const tabs = `<div class="tabs">${FTABS.map(([k, t]) => `<button data-act="tab" data-arg="ft:${id}:${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>`;
    return head + tabs + (FTAB[tab] || FTAB.ov)(f, s);
  }
};
const FTAB = {
  ov(f, s) {
    const age = C.flockAge(f); const w = C.weightInfo(f); const eco = C.flockEconomics(f);
    const cyc = f.cycleId ? db.get('cycles', f.cycleId) : null; const bg = cyc?.breedGroupId ? db.get('breedGroups', cyc.breedGroupId) : null;
    const roos = (bg?.roosterIds || []).map(i => db.get('roosters', i)).filter(Boolean);
    return `
    <div class="card"><div class="row">
      <button class="btn small" data-event="${f.id}:death">💀 نفوق</button><button class="btn small" data-event="${f.id}:sale">💰 بيع</button><button class="btn small" data-event="${f.id}:cull">🍗 ذبح</button>
      <button class="btn small ghost" data-event="${f.id}:purchase">＋ إضافة طيور</button><button class="btn small ghost" data-event="${f.id}:transfer_out">↔️ نقل</button><button class="btn small ghost" data-event="${f.id}:sexing">⚤ فصل ذكور/إناث</button><button class="btn small ghost" data-event="${f.id}:adjust">🧮 تصحيح جرد</button></div></div>
    ${section('📋 البيانات', `
      <div class="kv"><span>العمر</span><b>${ageLabel(age)}</b></div>
      <div class="kv"><span>المرحلة</span><b>${STAGE[C.stageOf(f)]}${f.stageOverride ? ' (يدوي)' : ' (تلقائي)'}</b></div>
      <div class="kv"><span>${f.source === 'hatch' ? 'تاريخ الفقس' : 'تاريخ الشراء'}</span><b>${fmtDate(f.startDate)}</b></div>
      <div class="kv"><span>المصدر</span><b>${SOURCES[f.source] || '—'}</b></div>
      <div class="kv"><span>النوع</span><b>${FLOCK_TYPES[f.type]}</b></div>
      <div class="kv"><span>الحظيرة</span><b>${esc(coopName(f.coopId))}</b></div>
      <div class="kv"><span>العدد الابتدائي</span><b>${fmt(f.initialCount)}</b></div>
      <div class="kv"><span>العدد الحالي</span><b>${fmt(s.count)} (ذكور ${s.males} · إناث ${s.females}${s.unknown ? ' · غير محدد ' + s.unknown : ''})</b></div>
      <div class="kv"><span>النفوق</span><b>${fmt(s.deaths)} (${fmtPct(s.mortality)})</b></div>
      <div class="kv"><span>المباع / المذبوح</span><b>${fmt(s.sold)} / ${fmt(s.culled)}</b></div>
      ${f.supplierId ? `<div class="kv"><span>المورّد</span><b>${esc(db.get('suppliers', f.supplierId)?.name || '—')}</b></div>` : ''}
      ${f.notes ? `<div class="kv"><span>ملاحظات</span><b>${esc(f.notes)}</b></div>` : ''}${photoStrip(f.photos)}
      <div class="row" style="margin-top:10px"><button class="btn small ghost" data-edit="flocks:${f.id}">✏️ تعديل</button>
      <select data-act="stageSel" data-arg="${f.id}" style="padding:6px;border-radius:10px;border:1.5px solid var(--bd);background:var(--card)"><option value="">المرحلة: تلقائي</option>${Object.entries(STAGE).map(([k, v]) => `<option value="${k}" ${f.stageOverride === k ? 'selected' : ''}>تحويل إلى: ${v}</option>`).join('')}</select>
      <button class="btn small ghost" data-act="closeFlock" data-arg="${f.id}">${f.status === 'closed' ? '↩️ إعادة فتح' : '🔒 إغلاق المجموعة'}</button><button class="btn small danger" data-del="flocks:${f.id}">🗑️ حذف</button></div>`)}
    ${section('📊 ملخص سريع', `
      <div class="kv"><span>آخر وزن</span><b>${w ? fmt(w.last.avgWeight) + ' غ' + (w.pr ? ` (${fmt(w.pr, 0)}% من المرجع)` : '') : 'لم يُسجَّل'}</b></div>
      <div class="kv"><span>العلف المناسب لعمرها</span><b>${C.expectedFeed(f, age)}</b></div>
      <div class="kv"><span>تكلفة التربية حتى الآن</span><b>${money(eco.cost.total)}</b></div>
      <div class="kv"><span>تكلفة الطائر الحي</span><b>${eco.perBirdAlive != null ? money(eco.perBirdAlive) : '—'}</b></div>
      <div class="kv"><span>إيرادات المجموعة</span><b>${money(eco.rev)}</b></div>
      <div class="kv"><span>الربح / الخسارة</span><b style="color:${eco.profit >= 0 ? 'var(--g2)' : 'var(--red)'}">${money(eco.profit)}</b></div>`)}
    ${cyc || roos.length ? section('🧬 سجل النسب والأصل', `${cyc ? `<div class="kv"><span>دورة التفريخ</span><b data-go="#/incubation" style="cursor:pointer;color:var(--g2)">دورة #${cyc.number}</b></div>` : ''}${bg ? `<div class="kv"><span>مجموعة التزاوج</span><b>${esc(bg.name)}</b></div>` : ''}${roos.map(r => `<div class="kv"><span>الديك الأب</span><b>${esc(r.tag)} ${esc(r.breed || '')}</b></div>`).join('')}`) : ''}`;
  },
  ev(f) {
    const evs = (C.by('flockEvents', 'flockId').get(f.id) || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    return section('🗂️ سجل حركات المجموعة', evs.map(e => rowItem({
      icon: { death: '💀', sale: '💰', cull: '🍗', purchase: '➕', transfer_in: '⬅️', transfer_out: '➡️', sexing: '⚤', adjust: '🧮' }[e.type], title: EVENT_LABEL[e.type], sub: `${fmtDate(e.date)}${e.cause ? ' · ' + esc(e.cause) : ''}${e.total ? ' · ' + money(e.total) : ''}${e.note ? ' · ' + esc(e.note) : ''}`,
      value: e.type === 'sexing' ? `${e.maleQty}♂ ${e.femaleQty}♀` : (['death', 'sale', 'cull', 'transfer_out'].includes(e.type) ? '−' : '+') + fmt(Math.abs(e.qty)),
      actions: (e.type === 'sexing' || !['transfer_in', 'transfer_out'].includes(e.type) ? `<button class="ib" data-event="${f.id}:${e.type}:${e.id}">✏️</button>` : '') + `<button class="ib" data-del="flockEvents:${e.id}">🗑️</button>`
    })).join('') || empty('لا حركات مسجلة بعد. الحركات تحفظ تاريخ كل تغيّر في الأعداد.'));
  },
  wt(f) {
    const ws = C.weightsOf(f.id); const w = C.weightInfo(f); const std = C.stdFor(f);
    const actual = ws.map(x => [C.flockAge(f, x.date), num(x.avgWeight)]); if (num(f.initialWeight) > 0 && C.flockAge(f, f.startDate) <= (actual[0]?.[0] ?? 999)) actual.unshift([C.flockAge(f, f.startDate), num(f.initialWeight)]);
    const maxAge = Math.max(C.flockAge(f), ...actual.map(a => a[0]));
    const ref = std ? std.points.filter(p => p[0] <= maxAge + 14) : [];
    return `${section('⚖️ ملخص النمو', w ? `<div class="grid g2"><div class="tile">${w.last.avgWeight ? fmt(w.last.avgWeight) : '—'}<div class="tl">آخر متوسط (غ) — ${fmtDate(w.last.date)}</div></div><div class="tile ${w.lag ? 'warn' : 'good'}">${w.pr ? fmt(w.pr, 0) + '%' : '—'}<div class="tl">من الوزن المرجعي${w.ref ? ' (' + fmt(w.ref, 0) + ' غ)' : ''}</div></div><div class="tile">${w.adgRecent != null ? fmt(w.adgRecent, 1) : '—'}<div class="tl">معدل الزيادة اليومي الأخير (غ/يوم)</div></div><div class="tile">${w.adgTotal != null ? fmt(w.adgTotal, 1) : '—'}<div class="tl">المعدل منذ البداية (غ/يوم)</div></div></div>${w.lag ? '<div class="disclaimer" style="margin-top:8px">⚠️ الوزن أقل من المرجع بشكل ملحوظ — راجع التغذية والصحة.</div>' : ''}` : '<p class="muted">لم تُسجَّل أوزان بعد.</p>', addBtn('weights', { flockId: f.id }, '＋ وزن'))}
    ${section('📈 مخطط النمو مقابل المرجع', xyChart({ series: [{ name: 'الفعلي', points: actual, color: '#2f6b3a' }, ...(ref.length ? [{ name: 'المرجع: ' + std.name, points: ref, color: '#e0a526', dash: true }] : [])] }) + '<p class="small muted">المنحنى المرجعي تقريبي وقابل للتعديل من الإعدادات.</p>')}
    ${section('سجل الأوزان', ws.slice().reverse().map(x => rowItem({ icon: '⚖️', title: `${fmt(x.avgWeight, 0)} غ`, sub: `${fmtDate(x.date)} · عمر ${C.flockAge(f, x.date)} يوم · عينة ${x.sampleSize || '—'} طائر`, value: C.refWeight(f, C.flockAge(f, x.date)) ? fmt((x.avgWeight / C.refWeight(f, C.flockAge(f, x.date))) * 100, 0) + '%' : '', actions: editBtns('weights', x.id) })).join('') || empty('لا أوزان'))}`;
  },
  fd(f) {
    const age = C.flockAge(f); const c = C.consumption(f.id, f.startDate, todayStr()); const bd = C.birdDays(f, f.startDate, todayStr()); const w7 = C.feedPerBirdG(f, addDays(todayStr(), -6), todayStr());
    const wl = (C.by('waterLogs', 'flockId').get(f.id) || []).slice().sort((a, b) => (a.date < b.date ? 1 : -1));
    const mv = (C.by('moves', 'flockId').get(f.id) || []).filter(m => m.dir === 'out').sort((a, b) => (a.date < b.date ? 1 : -1));
    return `${section('🌾 استهلاك العلف', `<div class="kv"><span>إجمالي العلف المستهلك</span><b>${fmt(c.feedKg, 1)} كجم</b></div><div class="kv"><span>الاستهلاك لكل طائر يومياً (آخر 7 أيام)</span><b>${w7 != null ? fmt(w7, 0) + ' غ' : '—'}</b></div><div class="kv"><span>المتوسط الكلي لكل طائر/يوم</span><b>${bd ? fmt((c.feedKg * 1000) / bd, 0) + ' غ' : '—'}</b></div><div class="kv"><span>تكلفة العلف</span><b>${money(c.cost.feed)}</b></div><div class="kv"><span>تكلفة الإضافات والفيتامينات</span><b>${money(c.cost.supplement)}</b></div><div class="kv"><span>العلف المناسب لعمرها الآن</span><b>${C.expectedFeed(f, age)}</b></div>`, `<button class="btn small" data-add="moves" data-preset='${esc(JSON.stringify({ dir: 'out', flockId: f.id, reason: 'consumption' }))}'>＋ صرف علف</button>`)}
    ${section('المواد المصروفة للمجموعة', c.rows.map(r => rowItem({ icon: '📦', title: esc(r.item.name), sub: ITEM_CATS[r.item.category], value: fmt(r.qty, 1) + ' ' + esc(r.item.unit || ''), vsub: money(r.cost) })).join('') || empty('لا مواد مصروفة'))}
    ${section('سجل الصرف', mv.slice(0, 40).map(m => rowItem({ icon: '⬇️', title: esc(db.get('inventory', m.itemId)?.name || '—'), sub: fmtDate(m.date) + (m.note ? ' · ' + esc(m.note) : ''), value: fmt(m.qty, 2), actions: editBtns('moves', m.id) })).join('') || empty('لا سجلات'))}
    ${section('💧 استهلاك المياه', wl.slice(0, 30).map(x => rowItem({ icon: '💧', title: `${fmt(x.liters, 1)} لتر`, sub: fmtDate(x.date) + (x.note ? ' · ' + esc(x.note) : ''), actions: editBtns('waterLogs', x.id) })).join('') || empty('لا سجلات مياه'), addBtn('waterLogs', { flockId: f.id }))}`;
  },
  hl(f) {
    const hs = (C.by('health', 'flockId').get(f.id) || []).slice().sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
    return section('🩺 السجل الصحي', hs.map(healthCard).join('') || empty('لا حالات صحية مسجلة 👍'), addBtn('health', { flockId: f.id }, '＋ حالة'));
  },
  vc(f) {
    const vs = (C.by('vaccinations', 'flockId').get(f.id) || []).slice().sort((a, b) => (a.plannedDate < b.plannedDate ? -1 : 1));
    return section('💉 تحصينات المجموعة', vs.map(vaccRow).join('') || empty('لا تحصينات'), `<button class="btn small ghost" data-act="genVacc" data-arg="${f.id}">⚙️ إنشاء من القالب</button> ${addBtn('vaccinations', { flockId: f.id })}`);
  },
  eg(f) {
    const to = todayStr(); const st30 = C.eggStats(addDays(to, -29), to, f.id); const logs = db.all('eggLogs').filter(l => l.flockId === f.id).sort((a, b) => (a.date < b.date ? 1 : -1));
    return `${section('🥚 آخر 30 يوماً', `<div class="grid g3"><div class="tile">${fmt(st30.total)}<div class="tl">إجمالي البيض</div></div><div class="tile">${fmt(st30.avgDaily, 1)}<div class="tl">المتوسط اليومي</div></div><div class="tile">${fmtPct(st30.rate)}<div class="tl">نسبة الإنتاج</div></div></div>`, addBtn('eggLogs', { flockId: f.id }))}${section('السجل', logs.slice(0, 40).map(eggRow).join('') || empty('لا سجلات بيض'))}`;
  },
  fn(f) {
    const eco = C.flockEconomics(f); const c = eco.cost; const tx = db.all('transactions').filter(t => t.flockId === f.id).sort((a, b) => (a.date < b.date ? 1 : -1)); const s = C.stateNow(f);
    return `${section('💰 تكلفة المجموعة (على أساس الاستهلاك)', `<div class="kv"><span>العلف</span><b>${money(c.feed)}</b></div><div class="kv"><span>الإضافات والفيتامينات</span><b>${money(c.supplement)}</b></div><div class="kv"><span>الأدوية واللقاحات</span><b>${money(c.meds)}</b></div><div class="kv"><span>مصروفات مباشرة (شراء الطيور وغيرها)</span><b>${money(c.direct)}</b></div><div class="kv"><span>حصتها من المصروفات العامة</span><b>${money(c.overhead)}</b></div><div class="kv"><span><b>إجمالي التكلفة</b></span><b>${money(c.total)}</b></div><div class="kv"><span>تكلفة الطائر (على العدد الابتدائي)</span><b>${eco.perBirdIntake != null ? money(eco.perBirdIntake) : '—'}</b></div><div class="kv"><span>تكلفة الطائر الحي حالياً</span><b>${eco.perBirdAlive != null ? money(eco.perBirdAlive) : '—'}</b></div><div class="kv"><span>الإيرادات</span><b>${money(eco.rev)}</b></div><div class="kv"><span><b>الربح / الخسارة</b></span><b style="color:${eco.profit >= 0 ? 'var(--g2)' : 'var(--red)'}">${money(eco.profit)}</b></div><p class="small muted">قيمة الطيور الباقية (${s.count}) لم تُحتسب كإيراد بعد.</p>`)}
    ${section('الحركات المالية المرتبطة', tx.map(txRow).join('') || empty('لا حركات'), addBtn('transactions', { flockId: f.id }))}`;
  }
};
ACTS.genVacc = async id => { const n = await generateVaccPlan(db.get('flocks', id)); toast(n ? `أُضيف ${n} موعد تحصين` : 'لا مواعيد جديدة (القالب مُطبَّق أو العمر تجاوزها)', n ? 'ok' : 'warn'); };
ACTS.stageSel = async (id, el) => { await db.put('flocks', { ...db.get('flocks', id), stageOverride: el.value }); toast('تم تحديث المرحلة', 'ok'); };
ACTS.closeFlock = async id => { const f = db.get('flocks', id); const closing = f.status !== 'closed'; if (closing && !(await confirmDlg('إغلاق المجموعة يخفيها من القوائم النشطة ولا يحذف أي بيانات.', { ok: 'إغلاق' }))) return; await db.put('flocks', { ...f, status: closing ? 'closed' : 'active' }); toast(closing ? 'أُغلقت المجموعة' : 'أُعيد فتحها', 'ok'); };

// صفوف مشتركة (تُستخدم أيضاً في شاشات أخرى)
export function healthCard(h) {
  const trts = (C.by('treatments', 'healthId').get(h.id) || []).sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const sym = [...(h.symResp || []), ...(h.symDig || []), ...(h.symSkin || []), ...(h.symGen || [])];
  const fl = db.get('flocks', h.flockId);
  return `<div class="card" style="background:var(--bg)"><div class="row between"><b>${esc(C.flockLabel(fl))}</b><span>${h.status === 'active' ? chip('قيد المتابعة', 'warn') : chip('شُفيت', '')}</span></div>
    <div class="small muted">بدأت ${fmtDate(h.startDate)} · مصاب: ${h.affectedCount ?? '—'}${h.recoveredCount ? ' · شُفي: ' + h.recoveredCount : ''}</div>
    ${sym.length ? `<div style="margin-top:6px">${sym.map(x => chip(x, 'warn')).join('')}</div>` : ''}
    <div class="small">${h.appetite ? 'الشهية: ' + esc(h.appetite) + ' · ' : ''}${h.activity ? 'النشاط: ' + esc(h.activity) + ' · ' : ''}${h.droppings ? 'البراز: ' + esc(h.droppings) : ''}</div>
    ${h.diagnosis ? `<div class="small"><b>التشخيص:</b> ${esc(h.diagnosis)}${h.vet ? ' (' + esc(h.vet) + ')' : ''}</div>` : ''}${photoStrip(h.photos)}
    ${trts.map(t => `<div class="item"><div class="ic">💊</div><div class="im"><div class="it">${esc(t.drug)}</div><div class="is">${esc(t.dose || '')} ${t.route ? '· ' + esc(t.route) : ''} · ${fmtDate(t.startDate)}${t.endDate ? ' ← ' + fmtDate(t.endDate) : ''}</div></div><div class="ia">${editBtns('treatments', t.id)}</div></div>`).join('')}
    <div class="row" style="margin-top:8px"><button class="btn small ghost" data-add="treatments" data-preset='${esc(JSON.stringify({ healthId: h.id }))}'>＋ علاج</button><button class="btn small ghost" data-edit="health:${h.id}">✏️ تعديل</button><button class="btn small ghost" data-del="health:${h.id}">🗑️</button></div></div>`;
}
export function vaccRow(v) {
  const today = todayStr(); const late = v.status !== 'done' && v.plannedDate < today; const d = diffDays(today, v.plannedDate);
  return rowItem({
    icon: v.status === 'done' ? '✅' : '💉', title: esc(v.name), sub: `${esc(C.flockLabel(db.get('flocks', v.flockId)))} · ${v.status === 'done' ? 'نُفِّذ ' + fmtDate(v.doneDate) : 'مقرر ' + fmtDate(v.plannedDate)}${v.route ? ' · ' + esc(v.route) : ''}${v.nextDate ? ' · التالي ' + fmtDate(v.nextDate) : ''}`,
    value: v.status === 'done' ? '' : late ? `<span style="color:var(--red)">متأخر ${-d}</span>` : d === 0 ? 'اليوم' : `بعد ${d}`,
    actions: (v.status !== 'done' ? `<button class="ib" data-act="doneVacc" data-arg="${v.id}" title="تنفيذ">✔️</button>` : '') + editBtns('vaccinations', v.id)
  });
}
export function eggRow(l) {
  const f = db.get('flocks', l.flockId);
  return rowItem({ icon: '🥚', title: `${fmt(C.eggTotal(l))} بيضة · ${fmtPct(C.eggRate(l))}`, sub: `${fmtDate(l.date)} · ${esc(C.flockLabel(f))} · سليم ${l.good} / مكسور ${l.broken} / متسخ ${l.dirty}${num(l.sold) ? ' · مباع ' + l.sold : ''}`, actions: editBtns('eggLogs', l.id) });
}
export function txRow(t) {
  const inc = t.type === 'income';
  return rowItem({ icon: inc ? '📥' : t.isAsset ? '🧰' : '📤', title: esc(t.description || (inc ? INC_CATS : EXP_CATS)[t.category] || ''), sub: `${fmtDate(t.date)} · ${(inc ? INC_CATS : EXP_CATS)[t.category] || t.category}${t.isAsset ? ' · أصل' : ''}${t.flockId ? ' · ' + esc(C.flockLabel(db.get('flocks', t.flockId))) : ''}`, value: `<span style="color:${inc ? 'var(--g2)' : 'var(--red)'}">${inc ? '+' : '−'}${fmt(t.amount, 2)}</span>`, actions: t.refType ? `<button class="ib" data-del="transactions:${t.id}" title="حذف">🗑️</button>` : editBtns('transactions', t.id) });
}
// تصحيح: تنفيذ التحصين يفتح نموذج التعديل بحالة «تم»
ACTS.doneVacc = id => { if (db.get('vaccinations', id)) editRecord('vaccinations', id, { status: 'done', doneDate: todayStr() }); };

// ————— التنبيهات —————
export function alertHtml(a) {
  return `<div class="alert ${a.level}" data-go="${a.link || '#/alerts'}"><div class="ai">${a.icon}</div><div><b>${esc(a.title)}</b><small>${esc(a.detail)}</small></div>${a.id !== 'backup' ? `<button class="btn ghost small snz" data-stop data-act="snooze" data-arg="${esc(a.id)}">تأجيل</button>` : ''}</div>`;
}
ACTS.snooze = async id => { await db.put('alertStates', { id, alertId: id, snoozeUntil: addDays(todayStr(), 1) }, { noAudit: true }); toast('أُجِّل التنبيه إلى الغد'); };
ACTS.alertCfg = () => {
  const on = { ...DEFAULTS.alertsOn, ...(C.S('alertsOn') || {}) };
  const names = { vacc: 'مواعيد التحصينات', treatment: 'العلاجات', hatch: 'موعد الفقس ونقل البيض لسلة الفقس', candling: 'مواعيد فحص البيض', feedLow: 'انخفاض مخزون العلف', feedChange: 'تغيير نوع العلف', eggDrop: 'انخفاض إنتاج البيض', mortality: 'ارتفاع النفوق', weight: 'تأخر/تراجع النمو', backup: 'تذكير بالنسخ الاحتياطي', reminders: 'التذكيرات المخصصة' };
  openForm({
    title: 'تخصيص التنبيهات', values: { on: Object.keys(on).filter(k => on[k]), vaccineAlertDays: C.S('vaccineAlertDays'), hatchAlertDays: C.S('hatchAlertDays'), lowStockDays: C.S('lowStockDays'), eggDropPct: C.S('eggDropPct'), mortalityWeekPct: C.S('mortalityWeekPct'), mortalityTotalPct: C.S('mortalityTotalPct'), weightLagPct: C.S('weightLagPct'), cand: (C.S('candlingDays') || []).join(','), notifyOS: !!C.S('notifyOS') },
    fields: [{ type: 'checks', key: 'on', label: 'أنواع التنبيهات المفعّلة', options: Object.entries(names) },
      { type: 'number', key: 'vaccineAlertDays', label: 'التنبيه للتحصين قبل (أيام)', min: 0, half: true }, { type: 'number', key: 'hatchAlertDays', label: 'التنبيه للفقس قبل (أيام)', min: 0, half: true },
      { type: 'number', key: 'lowStockDays', label: 'تنبيه العلف إذا كفى أقل من (أيام)', min: 1, half: true }, { type: 'number', key: 'eggDropPct', label: 'نسبة انخفاض البيض للتنبيه %', min: 1, half: true },
      { type: 'number', key: 'mortalityWeekPct', label: 'نفوق أسبوعي للتنبيه %', min: 0.1, step: 0.1, half: true }, { type: 'number', key: 'mortalityTotalPct', label: 'نفوق كلي للتنبيه %', min: 0.1, step: 0.1, half: true },
      { type: 'number', key: 'weightLagPct', label: 'التأخر عن الوزن المرجعي للتنبيه %', min: 1, half: true }, { type: 'text', key: 'cand', label: 'أيام فحص التسليط (مفصولة بفاصلة)', half: true },
      { type: 'check', key: 'notifyOS', label: 'إشعارات على الجهاز عند فتح التطبيق (تتطلب إذناً)' }],
    onSubmit: async v => {
      const o = {}; for (const k of Object.keys(DEFAULTS.alertsOn)) o[k] = v.on.includes(k); await db.setSetting('alertsOn', o);
      for (const k of ['vaccineAlertDays', 'hatchAlertDays', 'lowStockDays', 'eggDropPct', 'mortalityWeekPct', 'mortalityTotalPct', 'weightLagPct']) if (v[k] != null) await db.setSetting(k, v[k]);
      await db.setSetting('candlingDays', v.cand.split(/[,،\s]+/).map(Number).filter(n => n > 0));
      if (v.notifyOS && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
      await db.setSetting('notifyOS', v.notifyOS && 'Notification' in window && Notification.permission === 'granted'); toast('تم الحفظ ✓', 'ok');
    }
  });
};
ACTS.doneRem = async id => { const r = db.get('reminders', id); if (r.repeatDays) await db.put('reminders', { ...r, date: addDays(r.date > todayStr() ? r.date : todayStr(), r.repeatDays) }); else await db.put('reminders', { ...r, done: true }); toast('تم ✓', 'ok'); };
const alerts = {
  title: 'التنبيهات والتذكيرات',
  render() {
    const a = C.computeAlerts(); const rems = db.all('reminders').filter(r => !r.done).sort((x, y) => (x.date < y.date ? -1 : 1));
    return `<div class="row" style="margin-bottom:10px"><button class="btn small ghost" data-act="alertCfg">⚙️ تخصيص التنبيهات</button>${addBtn('reminders', {}, '＋ تذكير')}</div>
    ${section('🔔 التنبيهات الحالية', a.map(alertHtml).join('') || empty('لا توجد تنبيهات حالياً 🎉'))}
    ${section('⏰ التذكيرات المخصصة', rems.map(r => rowItem({ icon: '⏰', title: esc(r.title), sub: fmtDate(r.date) + (r.repeatDays ? ` · يتكرر كل ${r.repeatDays} يوم` : '') + (r.flockId ? ' · ' + esc(C.flockLabel(db.get('flocks', r.flockId))) : ''), actions: `<button class="ib" data-act="doneRem" data-arg="${r.id}">✔️</button>${editBtns('reminders', r.id)}` })).join('') || empty('لا تذكيرات'))}`;
  }
};

const more = {
  title: 'المزيد',
  render() {
    const m = [['#/inventory', '🌾', 'التغذية والمخزون'], ['#/health', '🩺', 'الصحة والأمراض'], ['#/vacc', '💉', 'التحصينات'], ['#/breeding', '🐓', 'الديوك والتزاوج'], ['#/incubation', '🐣', 'التفريخ والفقاسات'], ['#/journal', '📝', 'اليوميات'], ['#/alerts', '🔔', 'التنبيهات'], ['#/reports', '📑', 'التقارير'], ['#/tools', '🧮', 'الحاسبات'], ['#/search', '🔍', 'بحث شامل'], ['#/settings', '⚙️', 'الإعدادات والنسخ'], ['#/encyclopedia', '📚', 'موسوعة الأمراض']];
    return `<div class="menu">${m.map(x => `<a href="${x[0]}"><i>${x[1]}</i>${x[2]}</a>`).join('')}</div>${db.all('users').length ? `<div class="center" style="margin-top:14px"><button class="btn ghost small" data-act="logout">تسجيل الخروج</button></div>` : ''}`;
  }
};

export const VIEWS = { dashboard, quick, flocks, flock, alerts, more };
export { flockRow, stageChip };
