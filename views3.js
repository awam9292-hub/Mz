// شاشات: المالية، اليوميات، الحاسبات، البحث، الإعدادات والنسخ الاحتياطي
import * as db from './db.js';
import * as C from './calc.js';
import { esc, fmt, fmtDate, fmtPct, money, todayStr, addDays, addMonths, diffDays, num, sum, monthKey, monthLabel, lastDayOfMonth, MONTHS, download, sha256, ageLabel, uniq } from './util.js';
import { ACTS, UI, tabsBar, tabVal, tile, rowItem, section, empty, chip, editBtns, addBtn, table, photoStrip, openForm, toast, confirmDlg, alertDlg, modal, session, canAdmin } from './ui.js';
import { groupedBars, barChart } from './charts.js';
import { EXP_CATS, INC_CATS, ROLES, SPECIES, JOURNAL_TAGS, FEED_TYPES } from './defaults.js';
import { txRow, flockRow } from './views.js';
import { STORE_LABEL, ENT } from './entities.js';
import { makeXlsx } from './xlsx.js';

const fl = id => C.flockLabel(db.get('flocks', id));

// ————— الفترة الزمنية (مشتركة مع التقارير) —————
export function period() {
  const p = UI.fp || 'month'; const to = todayStr();
  if (p === 'all') return ['0000-01-01', '9999-12-31', 'كل الفترات'];
  if (p === 'year') return [to.slice(0, 4) + '-01-01', to, 'السنة ' + to.slice(0, 4)];
  if (p === 'prev') { const k = addMonths(to.slice(0, 7) + '-01', -1).slice(0, 7); return [k + '-01', lastDayOfMonth(k), monthLabel(k)]; }
  if (p === 'custom') { const f = UI.ffrom || to.slice(0, 7) + '-01', t = UI.fto || to; return [f, t, `${fmtDate(f)} ← ${fmtDate(t)}`]; }
  return [to.slice(0, 7) + '-01', to, monthLabel(to.slice(0, 7))];
}
export const periodBar = () => `${tabsBar('fp', [['month', 'هذا الشهر'], ['prev', 'الشهر الماضي'], ['year', 'هذه السنة'], ['all', 'الكل'], ['custom', 'فترة محددة']], 'month')}${(UI.fp || 'month') === 'custom' ? `<div class="row" style="margin-bottom:10px"><input type="date" class="search" style="flex:1;margin:0" value="${UI.ffrom || ''}" data-act="filter" data-arg="ffrom"><input type="date" class="search" style="flex:1;margin:0" value="${UI.fto || ''}" data-act="filter" data-arg="fto"></div>` : ''}`;

