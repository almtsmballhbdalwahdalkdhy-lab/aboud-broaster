import { createHash } from "node:crypto";
import { desc, sql } from "drizzle-orm";
import { Router, type IRouter, type Request } from "express";
import { db, ordersTable, pool } from "@workspace/db";
import { orderEvents } from "../lib/order-events";

const router: IRouter = Router();

function authorized(req: Request) {
  const configuredKey = process.env.ADMIN_API_KEY;
  const suppliedKey = req.header("x-admin-key");

  return Boolean(
    configuredKey &&
      suppliedKey &&
      suppliedKey.length === configuredKey.length &&
      suppliedKey === configuredKey,
  );
}

// Validate a kitchen employee session.
async function kitchenEmployee(req: Request) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";

  if (!token) return null;

  const tokenHash = createHash("sha256").update(token).digest("hex");

  const result = await pool.query(
    `SELECT s.id, s.name, s.username, s.role
     FROM restaurant_staff s
     JOIN staff_sessions x ON x.staff_id = s.id
     WHERE x.token_hash = $1
       AND x.expires_at > NOW()
       AND s.active = TRUE`,
    [tokenHash],
  );

  const employee = result.rows[0];

  if (!employee || employee.role !== "kitchen") {
    return null;
  }

  return employee;
}

// Validate a delivery employee session.
async function deliveryEmployee(req: Request) {
  const header = req.header("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";

  if (!token) return null;

  const tokenHash = createHash("sha256").update(token).digest("hex");

  const result = await pool.query(
    `SELECT s.id, s.name, s.username, s.role
     FROM restaurant_staff s
     JOIN staff_sessions x ON x.staff_id = s.id
     WHERE x.token_hash = $1
       AND x.expires_at > NOW()
       AND s.active = TRUE`,
    [tokenHash],
  );

  const employee = result.rows[0];

  if (!employee || employee.role !== "delivery") {
    return null;
  }

  return employee;
}

// Real-time notifications for the admin dashboard.
router.get("/admin/events", (req, res) => {
  if (!authorized(req)) {
    res.status(401).json({ error: "غير مصرح بالدخول" });
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");

  res.flushHeaders();

  const onNewOrder = (event: { orderId: number }) => {
    if (!res.writableEnded && !res.destroyed) {
      res.write("event: new-order\n");
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    }
  };

  orderEvents.on("new-order", onNewOrder);

  const heartbeat = setInterval(() => {
    if (!res.writableEnded && !res.destroyed) {
      res.write(": heartbeat\n\n");
    }
  }, 25000);

  res.on("close", () => {
    clearInterval(heartbeat);
    orderEvents.removeListener("new-order", onNewOrder);
  });
});

// Admin summary: admin key only.
router.get("/admin/summary", async (req, res): Promise<void> => {
  if (!authorized(req)) {
    res.status(401).json({ error: "غير مصرح بالدخول" });
    return;
  }

  try {
    const [totals] = await db
      .select({
        orderCount: sql<number>`count(*)::int`,
        revenue: sql<number>`coalesce(sum(${ordersTable.total}) filter (where ${ordersTable.status} not in ('cancelled','failed')), 0)::int`,
        pendingCount: sql<number>`count(*) filter (where ${ordersTable.status} in ('received','preparing','ready','sending','unknown'))::int`,
      })
      .from(ordersTable);

    const recentOrders = await db
      .select()
      .from(ordersTable)
      .orderBy(desc(ordersTable.createdAt))
      .limit(100);

    res.json({ totals, recentOrders });
  } catch (error) {
    req.log.error({ err: error }, "Admin summary failed");
    res.status(500).json({
      error: "تعذر تحميل بيانات لوحة التحكم",
    });
  }
});

// Kitchen: only active orders and limited order information.
router.get("/kitchen/orders", async (req, res): Promise<void> => {
  try {
    const employee = await kitchenEmployee(req);

    if (!employee) {
      res.status(401).json({ error: "انتهت الجلسة أو لا تملك صلاحية المطبخ" });
      return;
    }

    const orders = await db
      .select()
      .from(ordersTable)
      .orderBy(desc(ordersTable.createdAt))
      .limit(100);

    const activeOrders = orders
      .filter((order) =>
        ["received", "preparing", "ready"].includes(order.status),
      )
      .map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        address: order.address,
        notes: order.notes,
        items: order.items,
        total: order.total,
        createdAt: order.createdAt,
      }));

    res.json({ recentOrders: activeOrders });
  } catch (error) {
    req.log.error({ err: error }, "Kitchen orders failed");
    res.status(500).json({
      error: "تعذر تحميل طلبات المطبخ",
    });
  }
});

