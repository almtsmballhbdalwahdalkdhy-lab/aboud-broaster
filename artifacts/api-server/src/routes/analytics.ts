import { Router, type IRouter, type Request } from 'express';
import { pool } from '@workspace/db';
const router: IRouter = Router();
const authorized = (req: Request) => {
  const expected = process.env.ADMIN_API_KEY || '';
  const actual = req.header('x-admin-key') || '';
  return Boolean(expected && actual && expected.length === actual.length && actual === expected);
};
const validDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
router.get('/admin/analytics', async (req, res) => {
  if (!authorized(req)) { res.status(401).json({ error: 'غير مصرح بالدخول' }); return; }
  const from = req.query.from;
  const to = req.query.to;
  if (!validDate(from) || !validDate(to) || from > to) { res.status(400).json({ error: 'حدد فترة صحيحة من وإلى' }); return; }
  try {
    const span = Math.max(1, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1);
    const prevTo = new Date(Date.parse(`${from}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
    const prevFrom = new Date(Date.parse(`${prevTo}T00:00:00Z`) - (span - 1) * 86400000).toISOString().slice(0, 10);
    const [summary, previous, daily, products, hours, lowStock] = await Promise.all([
      pool.query(`SELECT COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
        COUNT(*) FILTER (WHERE status IN ('received','preparing','ready'))::int AS active,
        COALESCE(SUM(total) FILTER (WHERE status='delivered'),0)::int AS revenue,
        COALESCE(AVG(total) FILTER (WHERE status='delivered'),0)::numeric(12,2) AS average_order
        FROM orders WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')`, [from, to]),
      pool.query(`SELECT COUNT(*) FILTER (WHERE status='delivered')::int AS delivered,
        COALESCE(SUM(total) FILTER (WHERE status='delivered'),0)::int AS revenue
        FROM orders WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')`, [prevFrom, prevTo]),
      pool.query(`SELECT to_char(d.day,'YYYY-MM-DD') AS date, COALESCE(SUM(o.total) FILTER (WHERE o.status='delivered'),0)::int AS revenue,
        COUNT(o.id) FILTER (WHERE o.status='delivered')::int AS orders
        FROM generate_series($1::date,$2::date,interval '1 day') d(day)
        LEFT JOIN orders o ON o.created_at >= d.day AND o.created_at < d.day + interval '1 day'
        GROUP BY d.day ORDER BY d.day`, [from, to]),
      pool.query(`SELECT item->>'name' AS name, SUM((item->>'quantity')::int)::int AS quantity,
        SUM((item->>'lineTotal')::numeric)::int AS revenue
        FROM orders o CROSS JOIN LATERAL jsonb_array_elements(o.items) item
        WHERE o.status='delivered' AND o.created_at >= $1::date AND o.created_at < ($2::date + interval '1 day')
        GROUP BY item->>'name' ORDER BY quantity DESC, revenue DESC LIMIT 10`, [from, to]),
      pool.query(`SELECT EXTRACT(HOUR FROM created_at)::int AS hour, COUNT(*)::int AS orders
        FROM orders WHERE status='delivered' AND created_at >= $1::date AND created_at < ($2::date + interval '1 day')
        GROUP BY 1 ORDER BY orders DESC, hour LIMIT 6`, [from, to]),
      pool.query(`SELECT COUNT(*)::int AS count FROM restaurant_products WHERE active=TRUE AND stock <= 5`).catch(() => ({ rows: [{ count: 0 }] })),
    ]);
    const now = summary.rows[0] || {};
    const before = previous.rows[0] || {};
    const revenue = Number(now.revenue || 0), previousRevenue = Number(before.revenue || 0);
    const percentChange = previousRevenue === 0 ? null : Math.round(((revenue - previousRevenue) / previousRevenue) * 1000) / 10;
    res.json({ from, to, previousFrom: prevFrom, previousTo: prevTo,
      summary: { delivered: Number(now.delivered || 0), active: Number(now.active || 0), revenue,
        averageOrder: Number(now.average_order || 0), previousRevenue, previousDelivered: Number(before.delivered || 0), percentChange },
      daily: daily.rows, topProducts: products.rows, peakHours: hours.rows,
      alerts: { lowStock: Number(lowStock.rows[0]?.count || 0) },
      note: 'الإيرادات محسوبة من الطلبات المسلّمة فقط. لا تمثل صافي الربح؛ تكلفة المكونات والمصروفات تحتاج مراجعة وربطاً محاسبياً.' });
  } catch (error) { req.log.error({ err: error }, 'Analytics report failed'); res.status(500).json({ error: 'تعذر تحميل التحليلات حالياً' }); }
});
export default router;
