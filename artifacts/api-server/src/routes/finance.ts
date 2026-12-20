import { Router, type IRouter, type Request } from 'express';
import { pool } from '@workspace/db';
const router: IRouter = Router();
function authorized(req: Request) {
  const expected = process.env.ADMIN_API_KEY; const actual = req.header('x-admin-key');
  return Boolean(expected && actual && actual.length === expected.length && actual === expected);
}
let setup: Promise<void> | null = null;
function ensureTable() {
  if (!setup) setup = pool.query(`CREATE TABLE IF NOT EXISTS restaurant_expenses (
    id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'عام',
    amount INTEGER NOT NULL CHECK (amount > 0), notes TEXT NOT NULL DEFAULT '',
    expense_date DATE NOT NULL DEFAULT CURRENT_DATE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`).then(() => undefined);
  return setup;
}
router.get('/admin/finance', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  try {
    await ensureTable();
    const from = typeof req.query.from === 'string' ? req.query.from : new Date(new Date().getFullYear(),new Date().getMonth(),1).toISOString().slice(0,10);
    const to = typeof req.query.to === 'string' ? req.query.to : new Date().toISOString().slice(0,10);
    const [sales, costs, expenses] = await Promise.all([
      pool.query(`SELECT COALESCE(SUM(total),0)::int AS revenue, COUNT(*)::int AS orders FROM orders WHERE status='delivered' AND created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')`,[from,to]),
      pool.query(`SELECT COALESCE(SUM(amount),0)::int AS expenses FROM restaurant_expenses WHERE expense_date BETWEEN $1::date AND $2::date`,[from,to]),
      pool.query(`SELECT id,title,category,amount,notes,expense_date AS "expenseDate",created_at AS "createdAt" FROM restaurant_expenses WHERE expense_date BETWEEN $1::date AND $2::date ORDER BY expense_date DESC, id DESC LIMIT 200`,[from,to])
    ]);
    const revenue=Number(sales.rows[0]?.revenue||0), expenseTotal=Number(costs.rows[0]?.expenses||0);
    res.json({from,to,summary:{revenue,orders:Number(sales.rows[0]?.orders||0),expenses:expenseTotal,net:revenue-expenseTotal},expenses:expenses.rows});
  } catch(e) { req.log.error({err:e},'Finance report failed'); res.status(500).json({error:'تعذر تحميل التقرير المالي'}); }
});
router.post('/admin/finance/expenses', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const {title,category='عام',amount,notes='',expenseDate} = req.body ?? {};
  if (typeof title!=='string'||!title.trim()||!Number.isInteger(Number(amount))||Number(amount)<=0) { res.status(400).json({error:'أدخل وصف المصروف ومبلغاً صحيحاً'}); return; }
  try { await ensureTable(); const result=await pool.query(`INSERT INTO restaurant_expenses(title,category,amount,notes,expense_date) VALUES($1,$2,$3,$4,COALESCE($5::date,CURRENT_DATE)) RETURNING id,title,category,amount,notes,expense_date AS "expenseDate"`,[title.trim(),String(category).slice(0,80),Number(amount),String(notes).slice(0,500),expenseDate||null]); res.status(201).json(result.rows[0]); }
  catch(e) { req.log.error({err:e},'Expense create failed'); res.status(500).json({error:'تعذر حفظ المصروف'}); }
});
router.delete('/admin/finance/expenses/:id', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const id=Number(req.params.id); if(!Number.isInteger(id)||id<1){res.status(400).json({error:'رقم المصروف غير صحيح'});return;}
  try { await ensureTable(); const result=await pool.query('DELETE FROM restaurant_expenses WHERE id=$1',[id]); if(!result.rowCount){res.status(404).json({error:'المصروف غير موجود'});return;} res.json({success:true}); }
  catch(e) { req.log.error({err:e},'Expense delete failed'); res.status(500).json({error:'تعذر حذف المصروف'}); }
});
export default router;
