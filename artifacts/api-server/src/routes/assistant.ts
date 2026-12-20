import { Router, type IRouter, type Request } from 'express';
import { pool } from '@workspace/db';

const router: IRouter = Router();
const authorized = (req: Request) => {
  const expected = process.env.ADMIN_API_KEY || '';
  const actual = req.header('x-admin-key') || '';
  return Boolean(expected && actual && expected.length === actual.length && actual === expected);
};
const money = (n: number) => new Intl.NumberFormat('ar-YE').format(Math.round(n)) + ' ر.ي';

async function collectFacts() {
  const [sales, best, stock, expenses, recipes, trend, burn, foodCost] = await Promise.all([
    pool.query(`SELECT COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
      COUNT(*) FILTER (WHERE status IN ('received','preparing','ready'))::int AS active,
      COALESCE(SUM(total) FILTER (WHERE status='delivered'),0)::numeric AS revenue,
      COALESCE(AVG(total) FILTER (WHERE status='delivered'),0)::numeric AS average
      FROM orders WHERE created_at >= date_trunc('month', CURRENT_DATE)`),
    pool.query(`SELECT item->>'name' AS name, SUM((item->>'quantity')::numeric)::int AS quantity,
      SUM(COALESCE((item->>'lineTotal')::numeric,0))::numeric AS revenue
      FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) item
      WHERE o.status='delivered' AND o.created_at >= date_trunc('month', CURRENT_DATE)
      GROUP BY item->>'name' ORDER BY quantity DESC LIMIT 5`),
    pool.query(`SELECT name, quantity::float, min_quantity::float AS minimum, unit
      FROM inventory_items WHERE quantity <= min_quantity ORDER BY quantity ASC LIMIT 20`).catch(() => ({ rows: [] })),
    pool.query(`SELECT COALESCE(SUM(amount),0)::numeric AS total FROM restaurant_expenses WHERE expense_date >= date_trunc('month', CURRENT_DATE)::date`).catch(() => ({ rows: [{ total: 0 }] })),
    pool.query(`SELECT COUNT(*)::int AS count FROM product_recipes`).catch(() => ({ rows: [{ count: 0 }] })),
    pool.query(`SELECT COALESCE(SUM(total),0)::numeric AS revenue,
      COUNT(*) FILTER (WHERE status='delivered')::int AS orders
      FROM orders WHERE status='delivered' AND created_at >= CURRENT_DATE - INTERVAL '6 days'`)
      .catch(() => ({ rows: [{ revenue: 0, orders: 0 }] })),
    pool.query(`SELECT i.id,i.name,i.unit,i.quantity::float,
      COALESCE(SUM(m.quantity) FILTER (WHERE m.movement_type='out' AND m.created_at >= NOW()-INTERVAL '7 days'),0)::float AS used7
      FROM inventory_items i LEFT JOIN inventory_movements m ON m.item_id=i.id
      GROUP BY i.id ORDER BY i.name`).catch(() => ({ rows: [] })),
    pool.query(`SELECT COALESCE(SUM((line->>'quantity')::numeric * pr.quantity * i.unit_cost),0)::numeric AS cost
      FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) line
      JOIN product_recipes pr ON pr.product_id=(line->>'productId')::bigint
      JOIN inventory_items i ON i.id=pr.item_id
      WHERE o.status='delivered' AND o.created_at >= date_trunc('month', CURRENT_DATE)`)
      .catch(() => ({ rows: [{ cost: 0 }] })),
  ]);
  const s = sales.rows[0] || {};
  return {
    delivered: Number(s.delivered || 0), active: Number(s.active || 0), revenue: Number(s.revenue || 0),
    average: Number(s.average || 0), topProducts: best.rows,
    lowStock: stock.rows, expenses: Number(expenses.rows[0]?.total || 0), recipesCount: Number(recipes.rows[0]?.count || 0),
    last7Revenue: Number(trend.rows[0]?.revenue || 0), last7Orders: Number(trend.rows[0]?.orders || 0),
    stockForecast: burn.rows.map((x: any) => ({ name: x.name, unit: x.unit, quantity: Number(x.quantity), used7: Number(x.used7), daysLeft: Number(x.used7) > 0 ? Math.floor(Number(x.quantity) / (Number(x.used7) / 7)) : null })),
    estimatedFoodCost: Number(foodCost.rows[0]?.cost || 0),
  };
}

