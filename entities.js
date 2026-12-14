// تعريف كل الكيانات (حقول النماذج، التحقق، والربط التلقائي بين الأقسام)
import * as db from './db.js';
import * as C from './calc.js';
import { todayStr, addDays, num, uniq, fmt, fmtDate, esc, sum } from './util.js';
import { openForm, toast, confirmDlg, alertDlg } from './ui.js';
import { FLOCK_TYPES, SOURCES, EVENT_TYPES, SALE_KINDS, CAUSES, FEED_TYPES, ITEM_CATS, EXP_CATS, INC_CATS, SPECIES, SYMPTOMS, JOURNAL_TAGS } from './defaults.js';

const T = (key, label, o = {}) => ({ type: 'text', key, label, ...o });
const N = (key, label, o = {}) => ({ type: 'number', key, label, ...o });
const D = (key, label, o = {}) => ({ type: 'date', key, label, ...o });
const SEL = (key, label, options, o = {}) => ({ type: 'select', key, label, options, ...o });
const TA = (key, label, o = {}) => ({ type: 'textarea', key, label, ...o });
const CK = (key, label, o = {}) => ({ type: 'check', key, label, ...o });
const CKS = (key, label, options, o = {}) => ({ type: 'checks', key, label, options, ...o });
const PH = (key, label = 'الصور') => ({ type: 'photos', key, label });
const INFO = (html, o = {}) => ({ type: 'info', key: '_i' + Math.random().toString(36).slice(2, 6), html, ...o });
const entries = o => Object.entries(o);
const today = todayStr;

export const flockOpts = () => C.flocks().slice().sort((a, b) => (a.status === 'closed') - (b.status === 'closed')).map(f => [f.id, C.flockLabel(f) + (f.status === 'closed' ? ' (مغلقة)' : '')]);
const itemOpts = (cats) => () => db.all('inventory').filter(i => !cats || cats.includes(i.category)).sort((a, b) => a.name.localeCompare(b.name, 'ar')).map(i => [i.id, `${i.name} (${ITEM_CATS[i.category]})`]);
const supplierOpts = () => db.all('suppliers').map(s => [s.id, s.name]);
const coopOpts = () => db.all('coops').map(c => [c.id, c.name]);
const cycleOpts = () => db.all('cycles').sort((a, b) => num(b.number) - num(a.number)).map(c => [c.id, `دورة #${c.number}${c.breed ? ' — ' + c.breed : ''} (${fmtDate(c.setDate)})`]);
const healthOpts = () => db.all('health').map(h => [h.id, `${C.flockLabel(db.get('flocks', h.flockId))} — ${fmtDate(h.startDate)}`]);
const nextCode = () => { let n = db.all('flocks').length + 1; const codes = new Set(db.all('flocks').map(f => f.code)); while (codes.has('G-' + String(n).padStart(3, '0'))) n++; return 'G-' + String(n).padStart(3, '0'); };
const nextCycleNo = () => Math.max(0, ...db.all('cycles').map(c => num(c.number))) + 1;
const past = (v, label) => (v && v > today() ? `«${label}» لا يمكن أن يكون في المستقبل` : null);

export const STORE_LABEL = { coops: 'حظيرة', flocks: 'مجموعة', flockEvents: 'حركة قطيع', weights: 'وزن', standards: 'منحنى وزن', inventory: 'صنف مخزون', moves: 'حركة مخزون', suppliers: 'مورّد', waterLogs: 'سجل مياه', health: 'سجل صحي', treatments: 'علاج', vaccSchedule: 'قالب تحصين', vaccinations: 'تحصين', eggLogs: 'إنتاج بيض', roosters: 'ديك', breedGroups: 'مجموعة تزاوج', matings: 'تزاوج', incubators: 'فقاسة', cycles: 'دورة تفريخ', candlings: 'فحص تسليط', incLogs: 'سجل فقاسة', transactions: 'حركة مالية', journal: 'يومية', reminders: 'تذكير', users: 'مستخدم' };

export async function generateVaccPlan(f) {
  const age = C.flockAge(f); let n = 0;
  const ex = db.all('vaccinations').filter(v => v.flockId === f.id);
  for (const s of db.all('vaccSchedule').sort((a, b) => num(a.ageDays) - num(b.ageDays))) {
    if (num(s.ageDays) < age || ex.some(v => v.name === s.name)) continue;
    await db.put('vaccinations', { flockId: f.id, name: s.name, plannedDate: addDays(f.startDate, num(s.ageDays) - num(f.ageAtStart)), status: 'planned', route: s.route || '', dose: s.doseNote || '', scheduleId: s.id }); n++;
  }
  return n;
}