// ————— المالية —————
const finance = {
  title: 'الحسابات المالية',
  render() {
    const tab = tabVal('fn', 'sum'); const bar = tabsBar('fn', [['sum', 'الملخص'], ['tx', 'الحركات'], ['cost', 'التكاليف'], ['asset', 'الأصول والمعدات']], 'sum');
    const [from, to, label] = period();
    if (tab === 'tx') {
      const typ = tabVal('ftx', 'all'); let tx = C.txIn(from, to).sort((a, b) => (a.date < b.date ? 1 : -1)); if (typ !== 'all') tx = tx.filter(t => t.type === typ);
      return bar + periodBar() + `<div class="row" style="margin-bottom:8px"><button class="btn small" data-add="transactions" data-preset='{"type":"expense"}'>＋ مصروف</button><button class="btn small ghost" data-add="transactions" data-preset='{"type":"income"}'>＋ إيراد</button></div>` + tabsBar('ftx', [['all', 'الكل'], ['expense', 'مصروفات'], ['income', 'إيرادات']], 'all') + section(`الحركات — ${label}`, tx.map(txRow).join('') || empty('لا حركات في هذه الفترة'));
    }
    if (tab === 'cost') {
      const fs = C.flocks().filter(f => C.birdDays(f, from > '1900' ? from : f.startDate, to < '2999' ? to : todayStr()) > 0 || true).filter(f => C.flockEconomics(f).cost.total > 0 || C.stateNow(f).count > 0);
      const rows = fs.map(f => { const e = C.flockEconomics(f); const s = C.stateNow(f); return [esc(C.flockLabel(f)), fmt(s.intake), fmt(e.cost.total, 0), e.perBirdIntake != null ? fmt(e.perBirdIntake, 2) : '—', fmt(e.rev, 0), `<span style="color:${e.profit >= 0 ? 'var(--g2)' : 'var(--red)'}">${fmt(e.profit, 0)}</span>`]; });
      const eg = C.eggCost(addDays(todayStr(), -29), todayStr());
      return bar + section('🐔 تكلفة المجموعات (تراكمية)', rows.length ? table(['المجموعة', 'الطيور', 'التكلفة', 'للطائر', 'الإيراد', 'الربح'], rows) + '<p class="small muted">التكلفة على أساس الاستهلاك: الأعلاف والأدوية تُحتسب عند صرفها من المخزون، مع حصة من المصروفات العامة حسب أيام الطيور.</p>' : empty('لا بيانات')) + section('🥚 تكلفة إنتاج البيضة (آخر 30 يوماً)', `<div class="kv"><span>تكلفة الدجاج المنتج (علف، أدوية، عام)</span><b>${money(eg.cost)}</b></div><div class="kv"><span>البيض المنتج</span><b>${fmt(eg.eggs)}</b></div><div class="kv"><span><b>تكلفة البيضة الواحدة</b></span><b>${eg.perEgg != null ? money(eg.perEgg, 3) : '—'}</b></div>`);
    }
    if (tab === 'asset') {
      const as = db.all('transactions').filter(t => t.isAsset && t.type === 'expense').sort((a, b) => (a.date < b.date ? 1 : -1)); const today = todayStr();
      return bar + section('🧰 الأصول والمعدات', `<div class="disclaimer">المعدات تُسجَّل كأصول ولا تُحتسب مصروفاً تشغيلياً كاملاً؛ يُوزَّع ثمنها شهرياً على عمرها الافتراضي (إهلاك).</div>` + (as.map(t => { const life = num(t.usefulLifeMonths, 36); const dep = C.assetDep(t, '0000-01-01', today); return rowItem({ icon: '🧰', title: esc(t.description || 'أصل'), sub: `${fmtDate(t.date)} · عمر ${life} شهراً · إهلاك شهري ${fmt(num(t.amount) / life, 2)}`, value: money(t.amount, 0), vsub: `القيمة الدفترية ${money(Math.max(0, num(t.amount) - dep), 0)}`, actions: t.refType ? '' : editBtns('transactions', t.id) }); }).join('') || empty('لا أصول مسجلة. اشترِ معدّة من المخزون أو سجّل مصروفاً بتصنيف «معدات».')), `<button class="btn small" data-add="transactions" data-preset='{"type":"expense","catE":"equipment"}'>＋ أصل</button>`);
    }
    const s = C.financeSummary(from, to); const ms = C.monthlySeries(6); const t = C.farmTotals();
    const cat = (obj, labels) => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div class="kv"><span>${labels[k] || k}</span><b>${money(v)}</b></div>`).join('') || '<p class="muted">—</p>';
    return bar + periodBar() + `<div class="grid g3"><div class="tile">${money(s.income, 0)}<div class="tl">الإيرادات</div></div><div class="tile">${money(s.opExp, 0)}<div class="tl">المصروفات التشغيلية</div></div><div class="tile ${s.net >= 0 ? 'good' : 'bad'}"><div class="tv">${money(s.net, 0)}</div><div class="tl">${s.net >= 0 ? 'صافي الربح' : 'صافي الخسارة'}</div></div></div>
    <div class="row" style="margin:10px 0"><button class="btn small" data-add="transactions" data-preset='{"type":"expense"}'>＋ مصروف</button><button class="btn small ghost" data-add="transactions" data-preset='{"type":"income"}'>＋ إيراد</button></div>
    ${section(`ملخص ${label}`, `<div class="kv"><span>إجمالي الإيرادات</span><b>${money(s.income)}</b></div><div class="kv"><span>إجمالي المصروفات التشغيلية</span><b>${money(s.opExp)}</b></div><div class="kv"><span><b>صافي الربح / الخسارة</b></span><b style="color:${s.net >= 0 ? 'var(--g2)' : 'var(--red)'}">${money(s.net)}</b></div><div class="kv"><span>مشتريات أصول ومعدات (غير محتسبة كمصروف)</span><b>${money(s.assetBuy)}</b></div><div class="kv"><span>إهلاك الأصول للفترة</span><b>${money(s.dep)}</b></div><div class="kv"><span>صافي الربح بعد الإهلاك</span><b>${money(s.netAfterDep)}</b></div>`)}
    ${section('المصروفات حسب التصنيف', cat(s.expBy, EXP_CATS))}${section('الإيرادات حسب التصنيف', cat(s.incomeBy, INC_CATS))}
    ${section('📊 آخر 6 أشهر', groupedBars({ labels: ms.map(m => MONTHS[+m.key.slice(5) - 1].slice(0, 4)), series: [{ name: 'إيرادات', values: ms.map(m => m.income), color: '#2f6b3a' }, { name: 'مصروفات', values: ms.map(m => m.exp), color: '#c0392b' }] }))}
    <div class="card"><div class="kv"><span>تكلفة الطائر (متوسط المجموعات النشطة)</span><b>${(() => { const a = C.activeFlocks().map(f => C.flockEconomics(f).perBirdAlive).filter(x => x != null); return a.length ? money(sum(a) / a.length) : '—'; })()}</b></div></div>`;
  }
};

// ————— اليوميات —————
const journal = {
  title: 'سجل الملاحظات اليومية',
  render() {
    const q = (tabVal('jq', '') || '').trim(); const fid = tabVal('jf', ''); const tag = tabVal('jt', '');
    let list = db.all('journal').sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || '') > (a.createdAt || '') ? 1 : -1));
    if (q) list = list.filter(j => (j.text || '').includes(q)); if (fid) list = list.filter(j => j.flockId === fid); if (tag) list = list.filter(j => (j.tags || []).includes(tag));
    return `<div class="row" style="margin-bottom:8px"><button class="btn" data-add="journal">＋ ملاحظة جديدة</button></div><input class="search" placeholder="بحث في الملاحظات…" value="${esc(q)}" data-act="filter" data-arg="jq">
    <div class="row" style="margin-bottom:10px"><select class="search" style="flex:1;margin:0" data-act="filter" data-arg="jf"><option value="">كل المجموعات</option>${C.flocks().map(f => `<option value="${f.id}" ${fid === f.id ? 'selected' : ''}>${esc(C.flockLabel(f))}</option>`).join('')}</select><select class="search" style="flex:1;margin:0" data-act="filter" data-arg="jt"><option value="">كل التصنيفات</option>${JOURNAL_TAGS.map(t => `<option ${tag === t ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    ${list.map(j => `<div class="card"><div class="row between"><b>${fmtDate(j.date)}</b><span>${editBtns('journal', j.id)}</span></div><div class="small muted">${j.flockId ? esc(fl(j.flockId)) : 'عام'}${j.temp != null ? ' · ' + j.temp + '°م' : ''}${j.weather ? ' · ' + esc(j.weather) : ''}</div><div>${(j.tags || []).map(t => chip(t)).join('')}</div><p style="white-space:pre-wrap;margin:6px 0">${esc(j.text)}</p>${photoStrip(j.photos)}</div>`).join('') || empty('لا ملاحظات. دوّن ما تلاحظه يومياً: سلوك الطيور، الطقس، أي حدث غير اعتيادي.')}`;
  }
};

// ————— الحاسبات —————
const inp = (id, label, o = {}) => `<div class="f ${o.half === false ? '' : 'half'}"><label>${label}</label><input id="c_${id}" type="${o.type || 'number'}" step="any" inputmode="${o.type === 'date' ? '' : 'decimal'}" value="${o.v ?? ''}"></div>`;
const CALCS = [
  { id: 'age', icon: '🐥', title: 'حاسبة عمر الكتكوت', fields: [inp('d', 'تاريخ الفقس', { type: 'date', v: '' })], run: v => (v.d ? `<b>${ageLabel(Math.max(0, diffDays(v.d, todayStr())))}</b><br>العلف المناسب: ${C.expectedFeed({ type: 'layer' }, diffDays(v.d, todayStr()))}` : 'أدخل التاريخ') },
  { id: 'hatch', icon: '🐣', title: 'حاسبة موعد الفقس', fields: [inp('d', 'تاريخ دخول الفقاسة', { type: 'date' }), `<div class="f half"><label>النوع</label><select id="c_sp">${Object.entries(SPECIES).map(([k, n]) => `<option value="${n}">${k} (${n} يوماً)</option>`).join('')}</select></div>`], run: v => { if (!v.d) return 'أدخل التاريخ'; const n = num(v.sp, 21); const h = addDays(v.d, n); return `الفقس المتوقع: <b>${fmtDate(h)}</b> (بعد ${diffDays(todayStr(), h)} يوم)<br>النقل لسلة الفقس: <b>${fmtDate(addDays(h, -3))}</b><br>فحص التسليط: ${[7, 14].map(x => fmtDate(addDays(v.d, x))).join(' و ')}`; } },
  { id: 'hr', icon: '📈', title: 'حاسبة نسبة الفقس', fields: [inp('e', 'عدد البيض'), inp('f', 'المخصب (اختياري)'), inp('h', 'الفاقس')], run: v => (num(v.e) > 0 ? `نسبة الفقس من الكل: <b>${fmtPct((num(v.h) / num(v.e)) * 100)}</b>${num(v.f) ? `<br>من المخصب: <b>${fmtPct((num(v.h) / num(v.f)) * 100)}</b><br>نسبة الإخصاب: <b>${fmtPct((num(v.f) / num(v.e)) * 100)}</b>` : ''}` : 'أدخل عدد البيض') },
  { id: 'lay', icon: '🥚', title: 'حاسبة نسبة إنتاج البيض', fields: [inp('e', 'عدد البيض الكلي'), inp('n', 'عدد الدجاجات'), inp('d', 'عدد الأيام', { v: 1 })], run: v => (num(v.n) > 0 && num(v.d) > 0 ? `نسبة الإنتاج: <b>${fmtPct((num(v.e) / (num(v.n) * num(v.d))) * 100)}</b><br>المتوسط اليومي: <b>${fmt(num(v.e) / num(v.d), 1)}</b> بيضة` : 'أدخل البيانات') },
  { id: 'mort', icon: '💀', title: 'حاسبة نسبة النفوق', fields: [inp('i', 'العدد الابتدائي'), inp('d', 'عدد النافق')], run: v => (num(v.i) > 0 ? `نسبة النفوق: <b>${fmtPct((num(v.d) / num(v.i)) * 100, 2)}</b><br>نسبة البقاء: <b>${fmtPct(100 - (num(v.d) / num(v.i)) * 100, 2)}</b>` : 'أدخل العدد الابتدائي') },
  { id: 'avg', icon: '⚖️', title: 'حاسبة متوسط الوزن', fields: [inp('t', 'إجمالي وزن العينة (غرام)'), inp('n', 'عدد الطيور الموزونة'), inp('p', 'العمر الحالي بالأيام (اختياري)')], run: v => { if (!(num(v.n) > 0)) return 'أدخل البيانات'; const a = num(v.t) / num(v.n); const ref = num(v.p) ? C.refWeight({ type: 'layer', standardKey: 'layer' }, num(v.p)) : null; return `المتوسط: <b>${fmt(a, 1)} غ</b>${ref ? `<br>المرجع التقريبي للبياض: ${fmt(ref, 0)} غ (${fmt((a / ref) * 100, 0)}%)` : ''}`; } },
  { id: 'feed', icon: '🌾', title: 'حاسبة استهلاك العلف', fields: [inp('n', 'عدد الطيور'), inp('g', 'غرام/طائر/يوم', { v: 110 }), inp('d', 'عدد الأيام', { v: 30 }), inp('p', 'سعر الكجم')], run: v => { const kg = (num(v.n) * num(v.g) * num(v.d)) / 1000; return `الكمية: <b>${fmt(kg, 1)} كجم</b> (${fmt(kg / 25, 1)} كيس 25 كجم)${num(v.p) ? `<br>التكلفة: <b>${money(kg * num(v.p))}</b>` : ''}<br>اليومي: ${fmt((num(v.n) * num(v.g)) / 1000, 2)} كجم`; } },
  { id: 'bird', icon: '🐔', title: 'حاسبة تكلفة تربية الطائر', fields: [inp('b', 'ثمن شراء الطيور'), inp('f', 'العلف'), inp('m', 'الأدوية واللقاحات'), inp('o', 'مصروفات أخرى'), inp('n', 'عدد الطيور'), inp('l', 'النافق')], run: v => { const tot = num(v.b) + num(v.f) + num(v.m) + num(v.o); return num(v.n) > 0 ? `الإجمالي: <b>${money(tot)}</b><br>تكلفة الطائر (الابتدائي): <b>${money(tot / num(v.n))}</b><br>تكلفة الطائر الحي: <b>${money(tot / Math.max(1, num(v.n) - num(v.l)))}</b>` : 'أدخل عدد الطيور'; } },
  { id: 'egg', icon: '💰', title: 'حاسبة تكلفة البيضة', fields: [inp('f', 'تكلفة العلف'), inp('o', 'تكاليف أخرى'), inp('e', 'عدد البيض المنتج'), inp('p', 'سعر بيع البيضة')], run: v => { if (!(num(v.e) > 0)) return 'أدخل عدد البيض'; const c = (num(v.f) + num(v.o)) / num(v.e); return `تكلفة البيضة: <b>${money(c, 3)}</b>${num(v.p) ? `<br>الربح للبيضة: <b>${money(num(v.p) - c, 3)}</b><br>الربح الكلي: <b>${money((num(v.p) - c) * num(v.e))}</b>` : ''}`; } },
  { id: 'profit', icon: '📊', title: 'حاسبة الأرباح', fields: [inp('r', 'الإيرادات'), inp('c', 'التكاليف')], run: v => { const p = num(v.r) - num(v.c); return `الربح: <b style="color:${p >= 0 ? 'var(--g2)' : 'var(--red)'}">${money(p)}</b>${num(v.r) > 0 ? `<br>هامش الربح: <b>${fmtPct((p / num(v.r)) * 100)}</b>` : ''}${num(v.c) > 0 ? `<br>العائد على التكلفة: <b>${fmtPct((p / num(v.c)) * 100)}</b>` : ''}`; } }
];
const tools = {
  title: 'الحاسبات والأدوات',
  render() { return CALCS.map(c => `<details class="dz" data-calc="${c.id}"><summary>${c.icon} ${c.title}</summary><div class="form" style="margin-bottom:10px">${c.fields.join('')}</div><div class="info" id="r_${c.id}">—</div></details>`).join(''); },
  after(el) {
    for (const c of CALCS) {
      const d = el.querySelector(`[data-calc="${c.id}"]`); const upd = () => { const v = {}; d.querySelectorAll('[id^="c_"]').forEach(i => (v[i.id.slice(2)] = i.value)); d.querySelector('.info').innerHTML = c.run(v); };
      d.addEventListener('input', upd); d.addEventListener('change', upd); upd();
    }
  }
};

// ————— البحث الشامل —————
const SEARCH = [
  ['flocks', '🐔', r => C.flockLabel(r), r => [r.name, r.code, r.breed, r.notes], r => `#/flock/${r.id}`], ['journal', '📝', r => `يومية ${fmtDate(r.date)}`, r => [r.text, r.weather, ...(r.tags || [])], () => '#/journal'],
  ['health', '🩺', r => `حالة صحية — ${fl(r.flockId)}`, r => [r.diagnosis, r.vet, r.notes, ...(r.symResp || []), ...(r.symDig || []), ...(r.symSkin || []), ...(r.symGen || [])], () => '#/health'], ['treatments', '💊', r => r.drug, r => [r.drug, r.dose, r.notes], () => '#/health'],
  ['transactions', '💰', r => r.description || r.category, r => [r.description, r.notes, r.category], () => '#/finance'], ['inventory', '📦', r => r.name, r => [r.name, r.manufacturer, r.notes], () => '#/inventory'], ['suppliers', '🚚', r => r.name, r => [r.name, r.phone, r.address], () => '#/inventory'],
  ['roosters', '🐓', r => r.tag, r => [r.tag, r.breed, r.color, r.feather, r.notes], () => '#/breeding'], ['cycles', '🐣', r => `دورة #${r.number}`, r => [r.breed, r.notes, String(r.number)], () => '#/incubation'], ['vaccinations', '💉', r => r.name, r => [r.name, r.notes], () => '#/vacc'],
  ['eggLogs', '🥚', r => `بيض ${fmtDate(r.date)}`, r => [r.notes], () => '#/eggs'], ['weights', '⚖️', r => `وزن ${fmtDate(r.date)}`, r => [r.notes], () => '#/flocks'], ['reminders', '⏰', r => r.title, r => [r.title, r.notes], () => '#/alerts']
];
const search = {
  title: 'بحث شامل',
  render() {
    const q = (tabVal('sq', '') || '').trim(); let out = '';
    if (q.length >= 2) for (const [store, icon, title, fields, link] of SEARCH) { const hits = db.all(store).filter(r => fields(r).some(x => x && String(x).includes(q))); if (hits.length) out += section(`${icon} ${STORE_LABEL[store]} (${hits.length})`, hits.slice(0, 15).map(r => rowItem({ icon, title: esc(title(r)), sub: esc(fields(r).filter(Boolean).join(' · ').slice(0, 80)), attrs: `data-go="${link(r)}"` })).join('')); }
    return `<input class="search" autofocus placeholder="ابحث في كل السجلات (مجموعات، ملاحظات، أمراض، مصروفات…)" value="${esc(q)}" data-act="filter" data-arg="sq">${q.length < 2 ? '<p class="muted center">اكتب حرفين على الأقل</p>' : out || empty('لا نتائج')}`;
  },
  after(el) { const i = el.querySelector('input'); if (i && !i.value) i.focus(); }
};

// ————— الإعدادات والنسخ الاحتياطي —————
const CURR = ['₪', '$', '€', 'د.أ', 'ج.م', 'ر.س', 'د.إ', 'د.ك', 'ل.س'];
ACTS.farmCfg = () => openForm({
  title: 'إعدادات المزرعة', values: { farmName: C.S('farmName'), currency: C.S('currency'), stageChickDays: C.S('stageChickDays'), stageAdultDays: C.S('stageAdultDays'), allocateOverhead: !!C.S('allocateOverhead') },
  fields: [{ type: 'text', key: 'farmName', label: 'اسم المزرعة', required: true }, { type: 'text', key: 'currency', label: 'رمز العملة', required: true, hint: 'الافتراضي ₪ — اكتب أي رمز تريده', suggest: () => CURR }, { type: 'number', key: 'stageChickDays', label: 'نهاية مرحلة الكتاكيت (يوم)', min: 7, half: true }, { type: 'number', key: 'stageAdultDays', label: 'بداية مرحلة البالغ (يوم)', min: 30, half: true, hint: 'بين المرحلتين: «نامي»' }, { type: 'check', key: 'allocateOverhead', label: 'توزيع المصروفات العامة (كهرباء…) على المجموعات حسب أيام الطيور' }],
  onSubmit: async v => { if (v.stageAdultDays <= v.stageChickDays) return 'بداية البالغ يجب أن تكون بعد نهاية الكتاكيت'; for (const k of ['farmName', 'currency', 'stageChickDays', 'stageAdultDays', 'allocateOverhead']) await db.setSetting(k, v[k]); toast('تم الحفظ ✓', 'ok'); }
});
ACTS.userForm = id => {
  const u = id ? db.get('users', id) : null; const first = !db.all('users').length;
  openForm({
    title: u ? 'تعديل مستخدم' : 'إضافة مستخدم', values: u || { role: first ? 'admin' : 'editor' }, fields: [{ type: 'text', key: 'name', label: 'الاسم', required: true }, { type: 'select', key: 'role', label: 'الصلاحية', options: Object.entries(ROLES), required: true }, { type: 'text', key: 'pin', label: u ? 'رمز سري جديد (اتركه فارغاً للإبقاء)' : 'الرمز السري (4 أرقام فأكثر)', required: !u, hint: 'يُخزَّن مشفّراً (SHA-256) ولا يُحفظ كنص' }, { type: 'info', html: first ? 'سيصبح أول مستخدم مديراً، وسيُطلب تسجيل الدخول لاحقاً عند فتح التطبيق.' : '' }],
    onSubmit: async v => {
      if (v.pin && v.pin.length < 4) return 'الرمز السري 4 أحرف على الأقل'; if (u && u.role === 'admin' && v.role !== 'admin' && db.all('users').filter(x => x.role === 'admin').length < 2) return 'يجب أن يبقى مدير واحد على الأقل';
      if (first && v.role !== 'admin') return 'أول مستخدم يجب أن يكون مديراً';
      const rec = await db.put('users', { ...(u || {}), name: v.name, role: v.role, pinHash: v.pin ? await sha256(v.pin) : u.pinHash }); if (first) { session.user = rec; sessionStorage.setItem('uid', rec.id); } toast('تم الحفظ ✓', 'ok');
    }
  });
};
ACTS.delUser = async id => { const u = db.get('users', id); if (u.role === 'admin' && db.all('users').filter(x => x.role === 'admin').length < 2) return alertDlg('لا يمكن حذف المدير الوحيد.'); if (!(await confirmDlg(`حذف المستخدم «${u.name}»؟`, { danger: true, ok: 'حذف' }))) return; await db.purge('users', id); if (session.user?.id === id) ACTS.logout(); };
ACTS.backup = async () => { const data = await db.exportAll(true); download(new Blob([JSON.stringify(data)], { type: 'application/json' }), `mazra3ti-backup-${todayStr()}.json`); await db.setSetting('lastBackup', new Date().toISOString()); toast('تم تنزيل النسخة الاحتياطية ✓', 'ok'); };
ACTS.restore = () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { const obj = JSON.parse(await i.files[0].text()); openForm({ title: 'استيراد نسخة احتياطية', submit: 'استيراد', values: { mode: 'merge' }, fields: [{ type: 'info', html: `ملف بتاريخ ${fmtDate((obj.exportedAt || '').slice(0, 10))}.` }, { type: 'select', key: 'mode', label: 'طريقة الاستيراد', required: true, options: [['merge', 'دمج مع بياناتي الحالية (الأحدث يفوز) — مناسب للمزامنة بين جهازين'], ['replace', 'استبدال كل بياناتي بالنسخة (يمسح الحالي)']] }], onSubmit: async v => { if (v.mode === 'replace' && !(await confirmDlg('سيتم مسح كل البيانات الحالية واستبدالها. متابعة؟', { danger: true, ok: 'استبدال' }))) return 'أُلغي'; const r = await db.importAll(obj, v.mode); toast(`تم الاستيراد: ${r.added} جديد، ${r.updated} محدَّث`, 'ok'); } }); } catch (e) { alertDlg(e.message || 'ملف غير صالح'); } }; i.click(); };
ACTS.exportXlsx = () => {
  const sheets = [];
  const add = (name, store, cols) => { const rows = [cols.map(c => c[0])]; for (const r of db.all(store)) rows.push(cols.map(c => c[1](r))); sheets.push({ name, rows }); };
  add('المجموعات', 'flocks', [['الرقم', r => r.code], ['الاسم', r => r.name], ['السلالة', r => r.breed], ['تاريخ البدء', r => r.startDate], ['العدد الابتدائي', r => r.initialCount], ['الحالي', r => C.stateNow(r).count], ['الحالة', r => r.status]]);
  add('حركات القطيع', 'flockEvents', [['المجموعة', r => fl(r.flockId)], ['التاريخ', r => r.date], ['النوع', r => r.type], ['العدد', r => r.qty], ['السبب', r => r.cause], ['المبلغ', r => r.total]]);
  add('الأوزان', 'weights', [['المجموعة', r => fl(r.flockId)], ['التاريخ', r => r.date], ['المتوسط غ', r => r.avgWeight], ['العينة', r => r.sampleSize]]);
  add('البيض', 'eggLogs', [['المجموعة', r => fl(r.flockId)], ['التاريخ', r => r.date], ['الدجاجات', r => r.hens], ['سليم', r => r.good], ['مكسور', r => r.broken], ['متسخ', r => r.dirty], ['للتفريخ', r => r.hatching], ['مباع', r => r.sold], ['منزلي', r => r.home]]);
  add('المالية', 'transactions', [['التاريخ', r => r.date], ['النوع', r => (r.type === 'income' ? 'إيراد' : 'مصروف')], ['التصنيف', r => (r.type === 'income' ? INC_CATS : EXP_CATS)[r.category]], ['المبلغ', r => r.amount], ['الوصف', r => r.description], ['أصل', r => (r.isAsset ? 'نعم' : '')]]);
  add('المخزون', 'inventory', [['الصنف', r => r.name], ['التصنيف', r => r.category], ['الرصيد', r => C.itemStock(r.id)], ['الوحدة', r => r.unit]]);
  download(makeXlsx(sheets), `mazra3ti-data-${todayStr()}.xlsx`); toast('تم التصدير ✓', 'ok');
};
ACTS.wipe = async () => { if (!(await confirmDlg('سيتم حذف كل بيانات المزرعة نهائياً من هذا الجهاز. أخذ نسخة احتياطية أولاً موصى به.', { danger: true, ok: 'مسح كل شيء', title: 'تحذير' }))) return; if (!(await confirmDlg('هل أنت متأكد تماماً؟ لا يمكن التراجع.', { danger: true, ok: 'نعم، امسح' }))) return; await db.wipeAll(); sessionStorage.clear(); location.hash = '#/dashboard'; location.reload(); };
ACTS.restoreTrash = async arg => { const ts = arg; let n = 0; for (const s of Object.keys(STORE_LABEL)) for (const r of db.all(s, true)) if (r.deletedAt === ts) { await db.restore(s, r.id); n++; } toast(`استُرجع ${n} سجل ✓`, 'ok'); };
ACTS.purgeTrash = async () => { if (!(await confirmDlg('حذف نهائي لكل ما في السلة؟', { danger: true, ok: 'حذف نهائي' }))) return; for (const s of Object.keys(STORE_LABEL)) for (const r of db.all(s, true)) if (r.deletedAt) await db.purge(s, r.id); toast('أُفرغت السلة', 'ok'); };
ACTS.stdForm = () => { };