router.get('/admin/assistant/overview', async (req, res) => {
  if (!authorized(req)) { res.status(401).json({ error: 'غير مصرح بالدخول' }); return; }
  try {
    const f = await collectFacts();
    const insights: { level: 'warning' | 'success' | 'info'; title: string; detail: string }[] = [];
    if (f.lowStock.length) insights.push({ level: 'warning', title: 'مواد تحتاج إعادة شراء', detail: `يوجد ${f.lowStock.length} مادة وصلت إلى الحد الأدنى أو أقل. راجع المخزون قبل استقبال ضغط طلبات جديد.` });
    else insights.push({ level: 'success', title: 'المخزون ضمن الحدود المسجلة', detail: 'لا توجد مواد تحت حد إعادة الطلب المسجل حالياً. تأكد من تحديث الكميات بعد كل استلام أو صرف.' });
    if (f.delivered) insights.push({ level: 'success', title: 'متوسط قيمة الطلب', detail: `متوسط قيمة الطلب المسلّم هذا الشهر ${money(f.average)}. يمكن اختبار عروض الإضافات لرفع متوسط الفاتورة.` });
    else insights.push({ level: 'info', title: 'لا توجد مبيعات مسلّمة هذا الشهر', detail: 'ستظهر توصيات المبيعات بعد تسجيل طلبات مكتملة في قاعدة البيانات.' });
    if (f.last7Revenue > 0) insights.push({ level: 'info', title: 'مؤشر أداء آخر 7 أيام', detail: `سجّلت آخر سبعة أيام ${money(f.last7Revenue)} من المبيعات عبر ${f.last7Orders} طلباً مسلّماً. قارن الرقم بالفترات السابقة قبل اتخاذ قرار تسويقي.` });
    const urgent = f.stockForecast.filter((x: any) => x.daysLeft !== null && x.daysLeft <= 3);
    if (urgent.length) insights.push({ level: 'warning', title: 'توقع نفاد بعض المواد', detail: urgent.map((x: any) => `${x.name}: نحو ${x.daysLeft} يوم`).join('، ') + ' وفق متوسط الصرف المسجل خلال آخر 7 أيام.' });
    if (f.recipesCount === 0) insights.push({ level: 'warning', title: 'الوصفات غير مكتملة', detail: 'لم يتم تسجيل وصفات مكونات للوجبات. لذلك لا يمكن حساب تكلفة الطعام أو الربح الحقيقي بدقة.' });
    if (f.estimatedFoodCost > 0) insights.push({ level: 'info', title: 'تكلفة مواد تقديرية', detail: `تكلفة مكونات الطلبات المسلّمة هذا الشهر المقدرة من الوصفات المسجلة ${money(f.estimatedFoodCost)}. لا تشمل التغليف والهدر والعمالة أو الوصفات الناقصة.` });
    if (f.revenue > 0 && f.expenses > 0) insights.push({ level: 'info', title: 'قراءة مالية أولية', detail: `المبيعات المسلّمة ${money(f.revenue)} والمصروفات المسجلة ${money(f.expenses)} هذا الشهر. الفرق بينهما ليس ربحاً صافياً قبل تكلفة المواد والرواتب وبقية الالتزامات.` });
    res.json({ period: 'هذا الشهر حتى اليوم', facts: f, insights, disclaimer: 'هذه توصيات آلية مبنية على البيانات المسجلة وليست تنبؤاً مؤكداً أو بديلاً عن مراجعة المحاسب.' });
  } catch (e) { req.log.error({ err: e }, 'Assistant overview failed'); res.status(500).json({ error: 'تعذر تحليل بيانات المطعم حالياً' }); }
});

router.get('/admin/assistant/daily-report', async (req, res) => {
  if (!authorized(req)) { res.status(401).json({ error: 'غير مصرح بالدخول' }); return; }
  try {
    const [days, best, expenses] = await Promise.all([
      pool.query(`SELECT (created_at::date = CURRENT_DATE) AS today,
        COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
        COUNT(*) FILTER (WHERE status IN ('received','preparing','ready'))::int AS active,
        COALESCE(SUM(total) FILTER (WHERE status='delivered'),0)::numeric AS revenue,
        COALESCE(AVG(total) FILTER (WHERE status='delivered'),0)::numeric AS average
        FROM orders WHERE created_at >= CURRENT_DATE - INTERVAL '1 day'
        GROUP BY (created_at::date = CURRENT_DATE)`),
      pool.query(`SELECT item->>'name' AS name,
        SUM(COALESCE((item->>'quantity')::numeric,0))::int AS quantity
        FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) item
        WHERE o.status='delivered' AND o.created_at >= CURRENT_DATE
        GROUP BY item->>'name' ORDER BY quantity DESC LIMIT 3`),
      pool.query(`SELECT COALESCE(SUM(amount),0)::numeric AS total
        FROM restaurant_expenses WHERE expense_date=CURRENT_DATE`).catch(() => ({ rows: [{ total: 0 }] })),
    ]);
    const today = days.rows.find((x: any) => x.today) || {};
    const yesterday = days.rows.find((x: any) => !x.today) || {};
    const todayRevenue = Number(today.revenue || 0);
    const yesterdayRevenue = Number(yesterday.revenue || 0);
    const changePercent = yesterdayRevenue > 0 ? ((todayRevenue - yesterdayRevenue) / yesterdayRevenue) * 100 : null;
    res.json({
      date: new Date().toISOString().slice(0, 10),
      today: { delivered: Number(today.delivered || 0), active: Number(today.active || 0), revenue: todayRevenue, average: Number(today.average || 0), expenses: Number(expenses.rows[0]?.total || 0) },
      yesterday: { delivered: Number(yesterday.delivered || 0), revenue: yesterdayRevenue },
      revenueChangePercent: changePercent,
      topProducts: best.rows,
      note: 'المقارنة بين اليوم والأمس حسب تاريخ قاعدة البيانات، وتشمل المبيعات المسلّمة فقط. المصروفات هي المسجلة بتاريخ اليوم.'
    });
  } catch (e) {
    req.log.error({ err: e }, 'Assistant daily report failed');
    res.status(500).json({ error: 'تعذر إنشاء التقرير اليومي حالياً' });
  }
});

