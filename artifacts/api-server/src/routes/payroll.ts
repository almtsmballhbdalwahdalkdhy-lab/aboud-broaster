import { Router, type IRouter, type Request } from 'express';
import { pool } from '@workspace/db';
const router: IRouter = Router();
function authorized(req: Request) {
  const expected = process.env.ADMIN_API_KEY || ''; const actual = req.header('x-admin-key') || '';
  return Boolean(expected && actual && expected.length === actual.length && actual === expected);
}
let setup: Promise<void> | null = null;
function ensureTables() {
  if (!setup) setup = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS restaurant_staff (id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('manager','cashier','kitchen','delivery')), active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS staff_payroll (
      id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES restaurant_staff(id) ON DELETE RESTRICT,
      pay_month DATE NOT NULL, base_salary INTEGER NOT NULL CHECK(base_salary >= 0),
      bonuses INTEGER NOT NULL DEFAULT 0 CHECK(bonuses >= 0), deductions INTEGER NOT NULL DEFAULT 0 CHECK(deductions >= 0),
      advances INTEGER NOT NULL DEFAULT 0 CHECK(advances >= 0), notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid','paid')),
      paid_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(staff_id,pay_month)
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS staff_payroll_transactions (
      id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES restaurant_staff(id) ON DELETE RESTRICT,
      kind TEXT NOT NULL CHECK(kind IN ('advance','deduction','bonus')), amount INTEGER NOT NULL CHECK(amount>0),
      note TEXT NOT NULL DEFAULT '', transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
  })().then(() => undefined);
  return setup;
}
router.get('/admin/payroll', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  try {
    await ensureTables();
    const month = typeof req.query.month === 'string' ? req.query.month : new Date().toISOString().slice(0,7);
    if (!/^\d{4}-\d{2}$/.test(month)) { res.status(400).json({error:'الشهر غير صحيح'}); return; }
    const result = await pool.query(`SELECT p.id,p.staff_id AS "staffId",s.name,s.username,s.role,p.pay_month AS "payMonth",p.base_salary AS "baseSalary",p.bonuses,p.deductions,p.advances,p.notes,p.status,p.paid_at AS "paidAt",(p.base_salary+p.bonuses-p.deductions-p.advances)::int AS net
      FROM staff_payroll p JOIN restaurant_staff s ON s.id=p.staff_id WHERE p.pay_month=$1::date ORDER BY s.name`,[`${month}-01`]);
    const staff = await pool.query(`SELECT id,name,username,role,active FROM restaurant_staff ORDER BY name`);
    const totals = result.rows.reduce((a:any,x:any)=>({gross:a.gross+Number(x.baseSalary)+Number(x.bonuses),deductions:a.deductions+Number(x.deductions)+Number(x.advances),net:a.net+Number(x.net),paid:a.paid+(x.status==='paid'?Number(x.net):0),unpaid:a.unpaid+(x.status==='unpaid'?Number(x.net):0)}),{gross:0,deductions:0,net:0,paid:0,unpaid:0});
    res.json({month,employees:staff.rows,payroll:result.rows,totals});
  } catch(e) { req.log.error({err:e},'Payroll read failed'); res.status(500).json({error:'تعذر تحميل الرواتب'}); }
});
router.post('/admin/payroll', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const staffId=Number(req.body?.staffId), month=String(req.body?.month||''), base=Number(req.body?.baseSalary), bonuses=Number(req.body?.bonuses||0), deductions=Number(req.body?.deductions||0), advances=Number(req.body?.advances||0), notes=String(req.body?.notes||'').slice(0,500);
  if (!Number.isInteger(staffId)||staffId<1||!/^\d{4}-\d{2}$/.test(month)||![base,bonuses,deductions,advances].every(x=>Number.isInteger(x)&&x>=0)||base+bonuses<deductions+advances) { res.status(400).json({error:'تحقق من الموظف والشهر والمبالغ؛ صافي الراتب لا يمكن أن يكون سالباً'}); return; }
  try { await ensureTables(); const r=await pool.query(`INSERT INTO staff_payroll(staff_id,pay_month,base_salary,bonuses,deductions,advances,notes) VALUES($1,$2::date,$3,$4,$5,$6,$7) ON CONFLICT(staff_id,pay_month) DO UPDATE SET base_salary=EXCLUDED.base_salary,bonuses=EXCLUDED.bonuses,deductions=EXCLUDED.deductions,advances=EXCLUDED.advances,notes=EXCLUDED.notes,updated_at=NOW() WHERE staff_payroll.status='unpaid' RETURNING id`,[staffId,`${month}-01`,base,bonuses,deductions,advances,notes]); if(!r.rowCount){res.status(409).json({error:'الراتب مدفوع بالفعل؛ لا يمكن تعديله'});return;} res.status(201).json({success:true,id:r.rows[0].id}); }
  catch(e:any) { if(e?.code==='23503'){res.status(404).json({error:'الموظف غير موجود'});return;} req.log.error({err:e},'Payroll save failed'); res.status(500).json({error:'تعذر حفظ الراتب'}); }
});
router.patch('/admin/payroll/:id/pay', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const id=Number(req.params.id); if(!Number.isInteger(id)||id<1){res.status(400).json({error:'رقم الراتب غير صحيح'});return;}
  try { await ensureTables(); const r=await pool.query(`UPDATE staff_payroll SET status='paid',paid_at=NOW(),updated_at=NOW() WHERE id=$1 AND status='unpaid' RETURNING id,status,paid_at AS "paidAt"`,[id]); if(!r.rowCount){res.status(404).json({error:'سجل الراتب غير موجود أو مدفوع مسبقاً'});return;} res.json({success:true,payroll:r.rows[0]}); }
  catch(e){req.log.error({err:e},'Payroll payment failed');res.status(500).json({error:'تعذر تسجيل صرف الراتب'});}
});
router.post('/admin/payroll/transactions', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const staffId=Number(req.body?.staffId), kind=String(req.body?.kind||''), amount=Number(req.body?.amount), note=String(req.body?.note||'').slice(0,300);
  if(!Number.isInteger(staffId)||staffId<1||!['advance','deduction','bonus'].includes(kind)||!Number.isInteger(amount)||amount<=0){res.status(400).json({error:'بيانات الحركة غير صحيحة'});return;}
  try { await ensureTables(); const r=await pool.query(`INSERT INTO staff_payroll_transactions(staff_id,kind,amount,note) VALUES($1,$2,$3,$4) RETURNING id,staff_id AS "staffId",kind,amount,note,transaction_date AS date`,[staffId,kind,amount,note]); res.status(201).json({transaction:r.rows[0]}); }
  catch(e){req.log.error({err:e},'Payroll transaction failed');res.status(500).json({error:'تعذر تسجيل الحركة'});}
});
router.get('/admin/payroll/transactions', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  try { await ensureTables(); const month=typeof req.query.month==='string'?req.query.month:new Date().toISOString().slice(0,7); const r=await pool.query(`SELECT t.id,t.staff_id AS "staffId",s.name,t.kind,t.amount,t.note,t.transaction_date AS date FROM staff_payroll_transactions t JOIN restaurant_staff s ON s.id=t.staff_id WHERE to_char(t.transaction_date,'YYYY-MM')=$1 ORDER BY t.transaction_date DESC,t.id DESC`,[month]); res.json({transactions:r.rows}); }
  catch(e){req.log.error({err:e},'Payroll transactions read failed');res.status(500).json({error:'تعذر تحميل السلف والخصومات'});}
});
export default router;
