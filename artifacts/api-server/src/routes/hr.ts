import { Router, type IRouter, type Request } from 'express';
import { pool } from '@workspace/db';

const router: IRouter = Router();
const authorized = (req: Request) => {
  const expected = process.env.ADMIN_API_KEY || '';
  const actual = req.header('x-admin-key') || '';
  return Boolean(expected && actual && expected.length === actual.length && actual === expected);
};
let setup: Promise<void> | null = null;
function ensureTables() {
  if (!setup) setup = (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS restaurant_staff (id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('manager','cashier','kitchen','delivery')), active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
    await pool.query(`CREATE TABLE IF NOT EXISTS staff_attendance (id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES restaurant_staff(id) ON DELETE CASCADE, check_in TIMESTAMPTZ NOT NULL DEFAULT NOW(), check_out TIMESTAMPTZ, note TEXT)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS hr_settings (
      id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id=1), shift_start TIME NOT NULL DEFAULT '09:00',
      grace_minutes INTEGER NOT NULL DEFAULT 10 CHECK(grace_minutes BETWEEN 0 AND 180),
      work_days_per_month INTEGER NOT NULL DEFAULT 26 CHECK(work_days_per_month BETWEEN 1 AND 31),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await pool.query(`INSERT INTO hr_settings(id) VALUES(1) ON CONFLICT(id) DO NOTHING`);
  })().then(() => undefined);
  return setup;
}
function validMonth(value: unknown): value is string { return typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value); }

// Dashboard combines operational and HR indicators without exposing customer details.
router.get('/admin/dashboard', async (req, res) => {
  if (!authorized(req)) { res.status(401).json({ error: 'غير مصرح بالدخول' }); return; }
  try {
    await ensureTables();
    const [orders, staff, attendance, payroll, finance] = await Promise.all([
      pool.query(`SELECT COUNT(*) FILTER (WHERE status IN ('received','preparing','ready'))::int AS active,
        COUNT(*) FILTER (WHERE status='delivered' AND created_at::date=CURRENT_DATE)::int AS delivered_today,
        COALESCE(SUM(total) FILTER (WHERE status='delivered' AND created_at::date=CURRENT_DATE),0)::int AS sales_today FROM orders`),
      pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE active)::int AS active FROM restaurant_staff`),
      pool.query(`SELECT COUNT(DISTINCT staff_id)::int AS present FROM staff_attendance WHERE check_in::date=CURRENT_DATE`),
      pool.query(`SELECT COALESCE(SUM(base_salary+bonuses-deductions-advances) FILTER (WHERE status='unpaid'),0)::int AS unpaid FROM staff_payroll WHERE pay_month=date_trunc('month',CURRENT_DATE)::date`),
      pool.query(`SELECT COALESCE(SUM(amount),0)::int AS expenses FROM restaurant_expenses WHERE expense_date=CURRENT_DATE`).catch(() => ({ rows: [{ expenses: 0 }] }))
    ]);
    res.json({ date: new Date().toISOString().slice(0,10), orders: orders.rows[0], staff: { ...staff.rows[0], present: Number(attendance.rows[0]?.present || 0) }, payroll: payroll.rows[0], expensesToday: Number(finance.rows[0]?.expenses || 0) });
  } catch (error) { req.log.error({ err: error }, 'HR dashboard failed'); res.status(500).json({ error: 'تعذر تحميل لوحة المؤشرات' }); }
});

router.get('/admin/hr/settings', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  try { await ensureTables(); const r=await pool.query(`SELECT shift_start::text AS "shiftStart",grace_minutes AS "graceMinutes",work_days_per_month AS "workDaysPerMonth" FROM hr_settings WHERE id=1`); res.json(r.rows[0]); }
  catch(error){req.log.error({err:error},'HR settings read failed');res.status(500).json({error:'تعذر تحميل إعدادات الدوام'});}
});
router.put('/admin/hr/settings', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const shiftStart=String(req.body?.shiftStart||''), grace=Number(req.body?.graceMinutes), days=Number(req.body?.workDaysPerMonth);
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(shiftStart)||!Number.isInteger(grace)||grace<0||grace>180||!Number.isInteger(days)||days<1||days>31){res.status(400).json({error:'تحقق من وقت الدوام وفترة السماح وأيام العمل الشهرية'});return;}
  try { await ensureTables(); await pool.query(`UPDATE hr_settings SET shift_start=$1::time,grace_minutes=$2,work_days_per_month=$3,updated_at=NOW() WHERE id=1`,[shiftStart,grace,days]); res.json({success:true}); }
  catch(error){req.log.error({err:error},'HR settings update failed');res.status(500).json({error:'تعذر حفظ إعدادات الدوام'});}
});