router.get('/admin/assistant/menu-engineering', async (req, res) => {
  if (!authorized(req)) { res.status(401).json({ error: 'غير مصرح بالدخول' }); return; }
  try {
    const result = await pool.query(`
      WITH sold AS (
        SELECT (line->>'productId')::bigint AS product_id,
          SUM(COALESCE((line->>'quantity')::numeric,0))::numeric AS units,
          SUM(COALESCE((line->>'lineTotal')::numeric,0))::numeric AS revenue
        FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) line
        WHERE o.status='delivered' AND o.created_at >= NOW()-INTERVAL '30 days'
          AND NULLIF(line->>'productId','') IS NOT NULL
        GROUP BY (line->>'productId')::bigint
      ), costs AS (
        SELECT pr.product_id, SUM(pr.quantity*i.unit_cost)::numeric AS food_cost,
          COUNT(*)::int AS recipe_items
        FROM product_recipes pr JOIN inventory_items i ON i.id=pr.item_id
        GROUP BY pr.product_id
      )
      SELECT p.id,p.name,p.price::numeric AS price,
        COALESCE(s.units,0)::float AS units,
        COALESCE(s.revenue,0)::numeric AS revenue,
        COALESCE(c.food_cost,0)::numeric AS food_cost,
        COALESCE(c.recipe_items,0)::int AS recipe_items,
        (p.price-COALESCE(c.food_cost,0))::numeric AS contribution
      FROM restaurant_products p LEFT JOIN sold s ON s.product_id=p.id
      LEFT JOIN costs c ON c.product_id=p.id ORDER BY p.name`);
    const rows = result.rows.map((x: any) => ({
      id: Number(x.id), name: x.name, price: Number(x.price), units: Number(x.units),
      revenue: Number(x.revenue), foodCost: Number(x.food_cost), recipeItems: Number(x.recipe_items),
      contribution: Number(x.contribution), marginPercent: Number(x.price)>0 ? Number(x.contribution)/Number(x.price)*100 : null,
    }));
    const active = rows.filter((x: any) => x.units > 0 && x.recipeItems > 0);
    const avgUnits = active.length ? active.reduce((a: number,x: any)=>a+x.units,0)/active.length : 0;
    const avgContribution = active.length ? active.reduce((a: number,x: any)=>a+x.contribution,0)/active.length : 0;
    const products = rows.map((x: any) => {
      const hasRecipe = x.recipeItems > 0;
      const popular = x.units >= avgUnits && x.units > 0;
      const profitable = x.contribution >= avgContribution && x.contribution > 0;
      let classKey = 'unmeasured';
      if (hasRecipe && x.units > 0) classKey = popular ? (profitable ? 'star' : 'plowhorse') : (profitable ? 'puzzle' : 'dog');
      return { ...x, classKey, recommendation: !hasRecipe ? 'أكمل وصفة الوجبة وتكلفة المكونات أولاً.' : x.units===0 ? 'لا توجد مبيعات مسجلة خلال 30 يوماً؛ راجع ظهورها في القائمة والطلب عليها.' : classKey==='star' ? 'حافظ على الجودة والتوفر، وراقب المخزون لتجنب نفادها.' : classKey==='plowhorse' ? 'مبيعاتها جيدة لكن هامش المساهمة منخفض؛ راجع حجم الحصة أو تكلفة المكونات قبل تغيير السعر.' : classKey==='puzzle' ? 'هامشها جيد لكن الطلب ضعيف؛ جرّب تحسين الصورة والوصف أو عرضاً محدوداً.' : 'راجع جدوى استمرارها أو عدّل الوصفة والتسعير بعد التأكد من دقة التكلفة.' };
    });
    res.json({ periodDays: 30, averages: { units: avgUnits, contribution: avgContribution }, products,
      note: 'تحليل هندسة القائمة يقارن كمية البيع وهامش المساهمة بين الوجبات ذات الوصفات المسجلة. التكلفة تشمل المواد المسجلة فقط ولا تشمل العمالة والتغليف والهدر والعمولات. لا يتم تغيير الأسعار تلقائياً.' });
  } catch (e) { req.log.error({ err: e }, 'Menu engineering failed'); res.status(500).json({ error: 'تعذر تحليل ربحية القائمة؛ تأكد من إعداد المخزون والوصفات' }); }
});