export const ENT = {
  coops: { label: 'حظيرة', title: r => r.name, fields: () => [T('name', 'اسم الحظيرة', { required: true }), N('capacity', 'السعة (عدد الطيور)', { min: 0 }), TA('notes', 'ملاحظات')] },
  suppliers: { label: 'مورّد', title: r => r.name, fields: () => [T('name', 'اسم المورّد', { required: true }), T('phone', 'الهاتف'), T('address', 'العنوان'), TA('notes', 'ملاحظات')] },

  flocks: {
    label: 'مجموعة', title: r => C.flockLabel(r),
    fields: () => [
      T('code', 'رقم المجموعة', { half: true, default: nextCode }), T('name', 'اسم المجموعة', { required: true, half: true, placeholder: 'مثال: كتاكيت الربيع' }),
      T('breed', 'السلالة', { half: true, suggest: () => uniq(db.all('flocks').map(f => f.breed).filter(Boolean)) }),
      SEL('type', 'نوع الدجاج', entries(FLOCK_TYPES), { required: true, default: 'layer', half: true }),
      SEL('source', 'مصدر المجموعة', entries(SOURCES), { required: true, default: 'purchase' }),
      SEL('cycleId', 'من دورة التفريخ (اختياري)', cycleOpts, { show: v => v.source === 'hatch' }),
      D('startDate', 'تاريخ الفقس / الشراء', { required: true, default: today }),
      N('ageAtStart', 'عمر الطيور وقت الشراء (أيام)', { min: 0, default: 0, show: v => v.source !== 'hatch', hint: 'اتركه 0 للكتاكيت بعمر يوم' }),
      N('initialCount', 'العدد الابتدائي', { required: true, min: 0 }),
      N('initialMales', 'عدد الذكور (إن عُرف)', { min: 0, half: true }), N('initialFemales', 'عدد الإناث (إن عُرف)', { min: 0, half: true }),
      SEL('coopId', 'الحظيرة / مكان التربية', coopOpts, { hint: 'أضف الحظائر من الإعدادات' }),
      N('initialWeight', 'الوزن الابتدائي للطائر (غرام)', { min: 0 }),
      N('unitPrice', 'سعر شراء الطائر الواحد', { min: 0, show: v => v.source === 'purchase', note: v => (v.unitPrice && v.initialCount ? `إجمالي الشراء: <b>${fmt(v.unitPrice * v.initialCount, 2)}</b>` : '') }),
      SEL('supplierId', 'المورّد', supplierOpts, { show: v => v.source === 'purchase' }),
      SEL('standardKey', 'منحنى الوزن المرجعي', () => db.all('standards').map(s => [s.key, s.name]), { hint: 'إن تُرك فارغاً يُختار حسب النوع' }),
      SEL('status', 'الحالة', [['active', 'نشطة'], ['closed', 'مغلقة (منتهية)']], { show: v => !!v.id }),
      CK('_plan', 'إنشاء جدول التحصينات تلقائياً من القالب', { show: v => !v.id, default: true }),
      PH('photos', 'صور المجموعة'), TA('notes', 'ملاحظات')
    ],
    validate: v => past(v.startDate, 'تاريخ الفقس/الشراء') || (num(v.initialMales) + num(v.initialFemales) > num(v.initialCount) ? 'مجموع الذكور والإناث أكبر من العدد الابتدائي' : null) || (!v.id && num(v.initialCount) < 1 ? 'العدد الابتدائي يجب أن يكون 1 على الأقل' : null),
    after: async (f, old, v) => {
      const price = f.source === 'purchase' ? num(f.unitPrice) * num(f.initialCount) : 0;
      await db.syncLinked('transactions', 'flock', f.id, price > 0 ? { type: 'expense', category: 'chicks', date: f.startDate, amount: price, flockId: f.id, supplierId: f.supplierId || '', description: `شراء ${f.initialCount} طائر — ${f.name}` } : null);
      if (f.cycleId && f.source === 'hatch') { const c = db.get('cycles', f.cycleId); if (c && c.flockId !== f.id) await db.put('cycles', { ...c, flockId: f.id }); }
      if (v._plan && !old) { const n = await generateVaccPlan(f); if (n) toast(`أُنشئ جدول تحصينات: ${n} موعد`); }
    }
  },

  weights: {
    label: 'وزن', title: r => `وزن ${fmtDate(r.date)}`,
    fields: () => [SEL('flockId', 'المجموعة', flockOpts, { required: true }), D('date', 'التاريخ', { required: true, default: today, half: true }), N('sampleSize', 'عدد الطيور التي وُزنت', { min: 1, half: true, hint: 'عينة أو كل المجموعة' }),
      N('avgWeight', 'متوسط وزن الطائر (غرام)', { min: 0, half: true }), N('totalWeight', 'أو: إجمالي وزن العينة (غرام)', { min: 0, half: true, note: v => (!v.avgWeight && v.totalWeight && v.sampleSize ? `المتوسط = <b>${fmt(v.totalWeight / v.sampleSize, 1)}</b> غ` : '') }), TA('notes', 'ملاحظات', { rows: 2 })],
    validate: v => past(v.date, 'التاريخ') || (!num(v.avgWeight) && !(num(v.totalWeight) && num(v.sampleSize)) ? 'أدخل متوسط الوزن، أو إجمالي وزن العينة مع عدد الطيور' : null),
    prepare: v => ({ ...v, avgWeight: num(v.avgWeight) || num(v.totalWeight) / num(v.sampleSize) })
  },

  standards: {
    label: 'منحنى وزن', title: r => r.name,
    fields: () => [T('name', 'اسم المنحنى (السلالة)', { required: true }), TA('pointsText', 'نقاط الوزن: سطر لكل نقطة بالشكل  عمر_بالأيام:وزن_بالغرام', { rows: 8, required: true, hint: 'مثال:\n0:40\n21:200\n42:700' })],
    toValues: r => ({ ...r, pointsText: (r.points || []).map(p => p.join(':')).join('\n') }),
    validate: v => (parsePoints(v.pointsText).length < 2 ? 'أدخل نقطتين على الأقل بالصيغة يوم:غرام' : null),
    prepare: (v, old) => ({ ...v, key: old?.key || 'std_' + Date.now().toString(36), points: parsePoints(v.pointsText) })
  },

  inventory: {
    label: 'صنف', title: r => r.name,
    fields: () => [T('name', 'اسم المنتج', { required: true }), SEL('category', 'التصنيف', entries(ITEM_CATS), { required: true, default: 'feed' }),
      SEL('feedType', 'نوع العلف', FEED_TYPES.map(x => [x, x]), { show: v => v.category === 'feed' }), T('manufacturer', 'الشركة المصنّعة'),
      T('unit', 'الوحدة', { show: v => v.category !== 'feed', placeholder: 'عبوة، لتر، قطعة…' }), N('minStock', 'حد التنبيه (أقل كمية مسموحة)', { min: 0, hint: 'عند الوصول لهذه الكمية يظهر تنبيه' }), TA('notes', 'ملاحظات', { rows: 2 })],
    prepare: v => ({ ...v, unit: v.category === 'feed' ? 'كجم' : v.unit || 'وحدة' })
  },

  moves: {
    label: 'حركة مخزون', title: r => `${r.dir === 'in' ? 'شراء' : 'صرف'} ${fmtDate(r.date)}`,
    fields: v => v.dir === 'in' ? [
      SEL('itemId', 'الصنف', itemOpts(), { required: true, hint: 'لإضافة صنف جديد استخدم زر «＋ صنف» في صفحة المخزون' }), D('date', 'تاريخ الشراء', { required: true, default: today, half: true }),
      N('qty', 'الكمية', { required: true, min: 0.001, half: true }), N('unitPrice', 'سعر الوحدة', { min: 0, half: true, note: x => (x.qty && x.unitPrice ? `الإجمالي: <b>${fmt(x.qty * x.unitPrice, 2)}</b>` : '') }),
      SEL('supplierId', 'المورّد', supplierOpts, { half: true }), N('usefulLifeMonths', 'العمر الافتراضي للمعدّة (أشهر)', { min: 1, default: 36, show: x => db.get('inventory', x.itemId)?.category === 'equipment', hint: 'لحساب الإهلاك — لا تُحتسب المعدّة كمصروف تشغيلي كامل' }), TA('note', 'ملاحظات', { rows: 2 })
    ] : [
      SEL('itemId', 'الصنف', itemOpts(), { required: true, note: x => (x.itemId ? `المتوفر: <b>${fmt(C.itemStock(x.itemId), 2)}</b> ${db.get('inventory', x.itemId)?.unit || ''}` : '') }), D('date', 'التاريخ', { required: true, default: today, half: true }),
      N('qty', 'الكمية المصروفة', { required: true, min: 0.001, half: true }), SEL('flockId', 'المجموعة المستهلِكة', flockOpts, { required: false }),
      SEL('reason', 'السبب', [['consumption', 'استهلاك'], ['waste', 'تالف / منتهي الصلاحية'], ['adjust', 'تسوية جرد']], { default: 'consumption' }), TA('note', 'ملاحظات', { rows: 2 })
    ],
    validate: (v, old) => {
      if (past(v.date, 'التاريخ')) return past(v.date, 'التاريخ');
      if (v.dir === 'out') { const avail = C.itemStock(v.itemId) + (old && old.dir === 'out' && old.itemId === v.itemId ? num(old.qty) : 0); if (num(v.qty) > avail + 1e-9) return `الكمية أكبر من المتوفر في المخزون (${fmt(avail, 2)})`; if (v.reason === 'consumption' && !v.flockId) return 'اختر المجموعة التي استهلكت الصنف'; }
      return null;
    },
    prepare: v => ({ ...v, flockId: v.dir === 'out' ? v.flockId : '' }),
    after: async (m) => {
      if (m.dir !== 'in') return; const it = db.get('inventory', m.itemId); const amount = num(m.qty) * num(m.unitPrice);
      const cat = { feed: 'feed', supplement: 'feed', medicine: 'medicine', vaccine: 'medicine', equipment: 'equipment', other: 'other' }[it.category];
      await db.syncLinked('transactions', 'move', m.id, amount > 0 ? { type: 'expense', category: cat, date: m.date, amount, supplierId: m.supplierId || '', isAsset: it.category === 'equipment', usefulLifeMonths: it.category === 'equipment' ? num(m.usefulLifeMonths, 36) : null, stockPurchase: ['feed', 'supplement', 'medicine', 'vaccine'].includes(it.category), description: `شراء ${fmt(m.qty, 2)} ${it.unit} من ${it.name}` } : null);
    }
  },

  waterLogs: { label: 'سجل مياه', title: r => `مياه ${fmtDate(r.date)}`, fields: () => [SEL('flockId', 'المجموعة', flockOpts, { required: true }), D('date', 'التاريخ', { required: true, default: today, half: true }), N('liters', 'الكمية المستهلكة (لتر)', { min: 0, half: true, required: true }), TA('note', 'ملاحظات (لون، رائحة، مصدر…)', { rows: 2 })], validate: v => past(v.date, 'التاريخ') },

  health: {
    label: 'سجل صحي', title: r => `حالة صحية ${fmtDate(r.startDate)}`,
    fields: () => [SEL('flockId', 'المجموعة المصابة', flockOpts, { required: true }), D('startDate', 'تاريخ ظهور المرض', { required: true, default: today, half: true }), N('affectedCount', 'عدد الطيور المصابة', { min: 0, half: true }),
      CKS('symResp', 'أعراض تنفسية', SYMPTOMS['تنفسية']), CKS('symDig', 'أعراض هضمية', SYMPTOMS['هضمية']), CKS('symSkin', 'أعراض جلدية', SYMPTOMS['جلدية']), CKS('symGen', 'أعراض عامة', SYMPTOMS['عامة']),
      SEL('appetite', 'الشهية', ['طبيعية', 'ضعيفة', 'معدومة', 'زائدة'].map(x => [x, x]), { half: true }), SEL('activity', 'النشاط', ['طبيعي', 'خامل', 'شديد الخمول'].map(x => [x, x]), { half: true }),
      SEL('droppings', 'لون البراز', ['طبيعي', 'أخضر', 'أبيض', 'أصفر', 'أحمر / دموي', 'أسود', 'مائي'].map(x => [x, x])), T('diagnosis', 'التشخيص البيطري'), T('vet', 'اسم الطبيب البيطري'),
      SEL('status', 'الحالة', [['active', 'قيد العلاج / المتابعة'], ['recovered', 'تم الشفاء'], ['closed', 'مغلقة']], { default: 'active' }), N('recoveredCount', 'عدد الطيور التي شُفيت', { min: 0, show: v => v.status !== 'active' }), PH('photos'), TA('notes', 'ملاحظات', { rows: 2 })],
    validate: v => past(v.startDate, 'تاريخ ظهور المرض') || (v.recoveredCount && v.affectedCount && v.recoveredCount > v.affectedCount ? 'عدد المتعافين أكبر من عدد المصابين' : null)
  },
  treatments: {
    label: 'علاج', title: r => r.drug,
    fields: () => [SEL('healthId', 'الحالة الصحية', healthOpts, { required: true }), T('drug', 'اسم الدواء / العلاج', { required: true }), T('dose', 'الجرعة (حسب وصف الطبيب أو تعليمات المنتج)'), T('route', 'طريقة الإعطاء', { suggest: () => ['ماء الشرب', 'حقن', 'مع العلف', 'رش', 'قطرة'] }),
      D('startDate', 'تاريخ بداية العلاج', { required: true, default: today, half: true }), D('endDate', 'تاريخ نهاية العلاج', { half: true }), SEL('itemId', 'سحب من المخزون (اختياري)', itemOpts(['medicine', 'vaccine', 'supplement', 'other']), {}), N('qtyUsed', 'الكمية المسحوبة من المخزون', { min: 0, show: v => !!v.itemId }), TA('notes', 'ملاحظات', { rows: 2 })],
    validate: (v, old) => (v.endDate && v.endDate < v.startDate ? 'تاريخ النهاية قبل البداية' : null) || (v.itemId && num(v.qtyUsed) > C.itemStock(v.itemId) + (old?.itemId === v.itemId ? num(old.qtyUsed) : 0) ? 'الكمية أكبر من المتوفر في المخزون' : null),
    after: async (t) => { const h = db.get('health', t.healthId); await db.syncLinked('moves', 'treatment', t.id, t.itemId && num(t.qtyUsed) > 0 && h ? { dir: 'out', itemId: t.itemId, qty: t.qtyUsed, date: t.startDate, flockId: h.flockId, reason: 'consumption', note: `علاج: ${t.drug}` } : null); }
  },

  vaccSchedule: { label: 'قالب تحصين', title: r => r.name, fields: () => [T('name', 'اسم اللقاح', { required: true }), N('ageDays', 'العمر المناسب (بالأيام)', { required: true, min: 0 }), T('route', 'طريقة الإعطاء'), T('doseNote', 'الجرعة (حسب نشرة اللقاح)', { default: 'حسب نشرة اللقاح' })] },
  vaccinations: {
    label: 'تحصين', title: r => r.name,
    fields: () => [SEL('flockId', 'المجموعة المستهدفة', flockOpts, { required: true }), T('name', 'اسم اللقاح', { required: true, suggest: () => uniq(db.all('vaccSchedule').map(s => s.name)) }), D('plannedDate', 'الموعد المقرر', { required: true, default: today, half: true }),
      SEL('status', 'الحالة', [['planned', 'مجدول'], ['done', 'تم التنفيذ']], { default: 'planned', half: true }), D('doneDate', 'تاريخ التنفيذ', { show: v => v.status === 'done', default: today }),
      T('route', 'طريقة الإعطاء'), T('dose', 'الجرعة (حسب نشرة اللقاح)'), T('batchNo', 'رقم التشغيلة', { show: v => v.status === 'done' }), D('nextDate', 'موعد الجرعة التالية (إن وُجد)', { show: v => v.status === 'done' }),
      SEL('itemId', 'سحب من المخزون (اختياري)', itemOpts(['vaccine', 'medicine']), { show: v => v.status === 'done' }), N('qtyUsed', 'الكمية المسحوبة', { min: 0, show: v => v.status === 'done' && !!v.itemId }), TA('notes', 'ملاحظات', { rows: 2 })],
    validate: (v, old) => (v.status === 'done' && v.doneDate > today() ? 'تاريخ التنفيذ في المستقبل' : null) || (v.status === 'done' && v.itemId && num(v.qtyUsed) > C.itemStock(v.itemId) + (old?.itemId === v.itemId ? num(old.qtyUsed) : 0) ? 'الكمية أكبر من المتوفر في المخزون' : null),
    after: async (v) => {
      await db.syncLinked('moves', 'vacc', v.id, v.status === 'done' && v.itemId && num(v.qtyUsed) > 0 ? { dir: 'out', itemId: v.itemId, qty: v.qtyUsed, date: v.doneDate, flockId: v.flockId, reason: 'consumption', note: `تحصين: ${v.name}` } : null);
      if (v.status === 'done' && v.nextDate && !db.all('vaccinations').some(x => x.flockId === v.flockId && x.name === v.name && x.plannedDate === v.nextDate))
        await db.put('vaccinations', { flockId: v.flockId, name: v.name, plannedDate: v.nextDate, status: 'planned', route: v.route || '', dose: v.dose || '' });
    }
  },

  eggLogs: {
    label: 'سجل بيض', title: r => `بيض ${fmtDate(r.date)}`,
    fields: () => [SEL('flockId', 'المجموعة', flockOpts, { required: true, note: v => { const f = db.get('flocks', v.flockId); if (!f) return ''; const s = C.stateNow(f); return `الدجاجات الحالية: <b>${s.females + s.unknown}</b> (إناث) من ${s.count}`; } }),
      D('date', 'التاريخ', { required: true, default: today, half: true }), N('hens', 'عدد الدجاجات البياضة', { required: true, min: 1, half: true, default: v => { const f = db.get('flocks', v.flockId); if (!f) return undefined; const s = C.stateNow(f); return (s.females + s.unknown) || s.count; } }),
      N('good', 'بيض سليم', { required: true, min: 0, half: true, default: 0 }), N('broken', 'بيض مكسور', { min: 0, half: true, default: 0 }), N('dirty', 'بيض متسخ', { min: 0, half: true, default: 0 }),
      N('hatching', 'مخصص للتفريخ', { min: 0, half: true, default: 0 }), N('sold', 'مباع', { min: 0, half: true, default: 0 }), N('home', 'مستهلك منزلياً', { min: 0, half: true, default: 0 }),
      N('unitPrice', 'سعر بيع البيضة الواحدة', { min: 0, show: v => num(v.sold) > 0, note: v => (v.sold && v.unitPrice ? `الإيراد: <b>${fmt(v.sold * v.unitPrice, 2)}</b>` : '') }),
      D('layStart', 'تاريخ بداية وضع البيض لهذه المجموعة (اختياري)'), TA('notes', 'ملاحظات', { rows: 2, })],
    validate: (v, old) => {
      if (past(v.date, 'التاريخ')) return past(v.date, 'التاريخ'); const usable = num(v.good) + num(v.dirty);
      if (num(v.hatching) + num(v.sold) + num(v.home) > usable) return `مجموع (التفريخ + المباع + المنزلي) أكبر من البيض الصالح (${usable})`;
      if (db.all('eggLogs').some(l => l.flockId === v.flockId && l.date === v.date && l.id !== old?.id)) return 'يوجد سجل لنفس المجموعة في هذا اليوم — عدّل السجل الموجود';
      return null;
    },
    after: async (l) => { const rev = num(l.sold) * num(l.unitPrice); await db.syncLinked('transactions', 'egg', l.id, rev > 0 ? { type: 'income', category: 'eggs', date: l.date, amount: rev, flockId: l.flockId, description: `بيع ${l.sold} بيضة` } : null); }
  },

  roosters: {
    label: 'ديك', title: r => r.tag,
    fields: () => [T('tag', 'اسم / رقم الديك', { required: true }), T('breed', 'السلالة', { suggest: () => uniq(db.all('roosters').map(r => r.breed).filter(Boolean)), half: true }), D('birthDate', 'تاريخ الفقس', { half: true }), SEL('flockId', 'المجموعة التي ينتمي إليها', flockOpts, { hint: 'اتركه فارغاً إن كان ديكاً مستقلاً' }),
      T('color', 'لون الريش', { half: true }), T('feather', 'نوع الريش', { half: true }), T('bodyShape', 'شكل الجسم', { half: true }), N('toes', 'عدد الأصابع', { min: 0, half: true }), SEL('status', 'الحالة', [['active', 'موجود'], ['gone', 'خرج (بيع/نفوق)']], { default: 'active' }), PH('photos'), TA('notes', 'ملاحظات / صفات مميزة', { rows: 2 })]
  },
  breedGroups: {
    label: 'مجموعة تزاوج', title: r => r.name,
    fields: () => [T('name', 'اسم مجموعة التزاوج', { required: true }), CKS('roosterIds', 'الديوك المرتبطة', () => db.all('roosters').map(r => [r.id, r.tag])), CKS('henFlockIds', 'مجموعات الدجاجات المشاركة', flockOpts), D('startDate', 'تاريخ بدء التزاوج', { default: today }), TA('notes', 'ملاحظات', { rows: 2 })]
  },
  matings: { label: 'تزاوج', title: r => `تزاوج ${fmtDate(r.date)}`, fields: () => [SEL('groupId', 'مجموعة التزاوج', () => db.all('breedGroups').map(g => [g.id, g.name]), { required: true }), D('date', 'التاريخ', { required: true, default: today }), TA('note', 'ملاحظات', { rows: 2 })] },

  incubators: { label: 'فقاسة', title: r => r.name, fields: () => [T('name', 'اسم الفقاسة', { required: true }), N('capacity', 'السعة (بيضة)', { min: 0 }), TA('notes', 'ملاحظات', { rows: 2 })] },
  cycles: {
    label: 'دورة تفريخ', title: r => `دورة #${r.number}`,
    fields: () => [N('number', 'رقم دورة التفريخ', { required: true, min: 1, half: true, default: nextCycleNo }), SEL('incubatorId', 'الفقاسة', () => db.all('incubators').map(i => [i.id, i.name]), { half: true, hint: 'أضف الفقاسات من صفحة التفريخ' }),
      SEL('species', 'النوع', Object.keys(SPECIES).map(x => [x, x]), { default: 'دجاج', required: true, half: true }), T('breed', 'سلالة البيض', { half: true, suggest: () => uniq(db.all('cycles').map(c => c.breed).filter(Boolean)) }),
      SEL('eggSource', 'مصدر البيض', [['breedGroup', 'مجموعة تزاوج من مزرعتي'], ['purchase', 'بيض مخصب مشترى'], ['other', 'مصدر آخر']], { default: 'breedGroup' }), SEL('breedGroupId', 'مجموعة التزاوج', () => db.all('breedGroups').map(g => [g.id, g.name]), { show: v => v.eggSource === 'breedGroup' }),
      N('eggPrice', 'إجمالي سعر البيض المشترى', { min: 0, show: v => v.eggSource === 'purchase' }), N('eggCount', 'عدد البيض', { required: true, min: 1, half: true }), D('collectDate', 'تاريخ جمع البيض', { half: true }),
      D('setDate', 'تاريخ دخول الفقاسة', { required: true, default: today, half: true }), N('incubationDays', 'مدة التفريخ (أيام)', { min: 1, half: true, default: v => SPECIES[v.species] || 21, hint: 'دجاج 21 يوماً' }),
      N('temp', 'درجة الحرارة (°م)', { half: true, step: 0.1, default: 37.5 }), N('humidity', 'الرطوبة (%)', { half: true, default: 50 }), T('turnTimes', 'مواعيد التقليب', { placeholder: 'مثال: 8ص، 2م، 8م' }),
      SEL('status', 'الحالة', [['incubating', 'قيد التفريخ'], ['hatched', 'تم الفقس'], ['failed', 'فشلت الدورة']], { default: 'incubating' }), D('hatchDate', 'تاريخ الفقس الفعلي', { show: v => v.status === 'hatched', default: today }), N('hatchedCount', 'عدد الكتاكيت الفاقسة', { min: 0, show: v => v.status === 'hatched' }), TA('notes', 'ملاحظات', { rows: 2 })],
    validate: (v) => (v.status === 'hatched' && num(v.hatchedCount) > num(v.eggCount) ? 'الفاقس أكبر من عدد البيض' : null) || past(v.setDate, 'تاريخ دخول الفقاسة'),
    prepare: v => ({ ...v, expectedHatch: addDays(v.setDate, num(v.incubationDays, 21)) }),
    after: async (c) => { await db.syncLinked('transactions', 'cycle', c.id, c.eggSource === 'purchase' && num(c.eggPrice) > 0 ? { type: 'expense', category: 'fertile_eggs', date: c.collectDate || c.setDate, amount: c.eggPrice, description: `شراء ${c.eggCount} بيضة مخصبة — دورة #${c.number}` } : null); }
  },
  candlings: {
    label: 'فحص تسليط', title: r => `فحص ${fmtDate(r.date)}`,
    fields: () => [SEL('cycleId', 'دورة التفريخ', cycleOpts, { required: true }), D('date', 'تاريخ الفحص', { required: true, default: today }), N('infertile', 'بيض غير مخصب (أُخرج)', { min: 0, default: 0, half: true }), N('earlyDead', 'أجنة نافقة (أُخرجت)', { min: 0, default: 0, half: true }), TA('note', 'ملاحظات', { rows: 2 })],
    validate: (v, old) => { const c = db.get('cycles', v.cycleId); const others = sum(db.all('candlings').filter(x => x.cycleId === v.cycleId && x.id !== old?.id), x => num(x.infertile) + num(x.earlyDead)); return c && others + num(v.infertile) + num(v.earlyDead) > num(c.eggCount) ? 'المُخرَج أكبر من عدد البيض في الدورة' : null; }
  },
  incLogs: {
    label: 'سجل فقاسة', title: r => `سجل ${fmtDate(r.date)}`,
    fields: () => [SEL('cycleId', 'دورة التفريخ', cycleOpts, { required: true }), D('date', 'التاريخ', { required: true, default: today, half: true }), { type: 'time', key: 'time', label: 'الوقت', half: true, default: () => new Date().toTimeString().slice(0, 5) }, N('temp', 'الحرارة (°م)', { step: 0.1, half: true }), N('humidity', 'الرطوبة (%)', { half: true }), CK('turned', 'تم تقليب البيض'), TA('note', 'ملاحظات', { rows: 2 })]
  },

  transactions: {
    label: 'حركة مالية', title: r => r.description || r.category,
    fields: v => [SEL('type', 'النوع', [['expense', 'مصروف'], ['income', 'إيراد']], { required: true, default: 'expense' }), SEL('catE', 'تصنيف المصروف', entries(EXP_CATS), { show: x => x.type === 'expense', default: 'other' }), SEL('catI', 'تصنيف الإيراد', entries(INC_CATS), { show: x => x.type === 'income', default: 'other' }),
      D('date', 'التاريخ', { required: true, default: today, half: true }), N('amount', 'المبلغ', { required: true, min: 0.01, half: true }), SEL('flockId', 'المجموعة (اختياري)', flockOpts, { hint: 'اربطها بمجموعة لتدخل في تكلفتها وأرباحها' }), SEL('supplierId', 'المورّد', supplierOpts, { show: x => x.type === 'expense' }),
      N('usefulLifeMonths', 'العمر الافتراضي للأصل (أشهر)', { min: 1, default: 36, show: x => x.type === 'expense' && x.catE === 'equipment', hint: 'المعدات تُسجَّل كأصول ولا تُحتسب مصروفاً تشغيلياً كاملاً' }), T('description', 'الوصف / البيان'), TA('notes', 'ملاحظات', { rows: 2 })],
    toValues: r => ({ ...r, catE: r.type === 'expense' ? r.category : 'other', catI: r.type === 'income' ? r.category : 'other' }),
    validate: (v, old) => past(v.date, 'التاريخ') || (old?.refType ? 'هذه الحركة مرتبطة بسجل آخر (بيع/شراء…) — عدّلها من مصدرها' : null),
    prepare: v => { const category = v.type === 'expense' ? v.catE : v.catI; return { ...v, category, isAsset: v.type === 'expense' && category === 'equipment', usefulLifeMonths: v.type === 'expense' && category === 'equipment' ? num(v.usefulLifeMonths, 36) : null }; }
  },
  journal: { label: 'يومية', title: r => `يومية ${fmtDate(r.date)}`, fields: () => [D('date', 'التاريخ', { required: true, default: today, half: true }), SEL('flockId', 'المجموعة (اختياري)', flockOpts, { half: true }), CKS('tags', 'التصنيف', JOURNAL_TAGS.map(x => [x, x])), TA('text', 'الملاحظة', { required: true, rows: 4 }), N('temp', 'درجة حرارة الجو (°م)', { half: true, step: 0.1 }), T('weather', 'حالة الطقس', { half: true, suggest: () => ['مشمس', 'غائم', 'ممطر', 'عاصف', 'حار', 'بارد'] }), PH('photos')], validate: v => past(v.date, 'التاريخ') },
  reminders: { label: 'تذكير', title: r => r.title, fields: () => [T('title', 'نص التذكير', { required: true }), D('date', 'تاريخ التذكير', { required: true, default: today, half: true }), N('repeatDays', 'تكرار كل (أيام)', { min: 1, half: true, hint: 'اتركه فارغاً لمرة واحدة' }), SEL('flockId', 'المجموعة (اختياري)', flockOpts), TA('notes', 'ملاحظات', { rows: 2 })] }
};

