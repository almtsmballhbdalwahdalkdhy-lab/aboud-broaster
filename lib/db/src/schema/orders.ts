import { doublePrecision, integer, jsonb, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const orderCountersTable = pgTable("order_counters", {
  key: text("key").primaryKey(),
  nextOrderNumber: integer("next_order_number").notNull().default(1001),
});

export const ordersTable = pgTable(
  "orders",
  {
    id: integer("id").generatedAlwaysAsIdentity().primaryKey(),
    orderNumber: integer("order_number"),
    idempotencyKey: text("idempotency_key").notNull(),
    status: text("status").notNull().default("sending"),
    customerName: text("customer_name").notNull(),
    customerPhone: text("customer_phone").notNull(),
    address: text("address").notNull().default(""),
    notes: text("notes").notNull().default(""),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    items: jsonb("items").notNull(),
    subtotal: integer("subtotal").notNull(),
    deliveryFee: integer("delivery_fee").notNull(),
    total: integer("total").notNull(),
    telegramMessageId: integer("telegram_message_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderNumberUnique: uniqueIndex("orders_order_number_unique").on(table.orderNumber),
    idempotencyKeyUnique: uniqueIndex("orders_idempotency_key_unique").on(table.idempotencyKey),
  }),
);

export type InsertOrder = typeof ordersTable.$inferInsert;
export type Order = typeof ordersTable.$inferSelect;