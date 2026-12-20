import { Router, type IRouter, type Request } from "express";
import { pool } from "@workspace/db";
import { menuCatalog } from "../lib/menu-catalog";
const router: IRouter = Router();
function authorized(req: Request) {
  const configuredKey = process.env.ADMIN_API_KEY;
  const suppliedKey = req.header("x-admin-key");
  return Boolean(configuredKey && suppliedKey && suppliedKey.length === configuredKey.length && suppliedKey === configuredKey);
}
let ready: Promise<void> | null = null;
function ensureTable() {
  if (!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS restaurant_products (
    id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'عام',
    description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK (price >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0), image_url TEXT NOT NULL DEFAULT '',
    active BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`).then(async () => {
    // One-time import of the original menu so the first admin-managed catalog
    // starts with the restaurant's existing dishes instead of an empty screen.
    const count = await pool.query('SELECT COUNT(*)::int AS count FROM restaurant_products');
    if (Number(count.rows[0]?.count || 0) === 0) {
      const categoryFor = (id: string) => id.includes('broast') ? 'broast' : id.includes('grilled') || id.includes('rice') ? 'grill' : id.includes('shawarma') || id.includes('moka') ? 'shawarma' : id.includes('falafel') || id.includes('taameya') ? 'falafel' : id.includes('pizza') || id.includes('pie') ? 'pizza' : id.includes('juice') || id.includes('mango') || id.includes('strawberry') || id.includes('lemon') || id.includes('drink') ? 'juice' : id.includes('burger') || id.includes('zinger') ? 'burger' : 'snacks';
      for (const [key, product] of Object.entries(menuCatalog)) {
        await pool.query('INSERT INTO restaurant_products(name,category,description,price,stock,image_url,active) VALUES($1,$2,$3,$4,999,$5,TRUE)', [product.name, categoryFor(key), '', product.price, '']);
      }
    }
  });
  return ready;
}

// Public storefront feed: only active products are visible to customers.
router.get('/products', async (_req, res) => {
  try {
    await ensureTable();
    const result = await pool.query('SELECT id, name, category, description, price, image_url AS "imageUrl" FROM restaurant_products WHERE active = TRUE ORDER BY category, name');
    res.setHeader('Cache-Control', 'no-store');
    res.json({ products: result.rows });
  } catch {
    res.status(500).json({ error: 'تعذر تحميل قائمة الطعام' });
  }
});

router.get('/admin/products', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  try { await ensureTable(); const result = await pool.query('SELECT id, name, category, description, price, stock, image_url AS "imageUrl", active FROM restaurant_products ORDER BY id DESC'); res.json({products:result.rows}); }
  catch (e) { req.log.error({err:e},'Products load failed'); res.status(500).json({error:'تعذر تحميل المنتجات'}); }
});
router.post('/admin/products', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const {name,category='عام',description='',price,stock=0,imageUrl='',active=true}=req.body ?? {};
  if (typeof name!=='string'||!name.trim()||!Number.isInteger(Number(price))||Number(price)<0||!Number.isInteger(Number(stock))||Number(stock)<0) { res.status(400).json({error:'أدخل اسم المنتج وسعراً ومخزوناً صحيحين'}); return; }
  try { await ensureTable(); const r=await pool.query('INSERT INTO restaurant_products(name,category,description,price,stock,image_url,active) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id,name,category,description,price,stock,image_url AS "imageUrl",active',[name.trim(),category,description,Number(price),Number(stock),imageUrl,Boolean(active)]); res.status(201).json(r.rows[0]); }
  catch(e){req.log.error({err:e},'Product create failed');res.status(500).json({error:'تعذر حفظ المنتج'});}
});
router.patch('/admin/products/:id', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const id=Number(req.params.id); const {name,category,description,price,stock,imageUrl,active}=req.body ?? {};
  if(!Number.isInteger(id)||id<1||typeof name!=='string'||!name.trim()||!Number.isInteger(Number(price))||Number(price)<0||!Number.isInteger(Number(stock))||Number(stock)<0){res.status(400).json({error:'بيانات المنتج غير صحيحة'});return;}
  try { await ensureTable(); const r=await pool.query('UPDATE restaurant_products SET name=$1,category=$2,description=$3,price=$4,stock=$5,image_url=$6,active=$7,updated_at=NOW() WHERE id=$8 RETURNING id,name,category,description,price,stock,image_url AS "imageUrl",active',[name.trim(),category||'عام',description||'',Number(price),Number(stock),imageUrl||'',Boolean(active),id]); if(!r.rowCount){res.status(404).json({error:'المنتج غير موجود'});return;} res.json(r.rows[0]); }
  catch(e){req.log.error({err:e},'Product update failed');res.status(500).json({error:'تعذر تحديث المنتج'});}
});
router.delete('/admin/products/:id', async (req,res) => {
  if (!authorized(req)) { res.status(401).json({error:'غير مصرح بالدخول'}); return; }
  const id=Number(req.params.id); if(!Number.isInteger(id)||id<1){res.status(400).json({error:'رقم المنتج غير صحيح'});return;}
  try { await ensureTable(); const r=await pool.query('DELETE FROM restaurant_products WHERE id=$1',[id]); if(!r.rowCount){res.status(404).json({error:'المنتج غير موجود'});return;} res.json({success:true}); }
  catch(e){req.log.error({err:e},'Product delete failed');res.status(500).json({error:'تعذر حذف المنتج'});}
});
export default router;
