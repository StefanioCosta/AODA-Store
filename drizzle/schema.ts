import { relations } from "drizzle-orm";
import { boolean, integer, pgEnum, pgTable, text, timestamp, uuid, varchar, index, uniqueIndex } from "drizzle-orm/pg-core";

export const profileRole = pgEnum("profile_role", ["client", "admin"]);
export const orderStatus = pgEnum("order_status", ["pending", "confirmed", "shipped", "delivered", "cancelled"]);
export const paymentMethod = pgEnum("payment_method", ["cod"]);

export const profiles = pgTable("profiles", { id: uuid("id").defaultRandom().primaryKey(), name: varchar("name", { length: 255 }).notNull().default("Cliente AODA"), email: varchar("email", { length: 320 }).notNull(), passwordHash: text("password_hash"), role: profileRole("role").notNull().default("client"), avatarUrl: text("avatar_url"), termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow() }, table => ({ emailUnique: uniqueIndex("profiles_email_unique").on(table.email) }));
export const categories = pgTable("categories", { id: uuid("id").defaultRandom().primaryKey(), name: varchar("name", { length: 80 }).notNull(), slug: varchar("slug", { length: 100 }).notNull(), description: text("description").notNull().default(""), image: text("image"), active: boolean("active").notNull().default(true), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow() }, table => ({ nameUnique: uniqueIndex("categories_name_unique").on(table.name), slugUnique: uniqueIndex("categories_slug_unique").on(table.slug) }));
export const inventoryProducts = pgTable("inventory_products", { id: uuid("id").defaultRandom().primaryKey(), externalId: varchar("external_id", { length: 128 }).notNull(), name: varchar("name", { length: 255 }).notNull(), category: varchar("category", { length: 80 }).notNull(), categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }), image: text("image"), galleryJson: text("gallery_json"), tag: varchar("tag", { length: 120 }).notNull().default("AODA"), description: text("description").notNull(), colorsJson: text("colors_json").notNull().default("[]"), sizesJson: text("sizes_json").notNull().default("[]"), price: integer("price").notNull(), stock: integer("stock").notNull().default(0), lowStockThreshold: integer("low_stock_threshold").notNull().default(5), active: boolean("active").notNull().default(true), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow() }, table => ({ externalIdUnique: uniqueIndex("inventory_products_external_id_unique").on(table.externalId), stockIndex: index("inventory_products_stock_index").on(table.stock), categoryIndex: index("inventory_products_category_id_index").on(table.categoryId) }));
export const sessions = pgTable("sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({ userIndex: index("sessions_user_index").on(table.userId), expiresIndex: index("sessions_expires_index").on(table.expiresAt) }));

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({
  tokenHashUnique: uniqueIndex("password_reset_tokens_token_hash_unique").on(table.tokenHash),
  userIndex: index("password_reset_tokens_user_index").on(table.userId),
  expiresIndex: index("password_reset_tokens_expires_index").on(table.expiresAt),
}));

export const favorites = pgTable("favorites", { id: uuid("id").defaultRandom().primaryKey(), userId: uuid("user_id").notNull().references(() => profiles.id, { onDelete: "cascade" }), productId: uuid("product_id").notNull().references(() => inventoryProducts.id, { onDelete: "cascade" }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow() }, table => ({ userProductUnique: uniqueIndex("favorites_user_product_unique").on(table.userId, table.productId), userIndex: index("favorites_user_index").on(table.userId) }));
export const orders = pgTable("orders", { id: uuid("id").defaultRandom().primaryKey(), orderNumber: varchar("order_number", { length: 64 }).notNull(), userId: uuid("user_id").references(() => profiles.id, { onDelete: "set null" }), status: orderStatus("status").notNull().default("pending"), paymentMethod: paymentMethod("payment_method").notNull().default("cod"), idempotencyKey: varchar("idempotency_key", { length: 128 }), customerName: varchar("customer_name", { length: 255 }).notNull(), customerEmail: varchar("customer_email", { length: 320 }).notNull(), customerPhone: varchar("customer_phone", { length: 64 }).notNull(), shippingAddress: text("shipping_address").notNull(), province: varchar("province", { length: 120 }).notNull(), municipality: varchar("municipality", { length: 120 }).notNull(), subtotal: integer("subtotal").notNull(), shippingFee: integer("shipping_fee").notNull(), total: integer("total").notNull(), termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(), updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow() }, table => ({ orderNumberUnique: uniqueIndex("orders_order_number_unique").on(table.orderNumber), userCreatedIndex: index("orders_user_created_index").on(table.userId, table.createdAt), idempotencyKeyUnique: uniqueIndex("orders_idempotency_key_unique").on(table.idempotencyKey) }));
export const orderItems = pgTable("order_items", { id: uuid("id").defaultRandom().primaryKey(), orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }), inventoryProductId: uuid("inventory_product_id").notNull().references(() => inventoryProducts.id), productName: varchar("product_name", { length: 255 }).notNull(), unitPrice: integer("unit_price").notNull(), quantity: integer("quantity").notNull(), selectedSize: varchar("selected_size", { length: 40 }).notNull(), selectedColor: varchar("selected_color", { length: 80 }).notNull(), createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow() }, table => ({ orderIndex: index("order_items_order_index").on(table.orderId), productIndex: index("order_items_product_index").on(table.inventoryProductId) }));

