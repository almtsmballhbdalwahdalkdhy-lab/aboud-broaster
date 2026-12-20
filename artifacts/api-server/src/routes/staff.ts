import { Router, type IRouter, type Request } from "express";
import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { pool } from "@workspace/db";

const router: IRouter = Router();
const scrypt = promisify(scryptCallback);
const roles = ["manager", "cashier", "kitchen", "delivery"] as const;
type Role = typeof roles[number];
const permissions: Record<Role, string[]> = {
  manager: ["orders:read", "orders:update", "products:read", "products:write", "inventory:read", "inventory:write", "finance:read", "staff:read"],
  cashier: ["orders:read", "orders:update", "products:read"],
  kitchen: ["orders:read", "orders:update", "inventory:read"],
  delivery: ["orders:read", "orders:update"],
};
function adminAuthorized(req: Request) {
  const expected = process.env.ADMIN_API_KEY || "";
  const actual = req.header("x-admin-key") || "";
  return Boolean(expected && actual && expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual)));
}
async function ensureTables() {
  await pool.query(`CREATE TABLE IF NOT EXISTS restaurant_staff (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('manager','cashier','kitchen','delivery')),
    active BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS staff_sessions (
    id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES restaurant_staff(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS staff_audit_log (
    id BIGSERIAL PRIMARY KEY, staff_id BIGINT REFERENCES restaurant_staff(id) ON DELETE SET NULL,
    action TEXT NOT NULL, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS staff_attendance (
    id BIGSERIAL PRIMARY KEY, staff_id BIGINT NOT NULL REFERENCES restaurant_staff(id) ON DELETE CASCADE,
    check_in TIMESTAMPTZ NOT NULL DEFAULT NOW(), check_out TIMESTAMPTZ, note TEXT
  )`);
}
function hashToken(token: string) { return createHash("sha256").update(token).digest("hex"); }
async function passwordHash(password: string) {
  const salt = randomBytes(16).toString("hex");
  const derived = await scrypt(password, salt, 64) as Buffer;
  return `${salt}:${derived.toString("hex")}`;
}
async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  const derived = await scrypt(password, salt, 64) as Buffer;
  const expected = Buffer.from(hash, "hex");
  return expected.length === derived.length && timingSafeEqual(expected, derived);
}
async function employee(req: Request) {
  await ensureTables();
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return null;
  const result = await pool.query(`SELECT s.id, s.name, s.username, s.role FROM restaurant_staff s
    JOIN staff_sessions x ON x.staff_id=s.id WHERE x.token_hash=$1 AND x.expires_at>NOW() AND s.active=TRUE`, [hashToken(token)]);
  return result.rows[0] || null;
}
router.post("/staff/login", async (req, res): Promise<void> => {
  try {
    await ensureTables();
    const username = String(req.body?.username || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!username || !password) { res.status(400).json({ error: "أدخل اسم المستخدم وكلمة المرور" }); return; }
    const found = await pool.query("SELECT id,name,username,password_hash,role FROM restaurant_staff WHERE username=$1 AND active=TRUE", [username]);
    if (!found.rowCount || !(await verifyPassword(password, found.rows[0].password_hash))) { res.status(401).json({ error: "بيانات الدخول غير صحيحة" }); return; }
    const token = randomBytes(32).toString("base64url");
    await pool.query("INSERT INTO staff_sessions(staff_id,token_hash,expires_at) VALUES($1,$2,NOW()+INTERVAL '12 hours')", [found.rows[0].id, hashToken(token)]);
    await pool.query("INSERT INTO staff_audit_log(staff_id,action) VALUES($1,'login')", [found.rows[0].id]);
    const { password_hash: _secret, ...safe } = found.rows[0];
    res.json({ token, expiresIn: 43200, employee: { ...safe, permissions: permissions[safe.role as Role] } });
  } catch (error) { req.log.error({ err: error }, "Staff login failed"); res.status(500).json({ error: "تعذر تسجيل الدخول" }); }
});
router.get("/staff/me", async (req, res): Promise<void> => {
  try {
    const current = await employee(req);
    if (!current) { res.status(401).json({ error: "انتهت الجلسة، سجل الدخول مجدداً" }); return; }
    res.json({ employee: { ...current, permissions: permissions[current.role as Role] } });
  } catch (error) { req.log.error({ err: error }, "Staff profile failed"); res.status(500).json({ error: "تعذر تحميل الحساب" }); }
});
router.post("/staff/logout", async (req, res): Promise<void> => {
  try {
    await ensureTables();
    const token = (req.header("authorization") || "").replace(/^Bearer\s+/, "");
    if (token) await pool.query("DELETE FROM staff_sessions WHERE token_hash=$1", [hashToken(token)]);
    res.json({ success: true });
  } catch (error) { req.log.error({ err: error }, "Staff logout failed"); res.status(500).json({ error: "تعذر إنهاء الجلسة" }); }
});
router.get("/admin/staff", async (req, res): Promise<void> => {
  if (!adminAuthorized(req)) { res.status(401).json({ error: "غير مصرح بالدخول" }); return; }
  try { await ensureTables(); const rows = await pool.query("SELECT id,name,username,role,active,created_at FROM restaurant_staff ORDER BY id DESC"); res.json({ employees: rows.rows, roles }); }
  catch (error) { req.log.error({ err: error }, "Staff list failed"); res.status(500).json({ error: "تعذر تحميل الموظفين" }); }
});
router.post("/admin/staff", async (req, res): Promise<void> => {
  if (!adminAuthorized(req)) { res.status(401).json({ error: "غير مصرح بالدخول" }); return; }
  try {
    await ensureTables();
    const name = String(req.body?.name || "").trim();
    const username = String(req.body?.username || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const role = String(req.body?.role || "");
    if (name.length < 2 || !/^[a-zA-Z0-9_.-]{3,32}$/.test(username) || password.length < 10 || !roles.includes(role as Role)) {
      res.status(400).json({ error: "تحقق من الاسم واسم المستخدم (3-32 حرفاً) وكلمة المرور (10 أحرف على الأقل) والصلاحية" }); return;
    }
    const result = await pool.query("INSERT INTO restaurant_staff(name,username,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id,name,username,role,active,created_at", [name, username, await passwordHash(password), role]);
    res.status(201).json({ employee: result.rows[0] });
  } catch (error: any) { if (error?.code === "23505") { res.status(409).json({ error: "اسم المستخدم مستخدم بالفعل" }); return; } req.log.error({ err: error }, "Staff creation failed"); res.status(500).json({ error: "تعذر إنشاء حساب الموظف" }); }
});
router.patch("/admin/staff/:id", async (req, res): Promise<void> => {
  if (!adminAuthorized(req)) { res.status(401).json({ error: "غير مصرح بالدخول" }); return; }
  try {
    await ensureTables();
    const id = Number(req.params.id);
    const active = req.body?.active;
    const role = req.body?.role;
    if (!Number.isInteger(id) || id < 1 || (active === undefined && role === undefined) || (role !== undefined && !roles.includes(role))) { res.status(400).json({ error: "بيانات التعديل غير صحيحة" }); return; }
    const result = await pool.query("UPDATE restaurant_staff SET active=COALESCE($1,active), role=COALESCE($2,role), updated_at=NOW() WHERE id=$3 RETURNING id,name,username,role,active", [typeof active === "boolean" ? active : null, role || null, id]);
    if (!result.rowCount) { res.status(404).json({ error: "الموظف غير موجود" }); return; }
    if (active === false) await pool.query("DELETE FROM staff_sessions WHERE staff_id=$1", [id]);
    res.json({ employee: result.rows[0] });
  } catch (error) { req.log.error({ err: error }, "Staff update failed"); res.status(500).json({ error: "تعذر تعديل الموظف" }); }
});

router.get("/staff/attendance/today", async (req, res): Promise<void> => {
  try {
    const current = await employee(req);
    if (!current) { res.status(401).json({ error: "سجل الدخول أولاً" }); return; }
    const rows = await pool.query(`SELECT id,check_in,check_out,note FROM staff_attendance WHERE staff_id=$1 AND check_in::date=CURRENT_DATE ORDER BY id DESC LIMIT 1`, [current.id]);
    res.json({ attendance: rows.rows[0] || null });
  } catch (error) { req.log.error({ err: error }, "Attendance read failed"); res.status(500).json({ error: "تعذر تحميل سجل الحضور" }); }
});
router.post("/staff/attendance/check-in", async (req, res): Promise<void> => {
  try {
    const current = await employee(req);
    if (!current) { res.status(401).json({ error: "سجل الدخول أولاً" }); return; }
    const open = await pool.query("SELECT id FROM staff_attendance WHERE staff_id=$1 AND check_out IS NULL LIMIT 1", [current.id]);
    if (open.rowCount) { res.status(409).json({ error: "لديك حضور مفتوح بالفعل" }); return; }
    const result = await pool.query("INSERT INTO staff_attendance(staff_id,note) VALUES($1,$2) RETURNING id,check_in,check_out,note", [current.id, String(req.body?.note || "").slice(0,300)]);
    await pool.query("INSERT INTO staff_audit_log(staff_id,action) VALUES($1,'attendance_check_in')", [current.id]);
    res.status(201).json({ attendance: result.rows[0] });
  } catch (error) { req.log.error({ err: error }, "Attendance check-in failed"); res.status(500).json({ error: "تعذر تسجيل الحضور" }); }
});
router.post("/staff/attendance/check-out", async (req, res): Promise<void> => {
  try {
    const current = await employee(req);
    if (!current) { res.status(401).json({ error: "سجل الدخول أولاً" }); return; }
    const result = await pool.query(`UPDATE staff_attendance SET check_out=NOW() WHERE id=(SELECT id FROM staff_attendance WHERE staff_id=$1 AND check_out IS NULL ORDER BY id DESC LIMIT 1) RETURNING id,check_in,check_out,note`, [current.id]);
    if (!result.rowCount) { res.status(409).json({ error: "لا يوجد حضور مفتوح لإنهائه" }); return; }
    await pool.query("INSERT INTO staff_audit_log(staff_id,action) VALUES($1,'attendance_check_out')", [current.id]);
    res.json({ attendance: result.rows[0] });
  } catch (error) { req.log.error({ err: error }, "Attendance check-out failed"); res.status(500).json({ error: "تعذر تسجيل الانصراف" }); }
});
router.get("/admin/staff/attendance", async (req, res): Promise<void> => {
  if (!adminAuthorized(req)) { res.status(401).json({ error: "غير مصرح بالدخول" }); return; }
  try { await ensureTables(); const rows = await pool.query(`SELECT a.id,s.name,s.username,a.check_in,a.check_out,a.note FROM staff_attendance a JOIN restaurant_staff s ON s.id=a.staff_id ORDER BY a.check_in DESC LIMIT 200`); res.json({ attendance: rows.rows }); }
  catch (error) { req.log.error({ err: error }, "Attendance report failed"); res.status(500).json({ error: "تعذر تحميل تقرير الحضور" }); }
});
export default router;
