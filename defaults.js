// الإعدادات الافتراضية والقوائم الثابتة. القوالب هنا إرشادية وقابلة للتعديل من داخل التطبيق.
export const DEFAULTS = {
  farmName: 'مزرعتي', currency: '₪',
  stageChickDays: 56, stageAdultDays: 140,
  vaccineAlertDays: 3, hatchAlertDays: 3, lowStockDays: 7,
  eggDropPct: 15, mortalityWeekPct: 1, mortalityTotalPct: 5, weightLagPct: 15,
  allocateOverhead: true, candlingDays: [7, 14], lockdownBeforeHatch: 3,
  // حدود تغيير نوع العلف بالأيام: [بادئ→نامي , نامي→ناهي/بياض]
  feedStages: { broiler: [10, 24], layer: [42, 119], dual: [42, 119], ornamental: [42, 119], other: [42, 119] },
  alertsOn: { vacc: true, treatment: true, hatch: true, candling: true, feedLow: true, feedChange: true, eggDrop: true, mortality: true, weight: true, backup: true, reminders: true },
  lastBackup: null, notifyOS: false, seeded: false
};

export const FLOCK_TYPES = { layer: 'بياض', broiler: 'لاحم', dual: 'ثنائي الغرض / بلدي', ornamental: 'زينة', other: 'أخرى' };
export const SOURCES = { hatch: 'فقس منزلي', purchase: 'شراء', other: 'مصدر آخر' };
export const STAGE = { chick: 'كتاكيت', grower: 'نامي', adult: 'بالغ' };
export const EVENT_TYPES = {
  death: 'نفوق', sale: 'بيع', cull: 'ذبح / استهلاك منزلي', purchase: 'إضافة بالشراء',
  transfer_out: 'نقل إلى مجموعة أخرى', sexing: 'فصل الذكور والإناث (تحديث الأعداد)', adjust: 'تصحيح جرد'
};
export const EVENT_LABEL = { ...EVENT_TYPES, transfer_in: 'وارد من مجموعة أخرى' };
export const SALE_KINDS = { chickens: 'دجاج', roosters: 'ديوك', chicks: 'كتاكيت' };
export const CAUSES = ['مرض', 'حرارة / طقس', 'افتراس (قط، ثعلب…)', 'إصابة / دهس', 'ضعف كتكوت', 'مرض تنفسي', 'إسهال', 'غير معروف', 'أخرى'];
export const FEED_TYPES = ['بادئ', 'نامي', 'ناهي', 'بياض', 'تسمين', 'أخرى'];
export const ITEM_CATS = { feed: 'علف', supplement: 'إضافات / فيتامينات / أملاح', medicine: 'دواء', vaccine: 'لقاح', equipment: 'معدات (أصول)', other: 'مستلزمات أخرى' };
export const EXP_CATS = { chicks: 'شراء كتاكيت', fertile_eggs: 'شراء بيض مخصب', feed: 'أعلاف وإضافات', medicine: 'أدوية ولقاحات', utilities: 'كهرباء ومياه', equipment: 'معدات وتجهيزات (أصول)', labor: 'عمالة', other: 'مصروفات أخرى' };
export const INC_CATS = { eggs: 'بيع بيض', chickens: 'بيع دجاج', roosters: 'بيع ديوك', chicks: 'بيع كتاكيت', fertile_eggs: 'بيع بيض مخصب', other: 'إيرادات أخرى' };
export const SPECIES = { 'دجاج': 21, 'سمان': 18, 'حمام': 18, 'بط': 28, 'ديك رومي': 28, 'إوز': 30, 'بط مسكوفي': 35 };
export const SYMPTOMS = {
  'تنفسية': ['عطاس', 'سعال', 'أصوات خرخرة في التنفس', 'سيلان من الأنف أو العين', 'تنفس بفم مفتوح'],
  'هضمية': ['إسهال', 'براز أخضر', 'براز دموي', 'براز أبيض', 'انتفاخ البطن'],
  'جلدية': ['تساقط الريش', 'قشور أو جرب', 'بثور أو آفات', 'تورم أو احمرار', 'قمل أو عث'],
  'عامة': ['فقدان الشهية', 'خمول', 'عرج أو شلل', 'انخفاض إنتاج البيض', 'بيض بقشرة رقيقة', 'التواء الرقبة']
};
export const JOURNAL_TAGS = ['ملاحظة عامة', 'تغير سلوك', 'ضعف شهية', 'عطاس / تنفس', 'إسهال', 'تغير استهلاك المياه', 'طقس', 'نقل طيور', 'حدث غير اعتيادي'];
export const ROLES = { admin: 'مدير (كل الصلاحيات)', editor: 'مشرف (إضافة وتعديل)', viewer: 'مشاهد (عرض فقط)' };

// منحنيات أوزان مرجعية تقريبية (يوم، غرام). إرشادية فقط — عدّلها حسب دليل سلالتك.
export const SEED_STANDARDS = [
  { key: 'broiler', name: 'دجاج لاحم (تقريبي)', points: [[0, 42], [7, 180], [14, 450], [21, 900], [28, 1480], [35, 2150], [42, 2800]] },
  { key: 'layer', name: 'بياض تجاري (تقريبي)', points: [[0, 37], [7, 70], [14, 130], [21, 200], [28, 290], [35, 390], [42, 490], [49, 600], [56, 710], [70, 910], [84, 1100], [98, 1280], [112, 1440], [126, 1560], [140, 1650]] },
  { key: 'dual', name: 'بلدي / ثنائي الغرض (تقريبي)', points: [[0, 35], [28, 230], [56, 580], [84, 950], [112, 1300], [140, 1550]] }
];
// قالب تحصينات استرشادي عام فقط. يجب مطابقته مع توصيات الطبيب البيطري ومنطقتك ونشرة كل لقاح.
export const SEED_VACC = [
  { name: 'مارك (Marek)', ageDays: 1, route: 'حقن تحت الجلد', doseNote: 'يُعطى عادة في المفقس — حسب نشرة اللقاح' },
  { name: 'نيوكاسل + التهاب الشعب الهوائية (IB)', ageDays: 7, route: 'رش أو قطرة عين', doseNote: 'حسب نشرة اللقاح' },
  { name: 'جامبورو (IBD)', ageDays: 14, route: 'ماء الشرب', doseNote: 'حسب نشرة اللقاح' },
  { name: 'نيوكاسل (جرعة منشّطة)', ageDays: 21, route: 'ماء الشرب أو قطرة عين', doseNote: 'حسب نشرة اللقاح' },
  { name: 'جدري الدجاج', ageDays: 56, route: 'وخز غشاء الجناح', doseNote: 'حسب نشرة اللقاح' },
  { name: 'نيوكاسل (لقاح مقتول)', ageDays: 112, route: 'حقن', doseNote: 'حسب نشرة اللقاح — للبياض/الأمهات' }
];
