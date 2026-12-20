
import { and, eq, sql } from "drizzle-orm";
import { Router, type IRouter } from "express";
import { CreateOrderBody, CreateOrderResponse } from "@workspace/api-zod";
import { db, orderCountersTable, ordersTable } from "@workspace/db";
import { menuCatalog } from "../lib/menu-catalog";
import { orderEvents } from "../lib/order-events";
import { pool } from "@workspace/db";

const router: IRouter = Router();
const COUNTER_KEY = "restaurant";
const DELIVERY_FEE = 500;
const oneLine = (value: string) => value.replace(/[\r\n\t]+/g, " ").trim();

// Public customer tracking: order number + the phone used at checkout are both required.
router.get("/orders/:orderNumber/status", async (req, res): Promise<void> => {
  const orderNumber = Number(req.params.orderNumber);
  const phone = typeof req.query.phone === "string" ? req.query.phone.trim() : "";

  if (!Number.isSafeInteger(orderNumber) || orderNumber < 1001 || phone.length < 7 || phone.length > 20) {
    res.status(400).json({ error: "بيانات متابعة الطلب غير صحيحة." });
    return;
  }

  try {
    const [order] = await db
      .select({
        orderNumber: ordersTable.orderNumber,
        status: ordersTable.status,
      })
      .from(ordersTable)
      .where(and(
        eq(ordersTable.orderNumber, orderNumber),
        eq(ordersTable.customerPhone, phone),
      ))
      .limit(1);

    res.setHeader("Cache-Control", "no-store");
    if (!order) {
      // Do not reveal whether an order number exists for a different phone.
      res.status(404).json({ error: "لم يتم العثور على الطلب بهذه البيانات." });
      return;
    }

    res.json({ orderNumber: order.orderNumber, status: order.status });
  } catch (error) {
    req.log.error({ err: error }, "Could not load public order status");
    res.status(500).json({ error: "تعذر تحديث حالة الطلب حالياً." });
  }
});

// The database is the source of truth. Telegram is an optional notification channel.
router.post("/orders", async (req, res): Promise<void> => {
  const parsed = CreateOrderBody.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: "بيانات الطلب غير مكتملة أو غير صحيحة." });
    return;
  }

  const { customer, location, items, idempotencyKey } = parsed.data;

  const verifiedItems = [] as Array<{
    productId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;

  for (const item of items) {
    let product = menuCatalog[item.productId];

    if (!product && /^\d+$/.test(item.productId)) {
      try {
        const result = await pool.query(
          "SELECT name, price FROM restaurant_products WHERE id = $1 AND active = TRUE LIMIT 1",
          [Number(item.productId)],
        );

        if (result.rows[0]) {
          product = {
            name: String(result.rows[0].name),
            price: Number(result.rows[0].price),
          };
        }
      } catch (error) {
        req.log.error({ err: error }, "Could not validate database product");
      }
    }

    if (
      !product ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 30
    ) {
      res.status(400).json({
        error: "توجد وجبة غير متاحة أو كمية غير صحيحة.",
      });
      return;
    }

    verifiedItems.push({
      productId: item.productId,
      name: product.name,
      quantity: item.quantity,
      unitPrice: product.price,
      lineTotal: product.price * item.quantity,
    });
  }

  const subtotal = verifiedItems.reduce(
    (sum, item) => sum + item.lineTotal,
    0,
  );

  const total = subtotal + DELIVERY_FEE;

  let order: typeof ordersTable.$inferSelect;
  let isNewOrder = false;

  try {
    order = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${idempotencyKey}, 0))`,
      );

      const [existing] = await tx
        .select()
        .from(ordersTable)
        .where(eq(ordersTable.idempotencyKey, idempotencyKey))
        .for("update")
        .limit(1);

      if (existing) return existing;

      await tx
        .insert(orderCountersTable)
        .values({
          key: COUNTER_KEY,
          nextOrderNumber: 1001,
        })
        .onConflictDoNothing();

      const [counter] = await tx
        .select()
        .from(orderCountersTable)
        .where(eq(orderCountersTable.key, COUNTER_KEY))
        .for("update")
        .limit(1);

      if (!counter) {
        throw new Error("Order counter unavailable");
      }

      const orderNumber = counter.nextOrderNumber;

      await tx
        .update(orderCountersTable)
        .set({ nextOrderNumber: orderNumber + 1 })
        .where(eq(orderCountersTable.key, COUNTER_KEY));

      const [created] = await tx
        .insert(ordersTable)
        .values({
          orderNumber,
          idempotencyKey,
          status: "received",
          customerName: customer.name.trim(),
          customerPhone: customer.phone.trim(),
          address: customer.address?.trim() ?? "",
          notes: customer.notes?.trim() ?? "",
          latitude: location.latitude,
          longitude: location.longitude,
          items: verifiedItems,
          subtotal,
          deliveryFee: DELIVERY_FEE,
          total,
        })
        .returning();

      if (!created) {
        throw new Error("Order insert failed");
      }

      isNewOrder = true;
      return created;
    });
  } catch (error) {
    req.log.error({ err: error }, "Could not save order");
    res.status(500).json({
      error: "تعذر حفظ الطلب الآن. حاول مرة أخرى.",
    });
    return;
  }

  // Notify the kitchen only when a genuinely new order was created.
  if (isNewOrder) {
    orderEvents.emit("new-order", {
      orderId: order.id,
    });
  }

  // Best-effort Telegram alert.
  const botToken = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;

  if (botToken && chatId && !order.telegramMessageId) {
    const price = (n: number) =>
      new Intl.NumberFormat("en-US").format(n);

    const message = [
      `🍗 طلب جديد — مطعم عبود بروستر #${order.orderNumber}`,
      `الاسم: ${oneLine(customer.name)}`,
      `الهاتف: ${oneLine(customer.phone)}`,
      `العنوان: ${oneLine(customer.address ?? "") || "العنوان على الخريطة"}`,
      "",
      "الوجبات:",
      ...verifiedItems.map(
        (i) => `• ${i.name} × ${i.quantity} = ${price(i.lineTotal)} ر.ي`,
      ),
      "",
      `الإجمالي: ${price(total)} ر.ي`,
      `رسوم التوصيل: ${price(DELIVERY_FEE)} ر.ي`,
      `الموقع: https://www.google.com/maps?q=${location.latitude},${location.longitude}`,
      `ملاحظات: ${customer.notes?.trim() || "لا توجد"}`,
    ].join("\n");

    try {
      const response = await fetch(
        `https://api.telegram.org/bot${botToken}/sendMessage`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            text: message,
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(8000),
        },
      );

      const result = (await response.json()) as {
        ok?: boolean;
        result?: { message_id?: number };
      };

      if (result.ok && result.result?.message_id) {
        await db
          .update(ordersTable)
          .set({ telegramMessageId: result.result.message_id })
          .where(eq(ordersTable.id, order.id));
      }
    } catch (error) {
      req.log.warn(
        { err: error, orderNumber: order.orderNumber },
        "Telegram notification failed; order remains saved in website",
      );
    }
  }

  res.status(201).json(
    CreateOrderResponse.parse({
      orderNumber: order.orderNumber ?? order.id,
      message: "تم استلام طلبك بنجاح، وسيتم التواصل معك لتأكيده.",
    }),
  );
});

export default router;