// Delivery: only ready and sending orders.
router.get("/delivery/orders", async (req, res): Promise<void> => {
  try {
    const employee = await deliveryEmployee(req);

    if (!employee) {
      res.status(401).json({ error: "غير مصرح لموظف التوصيل" });
      return;
    }

    const orders = await db
      .select()
      .from(ordersTable)
      .orderBy(desc(ordersTable.createdAt))
      .limit(100);

    const deliveryOrders = orders
      .filter((order) => ["ready", "sending"].includes(order.status))
      .map((order) => ({
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        address: order.address,
        notes: order.notes,
        items: order.items,
        total: order.total,
        createdAt: order.createdAt,
      }));

    res.json({ recentOrders: deliveryOrders });
  } catch (error) {
    req.log.error({ err: error }, "Delivery orders failed");
    res.status(500).json({ error: "تعذر تحميل طلبات التوصيل" });
  }
});

// Update order status.
// Admin can use all allowed statuses.
// Kitchen staff can only move received -> preparing -> ready.
router.patch("/admin/orders/:id/status", async (req, res): Promise<void> => {
  let kitchenUser: Awaited<ReturnType<typeof kitchenEmployee>> = null;
  let deliveryUser: Awaited<ReturnType<typeof deliveryEmployee>> = null;

  if (!authorized(req)) {
    try {
      kitchenUser = await kitchenEmployee(req);

      if (!kitchenUser) {
        deliveryUser = await deliveryEmployee(req);
      }
    } catch (error) {
      req.log.error({ err: error }, "Employee authentication failed");
      res.status(500).json({ error: "تعذر التحقق من جلسة الموظف" });
      return;
    }

    if (!kitchenUser && !deliveryUser) {
      res.status(401).json({ error: "غير مصرح بالدخول" });
      return;
    }
  }

  const id = Number(req.params.id);
  const status = (req.body as { status?: string }).status;

  const allowed = [
    "received",
    "preparing",
    "ready",
    "sending",
    "delivered",
    "cancelled",
  ];

  if (
    !Number.isInteger(id) ||
    id < 1 ||
    !status ||
    !allowed.includes(status)
  ) {
    res.status(400).json({ error: "حالة الطلب غير صحيحة" });
    return;
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(`CREATE TABLE IF NOT EXISTS inventory_items (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      unit TEXT NOT NULL DEFAULT 'قطعة',
      quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK(quantity >= 0),
      min_quantity NUMERIC(12,3) NOT NULL DEFAULT 0 CHECK(min_quantity >= 0),
      unit_cost INTEGER NOT NULL DEFAULT 0 CHECK(unit_cost >= 0),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

    await client.query(`CREATE TABLE IF NOT EXISTS inventory_movements (
      id BIGSERIAL PRIMARY KEY,
      item_id BIGINT NOT NULL REFERENCES inventory_items(id),
      movement_type TEXT NOT NULL CHECK(movement_type IN ('in','out','adjustment')),
      quantity NUMERIC(12,3) NOT NULL CHECK(quantity > 0),
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);

    await client.query(`CREATE TABLE IF NOT EXISTS product_recipes (
      id BIGSERIAL PRIMARY KEY,
      product_id BIGINT NOT NULL REFERENCES restaurant_products(id) ON DELETE CASCADE,
      item_id BIGINT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      quantity NUMERIC(12,3) NOT NULL CHECK(quantity > 0),
      UNIQUE(product_id,item_id)
    )`);

    await client.query(`CREATE TABLE IF NOT EXISTS order_inventory_deductions (
      order_id BIGINT NOT NULL,
      item_id BIGINT NOT NULL REFERENCES inventory_items(id),
      quantity NUMERIC(12,3) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY(order_id,item_id)
    )`);

    const found = await client.query(
      "SELECT id,status,items FROM orders WHERE id=$1 FOR UPDATE",
      [id],
    );

    if (!found.rowCount) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: "الطلب غير موجود" });
      return;
    }

    const oldStatus = String(found.rows[0].status);

    // Kitchen employees have strictly limited transitions.
    if (kitchenUser) {
      const validKitchenTransition =
        (oldStatus === "received" && status === "preparing") ||
        (oldStatus === "preparing" && status === "ready");

      if (!validKitchenTransition) {
        await client.query("ROLLBACK");
        res.status(403).json({
          error: "لا تملك صلاحية تنفيذ هذا التغيير",
        });
        return;
      }
    }

    // Delivery employees can only accept ready orders and complete delivery.
    if (deliveryUser) {
      const validDeliveryTransition =
        (oldStatus === "ready" && status === "sending") ||
        (oldStatus === "sending" && status === "delivered");

      if (!validDeliveryTransition) {
        await client.query("ROLLBACK");
        res.status(403).json({
          error: "لا تملك صلاحية تنفيذ هذا التغيير",
        });
        return;
      }
    }

    // Deduct recipe ingredients exactly once when preparation starts.
    if (status === "preparing" && oldStatus !== "preparing") {
      const orderItems = Array.isArray(found.rows[0].items)
        ? found.rows[0].items
        : [];

      const requirements = new Map<number, number>();

      for (const line of orderItems as Array<{
        productId?: string | number;
        quantity?: number;
      }>) {
        const productId = Number(line.productId);
        const quantity = Number(line.quantity);

        if (
          !Number.isInteger(productId) ||
          productId < 1 ||
          !Number.isInteger(quantity) ||
          quantity < 1
        ) {
          continue;
        }

        const recipe = await client.query(
          "SELECT item_id, quantity FROM product_recipes WHERE product_id=$1",
          [productId],
        );

        for (const ingredient of recipe.rows) {
          const itemId = Number(ingredient.item_id);

          requirements.set(
            itemId,
            (requirements.get(itemId) || 0) +
              Number(ingredient.quantity) * quantity,
          );
        }
      }

      for (const [itemId, required] of requirements) {
        const alreadyDeducted = await client.query(
          "SELECT 1 FROM order_inventory_deductions WHERE order_id=$1 AND item_id=$2 LIMIT 1",
          [id, itemId],
        );

        if (alreadyDeducted.rowCount) continue;

        const stock = await client.query(
          "SELECT name,unit,quantity FROM inventory_items WHERE id=$1 FOR UPDATE",
          [itemId],
        );

        if (
          !stock.rowCount ||
          Number(stock.rows[0].quantity) < required
        ) {
          await client.query("ROLLBACK");

          res.status(409).json({
            error: `المخزون غير كافٍ من ${
              stock.rows[0]?.name || "إحدى المواد"
            }. المطلوب ${required} ${stock.rows[0]?.unit || ""}.`,
          });

          return;
        }

        await client.query(
          "UPDATE inventory_items SET quantity=quantity-$1,updated_at=NOW() WHERE id=$2",
          [required, itemId],
        );

        await client.query(
          "INSERT INTO inventory_movements(item_id,movement_type,quantity,note) VALUES($1,'out',$2,$3)",
          [
            itemId,
            required,
            `صرف تلقائي للطلب #${found.rows[0].id}`,
          ],
        );

        await client.query(
          "INSERT INTO order_inventory_deductions(order_id,item_id,quantity) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",
          [id, itemId, required],
        );
      }
    }

    const updated = await client.query(
      "UPDATE orders SET status=$1 WHERE id=$2 RETURNING id,status",
      [status, id],
    );

    await client.query("COMMIT");
    res.json(updated.rows[0]);
  } catch (error) {
    await client.query("ROLLBACK");
    req.log.error({ err: error }, "Order status update failed");
    res.status(500).json({
      error: "تعذر تحديث الطلب",
    });
  } finally {
    client.release();
  }
});

export default router;