# مزرعتي – بنية قاعدة البيانات (المرحلة 1)

**التقنية:** IndexedDB داخل المتصفح/التطبيق (دائمة، تعمل بدون إنترنت). كل السجلات تُحمَّل إلى ذاكرة التطبيق عند الفتح فتكون الحسابات فورية، وكل تعديل يُكتب فوراً إلى القاعدة.

## قواعد عامة تضمن الترابط وعدم فقدان البيانات
1. **معرّفات UUID** لكل سجل (تسمح بدمج النسخ الاحتياطية بين جهازين دون تعارض).
2. كل سجل فيه `createdAt` و`updatedAt` و`rev`.
3. **حذف ناعم**: الحذف يضع `deletedAt` ولا يمحو السجل؛ يمكن الاسترجاع من «سلة المحذوفات».
4. **سجل تدقيق (audit)**: عند كل إنشاء/تعديل/حذف تُحفظ «صورة قبل التعديل» للسجل، فلا تضيع البيانات عند التعديل.
5. **أعداد الطيور لا تُعدَّل يدوياً**: العدد الحالي = العدد الابتدائي + مجموع «حركات القطيع» (نفوق، بيع، نقل، شراء…). هكذا يبقى السجل التاريخي كاملاً.
6. **السجلات المرتبطة تلقائياً** (`refType`/`refId`): بيع طيور أو بيض، شراء مجموعة، شراء مخزون، استهلاك دواء من المخزون ← تُنشئ/تُحدّث/تحذف الحركة المالية أو المخزنية المرتبطة تلقائياً.

## الجداول والعلاقات

| الجدول | أهم الحقول | مرتبط بـ |
|---|---|---|
| `coops` الحظائر | name, capacity | ← flocks |
| `flocks` المجموعات | code, name, breed, type, source, cycleId, startDate, ageAtStart, initialCount/Males/Females, coopId, initialWeight, unitPrice, supplierId, standardKey, status, photos | coops, cycles, suppliers |
| `flockEvents` حركات القطيع | flockId, date, type (death/sale/cull/purchase/transfer_in/transfer_out/sexing/adjust), qty, maleQty, femaleQty, cause, total, saleKind, linkId | flocks |
| `weights` الأوزان | flockId, date, sampleSize, totalWeight, avgWeight | flocks |
| `standards` منحنيات الوزن المرجعية | key, name, points (يوم→غرام) قابلة للتعديل | flocks.standardKey |
| `inventory` الأصناف | name, category (feed/medicine/vaccine/supplement/equipment/other), unit, feedType, manufacturer, minStock | moves |
| `moves` حركة المخزون | itemId, date, dir (in/out), qty, unitPrice, supplierId, flockId, reason, refType/refId | inventory, flocks, suppliers |
| `suppliers` الموردون | name, phone, notes | moves, flocks |
| `waterLogs` المياه | flockId, date, liters, note | flocks |
| `health` السجل الصحي | flockId, startDate, affectedCount, symptoms[], appetite, activity, droppings, diagnosis, vet, status, recoveredCount | flocks |
| `treatments` العلاجات | healthId, drug, dose, route, startDate, endDate, itemId, qtyUsed | health, inventory |
| `vaccSchedule` قالب التحصينات | name, ageDays, route, doseNote | → vaccinations |
| `vaccinations` التحصينات | flockId, name, plannedDate, doneDate, status, route, dose, nextDate, itemId | flocks |
| `eggLogs` إنتاج البيض | flockId, date, hens, good, broken, dirty, hatching, sold, home, unitPrice | flocks ← transactions |
| `roosters` الديوك | tag, breed, birthDate, flockId, color, feather, bodyShape, toes, status | flocks |
| `breedGroups` مجموعات التزاوج | name, roosterIds[], henFlockIds[], startDate | roosters, flocks |
| `matings` | groupId, date, note | breedGroups |
| `incubators` الفقاسات | name, capacity | cycles |
| `cycles` دورات التفريخ | number, incubatorId, species, breed, eggSource, breedGroupId, eggCount, collectDate, setDate, temp, humidity, turnsPerDay, lockdownDay, expectedHatch, hatchedCount, status, flockId | incubators, breedGroups ← flocks |
| `candlings` الفحص بالتسليط | cycleId, date, infertile, earlyDead | cycles |
| `incLogs` سجل الفقاسة اليومي | cycleId, date, temp, humidity, turned, note | cycles |
| `transactions` الحركات المالية | date, type (income/expense), category, amount, flockId, supplierId, isAsset, usefulLifeMonths, stockPurchase, refType, refId | flocks |
| `journal` اليوميات | date, flockId, tags[], text, temp, weather, photos | flocks |
| `reminders` تذكيرات مخصصة | title, date, flockId, repeatDays, done | flocks |
| `alertStates` | alertId, snoozeUntil | — |
| `users` | name, role (admin/editor/viewer), pinHash | — |
| `settings` | key, value | — |
| `photos` | blob, mime, name (تُحفظ كملفات داخل القاعدة) | records.photos[] |
| `audit` | ts, store, recId, action, before | — |

## سلسلة النسب (Lineage)
ديك ← `breedGroups` ← `cycles` (دورة تفريخ) ← `flocks` (الكتاكيت الفاقسة). من صفحة أي مجموعة يمكن رؤية دورة الفقس ومجموعة التزاوج والديوك الأصل.

## المحاسبة
- **أساس نقدي** للتقارير المالية العامة: المصروف يُحتسب عند الشراء.
- **أساس الاستهلاك** لتكلفة المجموعة/الطائر/البيضة: تُحتسب الأعلاف والأدوية عند **استهلاكها** من المخزون بمتوسط تكلفة الشراء، مع توزيع المصروفات العامة (كهرباء، عمالة…) حسب «أيام الطيور».
- **الأصول والمعدات** (`isAsset`) لا تدخل في المصروفات التشغيلية؛ تُعرض منفصلة ويُحتسب لها إهلاك شهري على العمر الافتراضي.