router.post('/admin/assistant/ask', async (req, res) => {
  if (!authorized(req)) { res.status(401).json({ error: 'غير مصرح بالدخول' }); return; }
  const question = typeof req.body?.question === 'string' ? req.body.question.trim().slice(0, 500) : '';
  if (!question) { res.status(400).json({ error: 'اكتب سؤالك أولاً' }); return; }
  try {
    const f = await collectFacts();
    const q = question.toLowerCase();
    let answer = '';
    let evidence: string[] = [];
    if (/ربح|ارباح|أرباح|صافي/.test(q)) {
      answer = `المبيعات المسلّمة هذا الشهر ${money(f.revenue)}، والمصروفات المسجلة ${money(f.expenses)}، وتكلفة المواد التقديرية من الوصفات ${money(f.estimatedFoodCost)}. الفرق الأولي بعد هذين البندين ${money(f.revenue - f.expenses - f.estimatedFoodCost)}، وليس صافي الربح النهائي؛ فقد لا تشمل البيانات الرواتب والهدر والتغليف وكل الالتزامات.`;
      evidence = ['الطلبات المسلّمة فقط تدخل في المبيعات.', 'المصروفات مأخوذة من سجل المصروفات للشهر الحالي.', 'لا تُعرض هذه القيمة كربح صافٍ.'];
    } else if (/مخزون|ناقص|شراء|اشتر|نفد|نفاد|متى.*ينفد|كم.*يكفي/.test(q)) {
      answer = f.lowStock.length ? `مواد وصلت إلى حد إعادة الطلب: ${f.lowStock.map((x: any) => `${x.name} (${x.quantity} ${x.unit}، الحد ${x.minimum})`).join('؛ ')}. ` : 'لا توجد مواد تحت حد إعادة الطلب المسجل. ';
      const forecast = f.stockForecast.filter((x: any) => x.daysLeft !== null);
      answer += forecast.length ? `تقدير النفاد حسب صرف آخر 7 أيام: ${forecast.map((x: any) => `${x.name}: ${x.daysLeft} يوم تقريباً`).join('، ')}.` : 'لا تتوفر حركات صرف كافية لتقدير أيام النفاد.';
      evidence = ['التوقع يفترض استمرار متوسط الصرف المسجل خلال آخر 7 أيام.', 'حدّث حركات المخزون باستمرار؛ التقدير لا يضمن موعد النفاد الفعلي.'];
    } else if (/طلب|طلبات|نشط|نشطة/.test(q)) {
      answer = `لديك ${f.active} طلبات نشطة حالياً، وأُنجز ${f.delivered} طلباً مسلّماً منذ بداية الشهر.`;
      evidence = ['النشط يشمل الحالات المستلمة وقيد التجهيز والجاهزة.', 'المسلّم محسوب من بداية الشهر الحالي.'];
    } else if (/مبيع|وجبة|وجبات|الأكثر|الاكثر/.test(q)) {
      answer = f.topProducts.length ? `أكثر المنتجات طلباً هذا الشهر حسب الطلبات المسلّمة: ${f.topProducts.map((p: any, i: number) => `${i + 1}) ${p.name}: ${p.quantity} وحدة`).join('، ')}.` : 'لا توجد طلبات مسلّمة كافية هذا الشهر لترتيب الوجبات.';
      evidence = ['الترتيب مبني على كميات العناصر داخل الطلبات المسلّمة.', 'النتيجة لا تقيس هامش الربح.'];
    } else {
      answer = 'أستطيع حالياً تحليل المبيعات والوجبات الأكثر طلباً والمخزون وتقدير أيام النفاد والفرق الأولي بين المبيعات والمصروفات وتكلفة المواد. جرّب سؤالاً مثل: ما أكثر وجبة مبيعاً؟ أو ما المواد التي يجب شراؤها؟';
      evidence = ['المساعد الحالي تحليلي يعتمد على بيانات قاعدة البيانات وقواعد واضحة، وليس نموذج ذكاء اصطناعي خارجي.'];
    }
    res.json({ question, answer, evidence, generatedAt: new Date().toISOString() });
  } catch (e) { req.log.error({ err: e }, 'Assistant question failed'); res.status(500).json({ error: 'تعذر الإجابة من بيانات المطعم حالياً' }); }
});

export default router;