export const orderStatusHistory = pgTable("order_status_history", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").notNull().references(() => orders.id, { onDelete: "cascade" }),
  fromStatus: orderStatus("from_status"),
  toStatus: orderStatus("to_status").notNull(),
  changedById: uuid("changed_by_id").references(() => profiles.id, { onDelete: "set null" }),
  changedByName: varchar("changed_by_name", { length: 255 }),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({ orderIndex: index("order_status_history_order_index").on(table.orderId, table.createdAt) }));

export const adminAuditLogs = pgTable("admin_audit_logs", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: uuid("actor_id").references(() => profiles.id, { onDelete: "set null" }),
  actorName: varchar("actor_name", { length: 255 }),
  actorEmail: varchar("actor_email", { length: 320 }),
  action: varchar("action", { length: 120 }).notNull(),
  entityType: varchar("entity_type", { length: 80 }).notNull(),
  entityId: varchar("entity_id", { length: 255 }),
  metadata: text("metadata"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({ createdIndex: index("admin_audit_logs_created_index").on(table.createdAt), entityIndex: index("admin_audit_logs_entity_index").on(table.entityType, table.entityId) }));

export const customerNotifications = pgTable("customer_notifications", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderId: uuid("order_id").references(() => orders.id, { onDelete: "cascade" }),
  channel: varchar("channel", { length: 40 }).notNull().default("whatsapp"),
  recipient: varchar("recipient", { length: 320 }).notNull(),
  templateKey: varchar("template_key", { length: 120 }),
  status: varchar("status", { length: 40 }).notNull(),
  message: text("message").notNull(),
  error: text("error"),
  createdById: uuid("created_by_id").references(() => profiles.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => ({ orderIndex: index("customer_notifications_order_index").on(table.orderId, table.createdAt) }));

export const storeSettings = pgTable("store_settings", {
  id: integer("id").primaryKey().default(1),
  shippingFee: integer("shipping_fee").notNull().default(1800),
  freeShippingThreshold: integer("free_shipping_threshold").notNull().default(0),
  defaultLowStockThreshold: integer("default_low_stock_threshold").notNull().default(5),
  maxItemQuantity: integer("max_item_quantity").notNull().default(20),
  maxItemsPerOrder: integer("max_items_per_order").notNull().default(30),
  supportEmail: varchar("support_email", { length: 320 }).notNull().default(""),
  supportPhone: varchar("support_phone", { length: 64 }).notNull().default(""),
  codEnabled: boolean("cod_enabled").notNull().default(true),
  customerNotificationsEnabled: boolean("customer_notifications_enabled").notNull().default(true),
  orderStatusTemplate: text("order_status_template").notNull().default("Olá {customerName}, a tua encomenda {orderNumber} passou para {status}. Obrigado pela confiança na AODA."),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedById: uuid("updated_by_id").references(() => profiles.id, { onDelete: "set null" }),
});
export const profilesRelations = relations(profiles, ({ many }) => ({ favorites: many(favorites), orders: many(orders), sessions: many(sessions), passwordResetTokens: many(passwordResetTokens) }));
export const sessionsRelations = relations(sessions, ({ one }) => ({ user: one(profiles, { fields: [sessions.userId], references: [profiles.id] }) }));
export const categoriesRelations = relations(categories, ({ many }) => ({ products: many(inventoryProducts) }));
export const productsRelations = relations(inventoryProducts, ({ one, many }) => ({ categoryRef: one(categories, { fields: [inventoryProducts.categoryId], references: [categories.id] }), favorites: many(favorites), orderItems: many(orderItems) }));
export const favoritesRelations = relations(favorites, ({ one }) => ({ user: one(profiles, { fields: [favorites.userId], references: [profiles.id] }), product: one(inventoryProducts, { fields: [favorites.productId], references: [inventoryProducts.id] }) }));
export const ordersRelations = relations(orders, ({ one, many }) => ({ user: one(profiles, { fields: [orders.userId], references: [profiles.id] }), items: many(orderItems), history: many(orderStatusHistory) }));
export const orderItemsRelations = relations(orderItems, ({ one }) => ({ order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }), product: one(inventoryProducts, { fields: [orderItems.inventoryProductId], references: [inventoryProducts.id] }) }));
export const orderStatusHistoryRelations = relations(orderStatusHistory, ({ one }) => ({ order: one(orders, { fields: [orderStatusHistory.orderId], references: [orders.id] }) }));
export type Category = typeof categories.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type User = Profile;
export type InventoryProduct = typeof inventoryProducts.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type OrderStatus = Order["status"];
export type OrderItem = typeof orderItems.$inferSelect;
export type OrderStatusHistory = typeof orderStatusHistory.$inferSelect;
export type AdminAuditLog = typeof adminAuditLogs.$inferSelect;
export type CustomerNotification = typeof customerNotifications.$inferSelect;
export type StoreSettings = typeof storeSettings.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