const settings = {
  title: 'الإعدادات والنسخ الاحتياطي',
  render() {
    const tab = tabVal('st', 'gen'); const bar = tabsBar('st', [['gen', 'عام'], ['data', 'البيانات'], ['users', 'المستخدمون'], ['trash', 'السلة والسجل']], 'gen');
    if (tab === 'users') {
      const us = db.all('users'); return bar + section('👥 المستخدمون والصلاحيات', (us.map(u => rowItem({ icon: '👤', title: esc(u.name) + (session.user?.id === u.id ? ' ' + chip('أنت') : ''), sub: ROLES[u.role], actions: canAdmin() ? `<button class="ib" data-act="userForm" data-arg="${u.id}">✏️</button><button class="ib" data-act="delUser" data-arg="${u.id}">🗑️</button>` : '' })).join('') || '<p class="muted">لا مستخدمين: التطبيق يعمل بدون تسجيل دخول. أضف مستخدماً لتفعيل الدخول بالرمز السري والصلاحيات.</p>') + `<p class="small muted">مدير: كل شيء · مشرف: إضافة وتعديل · مشاهد: عرض فقط. الحماية محلية على هذا الجهاز.</p>`, canAdmin() ? `<button class="btn small" data-act="userForm">＋ مستخدم</button>` : '');
    }
    if (tab === 'trash') {
      const groups = new Map(); for (const s of Object.keys(STORE_LABEL)) for (const r of db.all(s, true)) if (r.deletedAt) { const g = groups.get(r.deletedAt) || []; g.push([s, r]); groups.set(r.deletedAt, g); }
      const gl = [...groups.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 40);
      return bar + section('🗑️ سلة المحذوفات', gl.map(([ts, g]) => { const head = g.find(x => x[0] === 'flocks') || g.find(x => x[0] === 'cycles') || g[0]; const ent = ENT[head[0]]; return rowItem({ icon: '🗑️', title: esc(STORE_LABEL[head[0]] + ': ' + (ent?.title ? ent.title(head[1]) : '')), sub: `${new Date(ts).toLocaleString('ar-EG-u-nu-latn')} · ${g.length} سجل`, actions: `<button class="btn small ghost" data-act="restoreTrash" data-arg="${ts}">استرجاع</button>` }); }).join('') || empty('السلة فارغة'), gl.length ? `<button class="btn small danger" data-act="purgeTrash">إفراغ</button>` : '') + `<p class="small muted">كل تعديل وحذف يُسجَّل أيضاً في سجل التدقيق داخل النسخ الاحتياطية، فلا تضيع البيانات.</p>`;
    }
    if (tab === 'data') {
      const lb = C.S('lastBackup');
      return bar + section('💾 النسخ الاحتياطي والاستعادة', `<p class="small muted">آخر نسخة: ${lb ? new Date(lb).toLocaleString('ar-EG-u-nu-latn') : 'لا يوجد'}. النسخة تشمل كل السجلات والصور وسجل التعديلات.</p><div class="row"><button class="btn" data-act="backup">⬇️ تنزيل نسخة احتياطية</button><button class="btn ghost" data-act="restore">⬆️ استيراد نسخة</button></div>`) + section('🔄 المزامنة بين الأجهزة', `<p class="small">لا يوجد خادم سحابي في هذه النسخة (لتبقى بياناتك خاصة وتعمل دون إنترنت). للمزامنة: صدّر نسخة من جهاز ثم «استيراد ← دمج» على الجهاز الآخر؛ الأحدث تعديلاً يفوز دون فقدان البيانات.</p>`) + section('📤 تصدير', `<div class="row"><button class="btn ghost" data-act="exportXlsx">📊 كل البيانات (Excel)</button><button class="btn ghost" data-go="#/reports">📑 التقارير (PDF / Excel)</button></div>`) + section('⚠️ منطقة الخطر', `<button class="btn danger" data-act="wipe">مسح كل البيانات</button>`);
    }
    return bar + section('🏡 المزرعة', `<div class="kv"><span>الاسم</span><b>${esc(C.S('farmName'))}</b></div><div class="kv"><span>العملة</span><b>${esc(C.S('currency'))}</b></div><div class="kv"><span>نهاية الكتاكيت / بداية البالغ</span><b>${C.S('stageChickDays')} / ${C.S('stageAdultDays')} يوم</b></div><div class="kv"><span>توزيع المصروفات العامة</span><b>${C.S('allocateOverhead') ? 'نعم' : 'لا'}</b></div>`, `<button class="btn small" data-act="farmCfg">✏️ تعديل</button>`) +
      section('🏠 الحظائر', db.all('coops').map(c => rowItem({ icon: '🏠', title: esc(c.name), sub: `السعة ${c.capacity || '—'} · الطيور: ${sum(C.activeFlocks().filter(f => f.coopId === c.id), f => C.stateNow(f).count)}`, actions: editBtns('coops', c.id) })).join('') || empty('أضف حظائرك لربط المجموعات بها'), addBtn('coops')) +
      section('⚖️ منحنيات الوزن المرجعية', db.all('standards').map(s => rowItem({ icon: '📉', title: esc(s.name), sub: `${s.points.length} نقطة`, actions: editBtns('standards', s.id) })).join(''), addBtn('standards')) +
      `<div class="card"><button class="btn block" data-act="install">📲 تثبيت التطبيق على الشاشة الرئيسية</button><p class="small muted center">مزرعتي v1.0 — تعمل دون إنترنت ✓</p></div>`;
  }
};

export const VIEWS = { finance, journal, tools, search, settings };