function parsePoints(t) {
  return (t || '').split(/\n+/).map(l => l.trim().split(/[:：,،\s]+/).map(Number)).filter(p => p.length >= 2 && p.every(x => isFinite(x))).map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0]);
}

// ————— واجهة التحرير والحذف العامة —————
export function editRecord(store, id = null, preset = {}) {
  const ent = ENT[store]; const rec = id ? db.get(store, id) : null; if (id && !rec) return toast('السجل غير موجود', 'err');
  if (rec?.refType && store === 'transactions') { alertDlg('هذه الحركة مرتبطة بسجل آخر (بيع، شراء، بيض…). عدّلها من السجل الأصلي وستتحدّث هنا تلقائياً.'); return; }
  let values = rec ? { ...(ent.toValues ? ent.toValues(rec) : rec), ...preset } : { ...preset };
  if (store === 'moves' && rec) values.dir = rec.dir;
  const fields = ent.fields(values);
  openForm({
    title: `${rec ? 'تعديل' : 'إضافة'} ${store === 'moves' ? (values.dir === 'in' ? 'شراء مخزون' : 'صرف من المخزون') : ent.label}`, fields, values,
    onSubmit: async v => {
      const err = ent.validate?.(v, rec); if (err) return err;
      let data = ent.prepare ? ent.prepare(v, rec) : v;
      const clean = {}; for (const [k, val] of Object.entries(data)) if (!k.startsWith('_') && k !== 'pointsText' && k !== 'catE' && k !== 'catI') clean[k] = val;
      const saved = await db.put(store, { ...(rec || {}), ...clean });
      await ent.after?.(saved, rec, v);
      toast('تم الحفظ ✓', 'ok'); ent.onSaved?.(saved);
    }
  });
}
export async function removeRecord(store, id) {
  const rec = db.get(store, id); if (!rec) return false; const list = db.collectTree(store, id); const ent = ENT[store];
  const others = list.length - 1;
  const ok = await confirmDlg(`حذف «${ent?.title ? ent.title(rec) : ''}»؟${others > 0 ? `\nسيُحذف معه ${others} سجل مرتبط به.` : ''}\nيمكن استرجاعه لاحقاً من الإعدادات ← سلة المحذوفات.`, { ok: 'حذف', danger: true, title: 'تأكيد الحذف' });
  if (!ok) return false; await db.removeTree(store, id); toast('تم الحذف', 'ok'); return true;
}