router.get('/admin/hr/attendance-summary', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const month= req.query.month;
  if(!validMonth(month)){res.status(400).json({error:'حدد الشهر بصيغة YYYY-MM'});return;}
  try {
    await ensureTables();
    const [settings, rows] = await Promise.all([
      pool.query(`SELECT shift_start::text AS "shiftStart",grace_minutes AS "graceMinutes",work_days_per_month AS "workDaysPerMonth" FROM hr_settings WHERE id=1`),
      pool.query(`SELECT s.id AS "staffId",s.name,s.role,COUNT(DISTINCT a.check_in::date)::int AS "daysPresent",
        COUNT(*) FILTER (WHERE a.check_out IS NULL)::int AS "openShifts",
        COALESCE(SUM(GREATEST(0,FLOOR(EXTRACT(EPOCH FROM (a.check_out-a.check_in))/60)) ) FILTER (WHERE a.check_out IS NOT NULL),0)::int AS "minutesWorked",
        COUNT(*) FILTER (WHERE a.check_in::time > (SELECT shift_start + grace_minutes * INTERVAL '1 minute' FROM hr_settings WHERE id=1))::int AS "lateShifts"
        FROM restaurant_staff s LEFT JOIN staff_attendance a ON a.staff_id=s.id AND to_char(a.check_in,'YYYY-MM')=$1
        WHERE s.active=TRUE GROUP BY s.id,s.name,s.role ORDER BY s.name`,[month])
    ]);
    const settingsRow=settings.rows[0];
    const result=rows.rows.map((r:any)=>({...r,daysAbsent:Math.max(0,Number(settingsRow.workDaysPerMonth)-Number(r.daysPresent)),lateMinutes:0}));
    res.json({month,settings:settingsRow,attendance:result});
  } catch(error){req.log.error({err:error},'Attendance summary failed');res.status(500).json({error:'تعذر حساب ملخص الحضور'});}
});

// Preview only: manager reviews attendance-based deductions before generating payroll.
router.post('/admin/hr/payroll-preview', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const month=String(req.body?.month||'');
  if(!validMonth(month)){res.status(400).json({error:'حدد الشهر بصيغة YYYY-MM'});return;}
  try {
    await ensureTables();
    const [settings, staff] = await Promise.all([
      pool.query(`SELECT work_days_per_month AS days FROM hr_settings WHERE id=1`),
      pool.query(`SELECT s.id,s.name,s.role,p.base_salary,p.bonuses,p.deductions,p.advances,p.status,
        COUNT(DISTINCT a.check_in::date)::int AS present_days
        FROM restaurant_staff s LEFT JOIN staff_payroll p ON p.staff_id=s.id AND p.pay_month=$1::date
        LEFT JOIN staff_attendance a ON a.staff_id=s.id AND to_char(a.check_in,'YYYY-MM')=$2
        WHERE s.active=TRUE GROUP BY s.id,s.name,s.role,p.base_salary,p.bonuses,p.deductions,p.advances,p.status ORDER BY s.name`,[`${month}-01`,month])
    ]);
    const workDays=Number(settings.rows[0]?.days||26);
    const preview=staff.rows.map((r:any)=>{
      const base=Number(r.base_salary||0), present=Number(r.present_days||0), absent=Math.max(0,workDays-present);
      const absenceDeduction=base>0?Math.round(base*absent/workDays):0;
      const net=Math.max(0,base+Number(r.bonuses||0)-Number(r.deductions||0)-Number(r.advances||0)-absenceDeduction);
      return {staffId:Number(r.id),name:r.name,role:r.role,baseSalary:base,presentDays:present,workDays,absentDays:absent,absenceDeduction,bonuses:Number(r.bonuses||0),otherDeductions:Number(r.deductions||0),advances:Number(r.advances||0),net,status:r.status||'not_created'};
    });
    res.json({month,workDays,preview,note:'الحساب تقديري على أساس أيام العمل المحددة والراتب الأساسي. راجع الإجازات والغياب المبرر قبل اعتماد المسير.'});
  } catch(error){req.log.error({err:error},'Payroll preview failed');res.status(500).json({error:'تعذر إعداد معاينة الرواتب'});}
});
export default router;