// ————— نموذج حركات القطيع —————
export function openEventForm(flockId, type = 'death', id = null) {
  const f = db.get('flocks', flockId); if (!f) return;
  const old = id ? db.get('flockEvents', id) : null;
  if (old && ['transfer_in', 'transfer_out'].includes(old.type)) return alertDlg('حركات النقل لا تُعدَّل. احذف النقل وأعد تسجيله.');
  const st = C.stateNow(f); const isOut = t => ['death', 'sale', 'cull', 'transfer_out'].includes(t);
  const others = C.flocks().filter(x => x.id !== f.id && x.status !== 'closed').map(x => [x.id, C.flockLabel(x)]);
  openForm({
    title: `${old ? 'تعديل' : 'تسجيل'} حركة — ${C.flockLabel(f)}`,
    values: old ? { ...old, sexMales: old.maleQty, sexFemales: old.femaleQty } : { type, date: today() },
    fields: [
      SEL('type', 'نوع الحركة', entries(EVENT_TYPES), { required: true, hint: `العدد الحالي: ${st.count} (ذكور ${st.males} / إناث ${st.females})` }), D('date', 'التاريخ', { required: true, default: today, half: true }),
      N('qty', 'العدد', { required: true, half: true, step: 1, note: v => (v.type === 'adjust' ? 'للتصحيح: أدخل رقماً موجباً للزيادة أو سالباً للنقص' : v.type === 'sexing' ? '' : ''), show: v => v.type !== 'sexing' }),
      N('maleQty', 'منهم ذكور', { half: true, min: 0, show: v => v.type !== 'sexing' }), N('femaleQty', 'منهم إناث', { half: true, min: 0, show: v => v.type !== 'sexing' }),
      N('sexMales', 'عدد الذكور الحالي في المجموعة', { half: true, min: 0, show: v => v.type === 'sexing' }), N('sexFemales', 'عدد الإناث الحالي في المجموعة', { half: true, min: 0, show: v => v.type === 'sexing' }),
      T('cause', 'السبب المحتمل', { suggest: () => CAUSES, show: v => v.type === 'death' }), SEL('saleKind', 'المبيع', entries(SALE_KINDS), { show: v => v.type === 'sale', default: 'chickens' }),
      N('total', 'إجمالي مبلغ البيع', { min: 0, show: v => v.type === 'sale', note: v => (v.total && v.qty ? `سعر الطائر ≈ <b>${fmt(v.total / v.qty, 2)}</b>` : '') }),
      N('unitCost', 'سعر شراء الطائر الواحد', { min: 0, show: v => v.type === 'purchase' }),
      SEL('toFlockId', 'المجموعة المنقول إليها', [...others, ['__new__', '＋ مجموعة جديدة (مثلاً فصل الذكور)']], { show: v => v.type === 'transfer_out' }), T('newName', 'اسم المجموعة الجديدة', { show: v => v.type === 'transfer_out' && v.toFlockId === '__new__' }), TA('note', 'ملاحظات', { rows: 2 })
    ],
    onSubmit: async v => {
      if (past(v.date, 'التاريخ')) return past(v.date, 'التاريخ'); if (v.date < f.startDate) return 'تاريخ الحركة قبل تاريخ بدء المجموعة';
      if (v.type === 'sexing') {
        if (v.sexMales == null || v.sexFemales == null) return 'أدخل عدد الذكور والإناث'; if (v.sexMales + v.sexFemales > C.flockState(f, v.date).count) return 'مجموع الذكور والإناث أكبر من العدد الحالي';
        const rec = await db.put('flockEvents', { ...(old || {}), flockId, type: 'sexing', date: v.date, qty: 0, maleQty: v.sexMales, femaleQty: v.sexFemales, note: v.note || '' }); toast('تم تحديث الأعداد ✓', 'ok'); return;
      }
      const q = num(v.qty); if (!q || (v.type !== 'adjust' && q < 0)) return 'أدخل عدداً صحيحاً';
      if (isOut(v.type)) { const avail = st.count + (old && isOut(old.type) ? num(old.qty) : 0); if (q > avail) return `العدد أكبر من الموجود في المجموعة (${avail})`; }
      if (num(v.maleQty) + num(v.femaleQty) > Math.abs(q)) return 'مجموع الذكور والإناث أكبر من العدد';
      if (v.type === 'transfer_out' && !v.toFlockId) return 'اختر المجموعة المنقول إليها';
      if (v.type === 'transfer_out' && v.toFlockId === '__new__' && !v.newName) return 'أدخل اسم المجموعة الجديدة';
      const base = { flockId, type: v.type, date: v.date, qty: q, maleQty: num(v.maleQty), femaleQty: num(v.femaleQty), cause: v.cause || '', note: v.note || '' };
      if (v.type === 'sale') Object.assign(base, { total: num(v.total), saleKind: v.saleKind || 'chickens' });
      if (v.type === 'purchase') Object.assign(base, { unitCost: num(v.unitCost) });
      if (v.type === 'transfer_out') {
        let toId = v.toFlockId;
        if (toId === '__new__') { const nf = await db.put('flocks', { code: nextCode(), name: v.newName, breed: f.breed, type: f.type, source: 'other', startDate: f.startDate, ageAtStart: f.ageAtStart || 0, initialCount: 0, initialMales: 0, initialFemales: 0, coopId: f.coopId || '', status: 'active', standardKey: f.standardKey || '', notes: `منقولة من ${C.flockLabel(f)}` }); toId = nf.id; }
        const linkId = crypto.randomUUID();
        await db.put('flockEvents', { ...base, toFlockId: toId, linkId });
        await db.put('flockEvents', { ...base, flockId: toId, type: 'transfer_in', fromFlockId: flockId, linkId, note: `من ${C.flockLabel(f)}` });
        toast('تم النقل ✓', 'ok'); return;
      }
      const saved = await db.put('flockEvents', { ...(old || {}), ...base });
      if (v.type === 'sale') await db.syncLinked('transactions', 'event', saved.id, num(v.total) > 0 ? { type: 'income', category: base.saleKind, date: v.date, amount: num(v.total), flockId, description: `بيع ${q} من ${C.flockLabel(f)}` } : null);
      if (v.type === 'purchase') await db.syncLinked('transactions', 'event', saved.id, num(v.unitCost) > 0 ? { type: 'expense', category: 'chicks', date: v.date, amount: num(v.unitCost) * q, flockId, description: `شراء ${q} طائر إضافي — ${C.flockLabel(f)}` } : null);
      if (v.type === 'death' && C.stateNow(f).count - q <= 0 && !old) toast('تنبيه: لم يبقَ طيور في المجموعة — يمكنك إغلاقها', 'warn'); else toast('تم الحفظ ✓', 'ok');
    }
  });
}

// إنشاء مجموعة من دورة تفريخ منتهية
export function flockFromCycle(cycleId) {
  const c = db.get('cycles', cycleId); if (!c) return;
  if (c.status !== 'hatched' || num(c.hatchedCount) < 1) return alertDlg('سجّل أولاً نتيجة الفقس (حالة «تم الفقس» وعدد الكتاكيت).');
  if (c.flockId && db.get('flocks', c.flockId)) return alertDlg('تم إنشاء مجموعة لهذه الدورة من قبل.');
  editRecord('flocks', null, { name: `فقس دورة #${c.number}`, breed: c.breed || '', type: 'layer', source: 'hatch', cycleId: c.id, startDate: c.hatchDate || c.expectedHatch || today(), initialCount: c.hatchedCount, status: 'active' });
}
