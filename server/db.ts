import crypto from "node:crypto";
import postgres from "postgres";
import { and, asc, desc, eq, gt, gte, ilike, inArray, isNotNull, lt, lte, or, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { adminAuditLogs, categories, customerNotifications, favorites, inventoryProducts, orderItems, orderStatusHistory, orders, passwordResetTokens, profiles, sessions, storeSettings, type InventoryProduct, type Order, type OrderItem, type OrderStatus, type Profile, type StoreSettings } from "../drizzle/schema";
import { aggregateRequestedQuantities, assertSelectionAvailable } from "./inventoryUtils";
import { canTransition } from "./orderRules";

type Db = NonNullable<ReturnType<typeof getDb>>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type AnyQuery = Db | Tx;

let _db: ReturnType<typeof drizzle> | null = null;
let _connectionError: Error | null = null;

export function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const connection = postgres(process.env.DATABASE_URL, {
        max: 5,
        prepare: false,
        statement_timeout: 30000,
        onnotice: () => {},
      } as any);
      
      _db = drizzle(connection);
      
      // Test connection
      connection`SELECT 1`.catch((error) => {
        _connectionError = error as Error;
        const code = error && typeof error === "object" && "code" in error ? String((error as { code?: string }).code) : undefined;
        console.warn("[DB Warning] Banco de dados indisponível:", code ?? error);
      });
    } catch (error) {
      _connectionError = error as Error;
      console.error("[DB Init Error]", error);
      return null;
    }
  }
  return _db;
}

export function getConnectionError() {
  return _connectionError;
}

export async function closeDb() {
  const db = _db;
  _db = null;
  if (!db) return;
  try {
    await db.$client.end({ timeout: 5 });
  } catch (error) {
    console.warn("[DB] Falha ao fechar ligações:", error);
  }
}

export async function checkDatabaseHealth(): Promise<{ ok: boolean; error?: string }> {
  const db = getDb();
  if (!db) {
    return { ok: false, error: "A base de dados não está disponível ou DATABASE_URL não foi configurada." };
  }
  try {
    await db.execute(sql`SELECT 1`);
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: message };
  }
}

async function requireDb() { const db = getDb(); if (!db) throw new Error("A base de dados não está disponível. Configure DATABASE_URL."); return db; }

export const FALLBACK_STORE_SETTINGS: StoreSettings = {
  id: 1,
  shippingFee: 1800,
  freeShippingThreshold: 0,
  defaultLowStockThreshold: 5,
  maxItemQuantity: 20,
  maxItemsPerOrder: 30,
  supportEmail: "",
  supportPhone: "",
  codEnabled: true,
  customerNotificationsEnabled: true,
  orderStatusTemplate: "Olá {customerName}, a tua encomenda {orderNumber} passou para {status}. Obrigado pela confiança na AODA.",
  updatedAt: new Date(0),
  updatedById: null,
};

export type StoreSettingsInput = Partial<Omit<StoreSettings, "id" | "updatedAt" | "updatedById">>;

async function ensureStoreSettingsRow(db: Db) {
  await db.insert(storeSettings).values({ id: 1 }).onConflictDoNothing({ target: storeSettings.id });
}

async function loadStoreSettings(q: AnyQuery): Promise<StoreSettings> {
  const rows = await q.select().from(storeSettings).where(eq(storeSettings.id, 1)).limit(1);
  return rows[0] ?? FALLBACK_STORE_SETTINGS;
}

export async function getStoreSettings() {
  const db = await requireDb();
  await ensureStoreSettingsRow(db);
  return loadStoreSettings(db);
}

export async function getPublicStoreSettings() {
  const settings = await getStoreSettings();
  return {
    shippingFee: settings.shippingFee,
    freeShippingThreshold: settings.freeShippingThreshold,
    defaultLowStockThreshold: settings.defaultLowStockThreshold,
    maxItemQuantity: settings.maxItemQuantity,
    maxItemsPerOrder: settings.maxItemsPerOrder,
    supportEmail: settings.supportEmail,
    supportPhone: settings.supportPhone,
    codEnabled: settings.codEnabled,
  };
}

export type ActorProfile = Pick<Profile, "id" | "name" | "email" | "role">;
export async function updateStoreSettings(input: StoreSettingsInput, actor: ActorProfile | null) {
  const db = await requireDb();
  await ensureStoreSettingsRow(db);
  const current = await loadStoreSettings(db);
  if (!(input.codEnabled ?? current.codEnabled)) {
    throw new Error("O pagamento na entrega deve permanecer ativo.");
  }
  const updated = await db.update(storeSettings).set({
    ...input,
    updatedAt: new Date(),
    updatedById: actor?.id ?? null,
  }).where(eq(storeSettings.id, 1)).returning();
  return updated[0] ?? FALLBACK_STORE_SETTINGS;
}

export type AuditLogInput = {
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
};

export async function recordAuditLog(actor: ActorProfile | null, input: AuditLogInput) {
  const db = getDb();
  if (!db) return;
  try {
    await db.insert(adminAuditLogs).values({
      actorId: actor?.id ?? null,
      actorName: actor?.name ?? null,
      actorEmail: actor?.email ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
    });
  } catch (error) {
    console.error("[Audit] Não foi possível registar a ação:", error);
  }
}

export async function listAuditLogs(input: { page?: number; limit?: number } = {}) {
  const db = await requireDb();
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 50)));
  const [rows, counts] = await Promise.all([
    db.select().from(adminAuditLogs).orderBy(desc(adminAuditLogs.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: sql<number>`count(*)::int` }).from(adminAuditLogs),
  ]);
  return { logs: rows, total: counts[0]?.count ?? 0, page, limit };
}

type SeedProduct = { externalId: string; name: string; category: string; image: string; price: number; stock: number; tag?: string; description?: string; colors?: string[]; sizes?: string[] };
const seed = (product: SeedProduct) => ({ ...product, tag: product.tag || "AODA", description: product.description || `Peça AODA — ${product.name}.`, galleryJson: JSON.stringify([product.image]), colorsJson: JSON.stringify(product.colors || ["AODA"]), sizesJson: JSON.stringify(product.sizes || ["Único"]) });
const image = (name: string) => `/assets/${name}`;
function defaultCategoryImage(name: string) {
  const key = name.toLowerCase();
  if (key.includes("casaco")) return image("aoda-cape-editorial_d68e7b41.jpg");
  if (key.includes("objeto")) return image("objects-aoda-dark.jpg");
  if (key.includes("acess")) return image("Sacolas-product-4-3.jpg");
  if (key.includes("edi")) return image("casacos-product-9.jpg");
  return image("hero_nature_73790e3c.jpg");
}
export function normalizeCategoryName(value: string) {
  const trimmed = value.trim().replace(/[_\s]+/g, " ");
  if (!trimmed) return "";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1).toLowerCase();
}
export function categorySlug(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 90) || "categoria";
}
const DEFAULT_CATEGORY_SEED = [
  { name: "T-shirts", slug: "t-shirts", description: "Algodão, gesto e presença.", image: image("hero_nature_73790e3c.jpg") },
  { name: "Casacos", slug: "casacos", description: "Silhuetas que ocupam espaço.", image: image("aoda-cape-editorial_d68e7b41.jpg") },
  { name: "Acessórios", slug: "acessorios", description: "Detalhes que contam antes de falar.", image: image("Sacolas-product-4-3.jpg") },
  { name: "Objetos", slug: "objetos", description: "Peças para viver a marca fora do espelho.", image: image("objects-aoda-dark.jpg") },
  { name: "Edições", slug: "edicoes", description: "Pequenas séries. Grande presença.", image: image("casacos-product-9.jpg") },
];
const inventorySeed = [
  seed({ externalId: "aoda-tee-bantu-marfil", name: "T-shirt Bantu — Marfim", category: "T-shirts", image: image("product-12_bfe740e2.jpg"), price: 20000, stock: 18, tag: "Nova peça", colors: ["Marfim"], sizes: ["S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-tee-bantu-carvao", name: "T-shirt Bantu — Carvão", category: "T-shirts", image: image("product-10_47d61e8f.jpg"), price: 20500, stock: 16, tag: "Nova peça", colors: ["Carvão", "Verde AODA"], sizes: ["S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-polo-assinatura", name: "Polo Assinatura", category: "T-shirts", image: image("photo_6_2026-06-22_22-55-12_7872ff57.jpg"), price: 24000, stock: 12, tag: "Nova peça", colors: ["Carvão", "Branco"], sizes: ["S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-tee-sombra", name: "T-shirt Sombra", category: "T-shirts", image: image("photo_8_2026-06-22_22-55-12_9b6ac5a2.jpg"), price: 21500, stock: 14, tag: "Edição visual", colors: ["Carvão", "Marfim"], sizes: ["S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-tee-movimento-urbano", name: "T-shirt Movimento Urbano", category: "T-shirts", image: image("product-1_90833847.jpg"), price: 22500, stock: 10, tag: "Arquivo urbano", colors: ["Carvão"], sizes: ["S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-tee-movement", name: "T-shirt Movimento", category: "T-shirts", image: image("tshirt-teal-front_4011e20e.jpg"), price: 18500, stock: 24, tag: "Essencial", colors: ["Marfim", "Carvão"], sizes: ["XS", "S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-cape-night", name: "Casacos-Ghosts", category: "Casacos", image: image("aoda-cape-editorial_d68e7b41.jpg"), price: 42000, stock: 7, tag: "Nova coleção", colors: ["Carvão"] }),
  seed({ externalId: "aoda-tee-tide", name: "T-shirt Maré", category: "T-shirts", image: image("tshirt-duo_89ed3832.jpg"), price: 19800, stock: 16, tag: "Edição limitada", colors: ["Verde AODA", "Marfim"], sizes: ["S", "M", "L", "XL"] }),
  seed({ externalId: "aoda-pouch-object", name: "Sacola Dark", category: "Acessórios", image: image("sacolas-product-4-2.jpg"), price: 12800, stock: 11, tag: "Objeto diário", colors: ["Carvão", "Pedra"] }),
  seed({ externalId: "aoda-home-piece", name: "Objeto Presença", category: "Objetos", image: image("objects-aoda-dark.jpg"), price: 16500, stock: 5, tag: "AODA casa", colors: ["Preto"] }),
  seed({ externalId: "aoda-tee-archive", name: "T-shirt Arquivo 01", category: "Edições", image: image("tshirt-backs_40d2e509.jpg"), price: 24500, stock: 4, tag: "Arquivo", colors: ["Carvão", "Areia"], sizes: ["S", "M", "L"] }),
  seed({ externalId: "aoda-scarf-line", name: "Sacola AODA", category: "Acessórios", image: image("sacolas-product-4-1.jpg"), price: 14200, stock: 8, tag: "Novo", colors: ["Verde AODA", "Preto"] }),
  seed({ externalId: "aoda-art-series", name: "Série Estúdio 02", category: "Edições", image: image("casacos-product-9.jpg"), price: 28500, stock: 6, tag: "Série curta", colors: ["Carvão"], sizes: ["M", "L"] }),
];

export async function upsertProfile(input: { id: string; name?: string; email: string; role?: "client" | "admin" }): Promise<Profile | undefined> { const db = getDb(); if (!db) return undefined; const result = await db.insert(profiles).values({ id: input.id, name: input.name || "Cliente AODA", email: input.email.toLowerCase(), role: input.role || "client" }).onConflictDoUpdate({ target: profiles.id, set: { name: input.name || "Cliente AODA", email: input.email.toLowerCase(), updatedAt: new Date() } }).returning(); return result[0]; }
export async function getProfileByEmail(email: string): Promise<Profile | undefined> { const db = await requireDb(); return (await db.select().from(profiles).where(eq(profiles.email, email.trim().toLowerCase())).limit(1))[0]; }
export async function createAuthProfile(input: { name: string; email: string; passwordHash: string; role?: "client" | "admin"; termsAcceptedAt?: Date }): Promise<Profile> {
  const db = await requireDb();
  const [created] = await db.insert(profiles).values({
    name: input.name.trim() || "Cliente AODA",
    email: input.email.trim().toLowerCase(),
    passwordHash: input.passwordHash,
    role: input.role || "client",
    termsAcceptedAt: input.termsAcceptedAt ?? null,
  }).returning();
  return created;
}
export async function updateProfilePassword(id: string, passwordHash: string): Promise<void> {
  const db = await requireDb();
  await db.update(profiles).set({ passwordHash, updatedAt: new Date() }).where(eq(profiles.id, id));
}
export async function updateProfile(input: { id: string; name?: string; email?: string; avatarUrl?: string | null; role?: "client" | "admin" }): Promise<Profile | undefined> { const db = await requireDb(); const previous = await getProfile(input.id) ?? { id: input.id, name: "Cliente AODA", email: "", passwordHash: null, role: input.role || "client", avatarUrl: null, createdAt: new Date(), updatedAt: new Date() };
  const nextName = input.name?.trim() || previous.name || "Cliente AODA";
  const nextEmail = input.email?.trim() || previous.email || "";
  const nextAvatar = input.avatarUrl !== undefined ? (input.avatarUrl?.trim() || null) : previous.avatarUrl ?? null;
  const result = await db.update(profiles).set({ name: nextName, email: nextEmail, avatarUrl: nextAvatar, role: input.role || previous.role || "client", updatedAt: new Date() }).where(eq(profiles.id, input.id)).returning();
  return result[0] ?? (await upsertProfile({ id: input.id, name: nextName, email: nextEmail, role: input.role || previous.role || "client" })); }
export async function getProfile(id: string) { const db = getDb(); if (!db) return undefined; return (await db.select().from(profiles).where(eq(profiles.id, id)).limit(1))[0]; }

export async function createSession(userId: string, expiresAt: Date) {
  const db = await requireDb();
  const [created] = await db.insert(sessions).values({ userId, expiresAt }).returning();
  return created;
}

export async function getActiveSession(sessionId: string) {
  const db = await requireDb();
  const session = (await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1))[0];
  if (!session || session.revokedAt) return undefined;
  if (session.expiresAt.getTime() <= Date.now()) return undefined;
  return session;
}

export async function revokeSession(sessionId: string) {
  const db = await requireDb();
  await db.update(sessions).set({ revokedAt: new Date() }).where(eq(sessions.id, sessionId));
}

export async function revokeUserSessions(userId: string) {
  const db = await requireDb();
  await db.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, userId), sql`${sessions.revokedAt} is null`));
}

/** Invalida pedidos de recuperação pendentes após uma alteração de palavra-passe. */
export async function invalidatePasswordResetTokens(userId: string) {
  const db = await requireDb();
  await db.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, userId), sql`${passwordResetTokens.usedAt} is null`));
}

export async function cleanupExpiredSessions() {
  const db = getDb();
  if (!db) return 0;
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const deleted = await db.delete(sessions).where(or(lt(sessions.expiresAt, cutoff), and(isNotNull(sessions.revokedAt), lt(sessions.revokedAt, cutoff)))).returning({ id: sessions.id });
  return deleted.length;
}

export async function createPasswordResetTokenRecord(userId: string, tokenHash: string, expiresAt: Date) {
  const db = await requireDb();
  await db.transaction(async (tx) => {
    // Só o pedido mais recente deve continuar válido.
    await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, userId), sql`${passwordResetTokens.usedAt} is null`));
    await tx.insert(passwordResetTokens).values({ userId, tokenHash, expiresAt });
  });
}

/**
 * Consome o token e troca a palavra-passe na mesma transação. Devolve o id do
 * utilizador quando o token era válido e ainda não tinha sido usado.
 */
export async function consumePasswordResetToken(tokenHash: string, newPasswordHash: string) {
  const db = await requireDb();
  return db.transaction(async (tx) => {
    const [consumed] = await tx
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(and(
        eq(passwordResetTokens.tokenHash, tokenHash),
        sql`${passwordResetTokens.usedAt} is null`,
        gt(passwordResetTokens.expiresAt, new Date()),
      ))
      .returning({ userId: passwordResetTokens.userId });

    if (!consumed) return null;

    await tx.update(profiles).set({ passwordHash: newPasswordHash, updatedAt: new Date() }).where(eq(profiles.id, consumed.userId));
    await tx.update(sessions).set({ revokedAt: new Date() }).where(and(eq(sessions.userId, consumed.userId), sql`${sessions.revokedAt} is null`));
    await tx.delete(passwordResetTokens).where(and(eq(passwordResetTokens.userId, consumed.userId), sql`${passwordResetTokens.usedAt} is null`));

    return consumed.userId;
  });
}

export async function cleanupPasswordResetTokens() {
  const db = getDb();
  if (!db) return 0;
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const deleted = await db.delete(passwordResetTokens).where(or(
    lt(passwordResetTokens.expiresAt, cutoff),
    and(isNotNull(passwordResetTokens.usedAt), lt(passwordResetTokens.usedAt, cutoff)),
  )).returning({ id: passwordResetTokens.id });
  return deleted.length;
}
function parseStringArray(value: string | null, fallback: string[]) { try { const parsed: unknown = value ? JSON.parse(value) : fallback; return Array.isArray(parsed) && parsed.every(item => typeof item === "string") ? parsed : fallback; } catch { return fallback; } }
function serializeProduct(product: InventoryProduct) { return { id: product.id, externalId: product.externalId, name: product.name, category: product.category, categoryId: product.categoryId, image: product.image || "/aoda-favicon.png", gallery: parseStringArray(product.galleryJson, product.image ? [product.image] : []), tag: product.tag, description: product.description, colors: parseStringArray(product.colorsJson, ["AODA"]), sizes: parseStringArray(product.sizesJson, ["Único"]), price: product.price, stock: product.stock, lowStockThreshold: product.lowStockThreshold, active: product.active }; }
export type CatalogProductInput = { name: string; category: string; image: string; gallery: string[]; tag: string; description: string; colors: string[]; sizes: string[]; price: number; stock: number; lowStockThreshold?: number };
function fallbackCatalogProducts() {
  return inventorySeed.map((product, index) => ({
    id: String(index),
    externalId: product.externalId,
    name: product.name,
    category: product.category,
    image: product.image || "/aoda-favicon.png",
    gallery: [product.image],
    tag: product.tag || "AODA",
    description: product.description || `Peça AODA — ${product.name}.`,
    colors: product.colors || ["AODA"],
    sizes: product.sizes || ["Único"],
    price: product.price,
    stock: product.stock,
    lowStockThreshold: 5,
  }));
}

async function uniqueCategorySlug(db: Db, base: string) {
  let slug = base;
  let suffix = 2;
  while ((await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, slug)).limit(1)).length) {
    slug = `${base.slice(0, 94)}-${suffix++}`;
  }
  return slug;
}
async function syncInventoryCategoryLinks(db: Db) {
  await db.execute(sql`update "inventory_products" as product set "category_id" = category."id" from "categories" as category where product."category_id" is null and lower(product."category") = lower(category."name")`);
}
async function resolveCategoryId(db: AnyQuery, categoryName: string) {
  const normalized = categoryName.trim().toLowerCase();
  if (!normalized) return null;
  const row = (await db.select({ id: categories.id }).from(categories).where(sql`lower(${categories.name}) = ${normalized}`).limit(1))[0];
  return row?.id ?? null;
}
export async function ensureCategorySeed() {
  const db = getDb();
  if (!db) return;
  for (const category of DEFAULT_CATEGORY_SEED) {
    await db.insert(categories).values(category).onConflictDoNothing({ target: categories.name });
  }
}
export type CategoryInput = { name: string; description?: string; image?: string; active?: boolean };
export async function listCategories(options: { includeInactive?: boolean } = {}) {
  const db = await requireDb();
  const rows = await db.select().from(categories).where(options.includeInactive ? undefined : eq(categories.active, true)).orderBy(asc(categories.createdAt), asc(categories.name));
  return rows.map(category => ({ id: category.id, name: category.name, slug: category.slug, description: category.description, image: category.image || defaultCategoryImage(category.name), active: category.active, createdAt: category.createdAt, updatedAt: category.updatedAt }));
}
export async function createCategory(input: CategoryInput) {
  const db = await requireDb();
  const name = normalizeCategoryName(input.name);
  if (name.length < 2) throw new Error("O nome da categoria tem de ter pelo menos 2 caracteres.");
  const duplicate = (await db.select({ id: categories.id }).from(categories).where(sql`lower(${categories.name}) = ${name.toLowerCase()}`).limit(1))[0];
  if (duplicate) throw new Error("Já existe uma categoria com este nome.");
  const slug = await uniqueCategorySlug(db, categorySlug(name));
  try {
    const result = await db.insert(categories).values({
      name,
      slug,
      description: input.description?.trim() || `${name} da coleção AODA.`,
      image: input.image?.trim() || defaultCategoryImage(name),
      active: input.active ?? true,
    }).returning();
    return result[0];
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : undefined;
    if (code === "23505") throw new Error("Já existe uma categoria com este nome.");
    throw error;
  }
}
export async function updateCategory(id: string, input: Partial<CategoryInput>) {
  const db = await requireDb();
  const current = (await db.select().from(categories).where(eq(categories.id, id)).limit(1))[0];
  if (!current) throw new Error("Categoria não encontrada.");
  const name = input.name !== undefined ? normalizeCategoryName(input.name) : current.name;
  if (name.length < 2) throw new Error("O nome da categoria tem de ter pelo menos 2 caracteres.");
  if (name.toLowerCase() !== current.name.toLowerCase()) {
    const duplicate = (await db.select({ id: categories.id }).from(categories).where(and(sql`lower(${categories.name}) = ${name.toLowerCase()}`, sql`${categories.id} <> ${id}`)).limit(1))[0];
    if (duplicate) throw new Error("Já existe uma categoria com este nome.");
  }
  const slug = name.toLowerCase() === current.name.toLowerCase() ? current.slug : await uniqueCategorySlug(db, categorySlug(name));
  const updated = await db.update(categories).set({
    name,
    slug,
    description: input.description !== undefined ? input.description.trim() : current.description,
    image: input.image !== undefined ? (input.image.trim() || defaultCategoryImage(name)) : current.image,
    active: input.active ?? current.active,
    updatedAt: new Date(),
  }).where(eq(categories.id, id)).returning();
  if (name !== current.name) {
    await db.update(inventoryProducts).set({ category: name, updatedAt: new Date() }).where(eq(inventoryProducts.categoryId, id));
  }
  return updated[0];
}

export async function deleteCategory(id: string) {
  const db = await requireDb();
  const current = (await db.select().from(categories).where(eq(categories.id, id)).limit(1))[0];
  if (!current) throw new Error("Categoria não encontrada.");
  const products = (await db.select({ id: inventoryProducts.id }).from(inventoryProducts).where(eq(inventoryProducts.categoryId, id)).limit(1))[0];
  if (products) throw new Error("Esta categoria ainda tem peças associadas. Move-as ou arquiva a categoria em vez de eliminar.");
  await db.delete(categories).where(eq(categories.id, id));
  return current;
}
export async function ensureInventorySeed() { const db = getDb(); if (!db) return; try { await ensureCategorySeed(); } catch (error) { console.warn("[Categories] Seed indisponível:", error); } for (const product of inventorySeed) await db.insert(inventoryProducts).values(product).onConflictDoNothing({ target: inventoryProducts.externalId }); try { await syncInventoryCategoryLinks(db); } catch (error) { console.warn("[Categories] Ligação de produtos indisponível:", error); } }
export async function listInventory() {
  try {
    const db = await requireDb();
    return (await db.select().from(inventoryProducts).where(eq(inventoryProducts.active, true))).map(serializeProduct);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    // Em produção o catálogo falha de forma explícita: nunca servir dados falsos.
    if (process.env.NODE_ENV !== "production" && /EAI_AGAIN|ENOTFOUND|getaddrinfo|ECONNREFUSED|fetch failed/i.test(message)) {
      console.warn("[Inventory] Banco temporariamente indisponível. Usando fallback em memória (apenas desenvolvimento).", message);
      return fallbackCatalogProducts();
    }
    throw error;
  }
}
export async function listInventoryForAdmin() { const db = await requireDb(); return (await db.select().from(inventoryProducts).orderBy(asc(inventoryProducts.category), asc(inventoryProducts.name))).map(serializeProduct); }
export async function listLowStock() { const db = await requireDb(); return (await db.select().from(inventoryProducts).where(and(eq(inventoryProducts.active, true), lte(inventoryProducts.stock, inventoryProducts.lowStockThreshold)))).map(serializeProduct); }
export async function createInventoryProduct(input: CatalogProductInput) { const db = await requireDb(); const settings = await getStoreSettings(); const externalId = `aoda-${input.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 90)}-${crypto.randomUUID().slice(0, 6)}`; const categoryId = await resolveCategoryId(db, input.category).catch(() => null); await db.insert(inventoryProducts).values({ externalId, name: input.name, category: input.category, categoryId, image: input.image, galleryJson: JSON.stringify(input.gallery), tag: input.tag, description: input.description, colorsJson: JSON.stringify(input.colors), sizesJson: JSON.stringify(input.sizes), price: input.price, stock: input.stock, lowStockThreshold: input.lowStockThreshold ?? settings.defaultLowStockThreshold }); return externalId; }
export async function updateInventoryProduct(externalId: string, input: CatalogProductInput) { const db = await requireDb(); const settings = await getStoreSettings(); const categoryId = await resolveCategoryId(db, input.category).catch(() => null); const result = await db.update(inventoryProducts).set({ name: input.name, category: input.category, categoryId, image: input.image, galleryJson: JSON.stringify(input.gallery), tag: input.tag, description: input.description, colorsJson: JSON.stringify(input.colors), sizesJson: JSON.stringify(input.sizes), price: input.price, stock: input.stock, lowStockThreshold: input.lowStockThreshold ?? settings.defaultLowStockThreshold, updatedAt: new Date() }).where(eq(inventoryProducts.externalId, externalId)).returning({ id: inventoryProducts.id }); if (!result.length) throw new Error("A peça não existe no inventário do estúdio."); }
export async function setInventoryStock(externalId: string, stock: number) { const db = await requireDb(); const result = await db.update(inventoryProducts).set({ stock, updatedAt: new Date() }).where(eq(inventoryProducts.externalId, externalId)).returning({ id: inventoryProducts.id }); if (!result.length) throw new Error("A peça não existe no inventário do estúdio."); }

export async function setInventoryActive(externalId: string, active: boolean) {
  const db = await requireDb();
  const result = await db.update(inventoryProducts).set({ active, updatedAt: new Date() }).where(eq(inventoryProducts.externalId, externalId)).returning({ id: inventoryProducts.id, name: inventoryProducts.name });
  if (!result.length) throw new Error("A peça não existe no inventário do estúdio.");
  return result[0];
}

export async function deleteInventoryProduct(externalId: string) {
  const db = await requireDb();
  const product = (await db.select({ id: inventoryProducts.id, name: inventoryProducts.name, image: inventoryProducts.image, galleryJson: inventoryProducts.galleryJson }).from(inventoryProducts).where(eq(inventoryProducts.externalId, externalId)).limit(1))[0];
  if (!product) throw new Error("A peça não existe no inventário do estúdio.");
  const usedInOrders = (await db.select({ id: orderItems.id }).from(orderItems).where(eq(orderItems.inventoryProductId, product.id)).limit(1))[0];
  if (usedInOrders) throw new Error("Esta peça já faz parte de encomendas. Arquiva-a em vez de eliminar para preservar o histórico.");
  await db.delete(inventoryProducts).where(eq(inventoryProducts.id, product.id));
  return product;
}

export async function isProductImageReferenced(url: string) {
  const db = await requireDb();
  const rows = await db.select({ id: inventoryProducts.id }).from(inventoryProducts).where(or(eq(inventoryProducts.image, url), sql`${inventoryProducts.galleryJson} like ${`%${url}%`}`)).limit(1);
  return rows.length > 0;
}
export async function listFavorites(userId: string) { const db = await requireDb(); const rows = await db.select({ externalId: inventoryProducts.externalId }).from(favorites).innerJoin(inventoryProducts, eq(favorites.productId, inventoryProducts.id)).where(eq(favorites.userId, userId)); return rows.map(row => row.externalId); }
export async function toggleFavorite(userId: string, externalId: string) { const db = await requireDb(); const product = (await db.select({ id: inventoryProducts.id }).from(inventoryProducts).where(eq(inventoryProducts.externalId, externalId)).limit(1))[0]; if (!product) throw new Error("Produto não encontrado."); const existing = (await db.select({ id: favorites.id }).from(favorites).where(and(eq(favorites.userId, userId), eq(favorites.productId, product.id))).limit(1))[0]; if (existing) await db.delete(favorites).where(eq(favorites.id, existing.id)); else await db.insert(favorites).values({ userId, productId: product.id }); return listFavorites(userId); }
export type OrderRequest = { paymentMethod: "cod"; customerName: string; customerEmail: string; customerPhone: string; shippingAddress: string; province: string; municipality: string; idempotencyKey?: string; acceptedTerms: true; items: { externalId: string; quantity: number; selectedSize: string; selectedColor: string }[] };

function likeSearchTerm(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}

export async function createOrderWithInventory(userId: string | null, input: OrderRequest) { const db = await requireDb(); const requested = aggregateRequestedQuantities(input.items); if (!requested.length) throw new Error("A encomenda não contém produtos.");
  await ensureStoreSettingsRow(db);
  const settings = await loadStoreSettings(db);
  if (requested.length > settings.maxItemsPerOrder) throw new Error(`Uma encomenda pode ter no máximo ${settings.maxItemsPerOrder} peças distintas.`);
  const overLimit = requested.find(line => line.quantity > settings.maxItemQuantity);
  if (overLimit) throw new Error(`Cada peça pode ter no máximo ${settings.maxItemQuantity} unidades por encomenda.`);
  if (input.paymentMethod !== "cod" || !settings.codEnabled) throw new Error("O pagamento na entrega está indisponível neste momento.");
  const idempotencyKey = input.idempotencyKey?.trim();
  const rawCacheKey = idempotencyKey ? `${(userId || input.customerEmail).toLowerCase()}:${idempotencyKey.toLowerCase()}` : null;
  const cacheKey = rawCacheKey ? crypto.createHash("sha256").update(rawCacheKey).digest("hex") : null;

  try {
    return await db.transaction(async tx => {
      if (idempotencyKey) {
        const existing = (await tx.select().from(orders).where(eq(orders.idempotencyKey, cacheKey!)).limit(1))[0];
        if (existing) {
          return { orderId: existing.id, orderNumber: existing.orderNumber, subtotal: existing.subtotal, shippingFee: existing.shippingFee, total: existing.total, newlyLowStock: [], inserted: false };
        }
      }

      const externalIds = requested.map(item => item.externalId);
      const products = await tx.select().from(inventoryProducts).where(and(inArray(inventoryProducts.externalId, externalIds), eq(inventoryProducts.active, true)));
      if (products.length !== externalIds.length) throw new Error("Uma ou mais peças já não estão disponíveis.");
      const byId = new Map(products.map(product => [product.externalId, product]));
      for (const line of input.items) {
        const product = byId.get(line.externalId)!;
        assertSelectionAvailable(line, {
          name: product.name,
          colors: parseStringArray(product.colorsJson, ["AODA"]),
          sizes: parseStringArray(product.sizesJson, ["Único"]),
        });
      }
      const newlyLowStock: { name: string; stock: number }[] = [];
      for (const line of requested) {
        const product = byId.get(line.externalId)!;
        const nextStock = product.stock - line.quantity;
        if (product.stock > product.lowStockThreshold && nextStock <= product.lowStockThreshold) newlyLowStock.push({ name: product.name, stock: nextStock });
        const result = await tx.update(inventoryProducts).set({ stock: sql`${inventoryProducts.stock} - ${line.quantity}`, updatedAt: new Date() }).where(and(eq(inventoryProducts.id, product.id), gte(inventoryProducts.stock, line.quantity))).returning({ id: inventoryProducts.id });
        if (!result.length) throw new Error(`${product.name} já não tem stock suficiente.`);
      }
      const subtotal = requested.reduce((sum, line) => sum + (byId.get(line.externalId)?.price || 0) * line.quantity, 0);
      const shippingFee = settings.freeShippingThreshold > 0 && subtotal >= settings.freeShippingThreshold ? 0 : settings.shippingFee;
      const randomSuffix = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
      const orderNumber = `AODA-${Date.now().toString(36).toUpperCase()}-${randomSuffix}`;
      const inserted = await tx.insert(orders).values({ orderNumber, userId, idempotencyKey: cacheKey, paymentMethod: input.paymentMethod, customerName: input.customerName, customerEmail: input.customerEmail, customerPhone: input.customerPhone, shippingAddress: input.shippingAddress, province: input.province, municipality: input.municipality, subtotal, shippingFee, total: subtotal + shippingFee, termsAcceptedAt: new Date() }).returning({ id: orders.id });
      const orderId = inserted[0].id;
      await tx.insert(orderItems).values(input.items.map(line => { const product = byId.get(line.externalId)!; return { orderId, inventoryProductId: product.id, productName: product.name, unitPrice: product.price, quantity: line.quantity, selectedSize: line.selectedSize, selectedColor: line.selectedColor }; }));
      const result = { orderId, orderNumber, subtotal, shippingFee, total: subtotal + shippingFee, newlyLowStock, inserted: true };
      return result;
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : undefined;
    if (idempotencyKey && code === "23505") {
      const existing = cacheKey ? (await db.select().from(orders).where(eq(orders.idempotencyKey, cacheKey)).limit(1))[0] : undefined;
      if (existing) {
        return { orderId: existing.id, orderNumber: existing.orderNumber, subtotal: existing.subtotal, shippingFee: existing.shippingFee, total: existing.total, newlyLowStock: [], inserted: false };
      }
    }
    throw new Error(message);
  }
}

function serializeOrder(order: Order, items: OrderItem[]) {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    customerName: order.customerName,
    customerEmail: order.customerEmail,
    customerPhone: order.customerPhone,
    shippingAddress: order.shippingAddress,
    province: order.province,
    municipality: order.municipality,
    subtotal: order.subtotal,
    shippingFee: order.shippingFee,
    total: order.total,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: items.map(item => ({ id: item.id, inventoryProductId: item.inventoryProductId, productName: item.productName, unitPrice: item.unitPrice, quantity: item.quantity, selectedSize: item.selectedSize, selectedColor: item.selectedColor })),
  };
}

async function loadOrderItems(q: AnyQuery, orderIds: string[]) {
  const map = new Map<string, OrderItem[]>();
  if (!orderIds.length) return map;
  const rows = await q.select().from(orderItems).where(inArray(orderItems.orderId, orderIds));
  for (const row of rows) {
    const list = map.get(row.orderId) ?? [];
    list.push(row);
    map.set(row.orderId, list);
  }
  return map;
}

export type OrderListInput = { page?: number; limit?: number; status?: OrderStatus; search?: string; from?: string; to?: string };

export async function listOrdersForUser(userId: string) {
  const db = await requireDb();
  const rows = await db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt));
  const items = await loadOrderItems(db, rows.map(order => order.id));
  return rows.map(order => serializeOrder(order, items.get(order.id) ?? []));
}

function startOfDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00+01:00`) : new Date(value);
}

function endOfDay(value: string) {
  // Angola usa UTC+1 durante todo o ano; os filtros de data são dias locais da loja.
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T23:59:59.999+01:00`) : new Date(value);
}

export async function listOrdersForAdmin(input: OrderListInput = {}) {
  const db = await requireDb();
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 30)));
  const conditions: SQL[] = [];
  if (input.status) conditions.push(eq(orders.status, input.status));
  const search = input.search?.trim();
  if (search) {
    const term = likeSearchTerm(search);
    const searchCondition = or(
      ilike(orders.orderNumber, term),
      ilike(orders.customerName, term),
      ilike(orders.customerEmail, term),
      ilike(orders.customerPhone, term),
    );
    if (searchCondition) conditions.push(searchCondition);
  }
  if (input.from) {
    const from = startOfDay(input.from);
    if (!Number.isNaN(from.getTime())) conditions.push(gte(orders.createdAt, from));
  }
  if (input.to) {
    const to = endOfDay(input.to);
    if (!Number.isNaN(to.getTime())) conditions.push(lte(orders.createdAt, to));
  }
  const where = conditions.length ? and(...conditions) : undefined;
  const [rows, counts] = await Promise.all([
    db.select().from(orders).where(where).orderBy(desc(orders.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: sql<number>`count(*)::int` }).from(orders).where(where),
  ]);
  const items = await loadOrderItems(db, rows.map(order => order.id));
  return { orders: rows.map(order => serializeOrder(order, items.get(order.id) ?? [])), total: counts[0]?.count ?? 0, page, limit };
}

export async function getOrderById(orderId: string): Promise<Order | undefined> {
  const db = await requireDb();
  return (await db.select().from(orders).where(eq(orders.id, orderId)).limit(1))[0];
}

export async function getOrderStats() {
  const db = await requireDb();
  const [row] = await db.select({
    totalOrders: sql<number>`count(*)::int`,
    pendingOrders: sql<number>`count(*) filter (where status = 'pending')::int`,
    cancelledOrders: sql<number>`count(*) filter (where status = 'cancelled')::int`,
    completedOrders: sql<number>`count(*) filter (where status = 'delivered')::int`,
    totalRevenue: sql<number>`coalesce(sum(case when status <> 'cancelled' then total else 0 end), 0)::int`,
    monthlyRevenue: sql<number>`coalesce(sum(case when status <> 'cancelled' and created_at >= date_trunc('month', current_date) then total else 0 end), 0)::int`,
    paidOrders: sql<number>`count(*) filter (where status <> 'cancelled')::int`,
  }).from(orders);

  const [revenueByMonth, topProducts] = await Promise.all([
    db.select({
      month: sql<string>`to_char(date_trunc('month', ${orders.createdAt}), 'YYYY-MM')`,
      revenue: sql<number>`coalesce(sum(${orders.total}), 0)::int`,
      orders: sql<number>`count(*)::int`,
    }).from(orders)
      .where(and(sql`${orders.status} <> 'cancelled'`, gte(orders.createdAt, sql`date_trunc('month', current_date) - interval '5 months'`)))
      .groupBy(sql`date_trunc('month', ${orders.createdAt})`)
      .orderBy(sql`date_trunc('month', ${orders.createdAt})`),
    db.select({
      name: orderItems.productName,
      quantity: sql<number>`sum(${orderItems.quantity})::int`,
      revenue: sql<number>`sum(${orderItems.quantity} * ${orderItems.unitPrice})::int`,
    }).from(orderItems)
      .innerJoin(orders, eq(orderItems.orderId, orders.id))
      .where(sql`${orders.status} <> 'cancelled'`)
      .groupBy(orderItems.productName)
      .orderBy(desc(sql`sum(${orderItems.quantity} * ${orderItems.unitPrice})`))
      .limit(5),
  ]);

  const paidOrders = Number(row?.paidOrders ?? 0);
  const totalRevenue = Number(row?.totalRevenue ?? 0);
  return {
    totalOrders: Number(row?.totalOrders ?? 0),
    pendingOrders: Number(row?.pendingOrders ?? 0),
    cancelledOrders: Number(row?.cancelledOrders ?? 0),
    completedOrders: Number(row?.completedOrders ?? 0),
    totalRevenue,
    monthlyRevenue: Number(row?.monthlyRevenue ?? 0),
    averageOrderValue: paidOrders > 0 ? Math.round(totalRevenue / paidOrders) : 0,
    paidOrders,
    revenueByMonth: revenueByMonth.map((item) => ({ month: item.month, revenue: Number(item.revenue), orders: Number(item.orders) })),
    topProducts: topProducts.map((item) => ({ name: item.name, quantity: Number(item.quantity), revenue: Number(item.revenue) })),
  };
}

export async function updateOrderStatus(orderId: string, nextStatus: OrderStatus, actor: ActorProfile | null = null, note?: string | null) {
  const db = await requireDb();
  return db.transaction(async tx => {
    const current = (await tx.select().from(orders).where(eq(orders.id, orderId)).limit(1).for("update"))[0];
    if (!current) throw new Error("Encomenda não encontrada.");
    if (!canTransition(current.status, nextStatus)) throw new Error(`Transição inválida: ${current.status} → ${nextStatus}.`);
    const items = (await loadOrderItems(tx, [orderId])).get(orderId) ?? [];
    if (nextStatus === "cancelled") {
      for (const item of items) {
        await tx.update(inventoryProducts).set({ stock: sql`${inventoryProducts.stock} + ${item.quantity}`, updatedAt: new Date() }).where(eq(inventoryProducts.id, item.inventoryProductId));
      }
    }
    const updated = (await tx.update(orders).set({ status: nextStatus, updatedAt: new Date() }).where(eq(orders.id, orderId)).returning())[0];
    await tx.insert(orderStatusHistory).values({
      orderId,
      fromStatus: current.status,
      toStatus: nextStatus,
      changedById: actor?.id ?? null,
      changedByName: actor?.name ?? null,
      note: note?.trim() || null,
    });
    return serializeOrder(updated, items);
  });
}

export async function listOrderStatusHistory(orderId: string) {
  const db = await requireDb();
  return db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, orderId)).orderBy(asc(orderStatusHistory.createdAt));
}

export type CustomerNotificationInput = {
  orderId?: string | null;
  channel?: string;
  recipient: string;
  templateKey?: string | null;
  status: string;
  message: string;
  error?: string | null;
  createdById?: string | null;
};

export async function logCustomerNotification(input: CustomerNotificationInput) {
  const db = getDb();
  if (!db) return null;
  try {
    const inserted = await db.insert(customerNotifications).values({
      orderId: input.orderId ?? null,
      channel: input.channel ?? "whatsapp",
      recipient: input.recipient,
      templateKey: input.templateKey ?? null,
      status: input.status,
      message: input.message,
      error: input.error ?? null,
      createdById: input.createdById ?? null,
    }).returning();
    return inserted[0] ?? null;
  } catch (error) {
    console.error("[Customer notification] Não foi possível registar o envio:", error);
    return null;
  }
}

export async function listCustomerNotifications(orderId: string) {
  const db = await requireDb();
  return db.select().from(customerNotifications).where(eq(customerNotifications.orderId, orderId)).orderBy(desc(customerNotifications.createdAt));
}

export async function listProfilesForAdmin(input: { search?: string; role?: "client" | "admin"; page?: number; limit?: number } = {}) {
  const db = await requireDb();
  const page = Math.max(1, Math.trunc(input.page ?? 1));
  const limit = Math.min(100, Math.max(1, Math.trunc(input.limit ?? 30)));
  const conditions: SQL[] = [];
  const search = input.search?.trim();
  if (search) {
    const term = likeSearchTerm(search);
    const searchCondition = or(ilike(profiles.name, term), ilike(profiles.email, term));
    if (searchCondition) conditions.push(searchCondition);
  }
  if (input.role) conditions.push(eq(profiles.role, input.role));
  const where = conditions.length ? and(...conditions) : undefined;
  const [rows, counts] = await Promise.all([
    db.select({
      id: profiles.id,
      name: profiles.name,
      email: profiles.email,
      role: profiles.role,
      avatarUrl: profiles.avatarUrl,
      createdAt: profiles.createdAt,
      orderCount: sql<number>`(select count(*) from "orders" where "orders"."user_id" = ${profiles.id})::int`,
      totalSpent: sql<number>`(select coalesce(sum("orders"."total"), 0) from "orders" where "orders"."user_id" = ${profiles.id} and "orders"."status" <> 'cancelled')::int`,
      lastOrderAt: sql<string | null>`(select max("orders"."created_at")::text from "orders" where "orders"."user_id" = ${profiles.id})`,
    }).from(profiles).where(where).orderBy(desc(profiles.createdAt)).limit(limit).offset((page - 1) * limit),
    db.select({ count: sql<number>`count(*)::int` }).from(profiles).where(where),
  ]);
  return {
    profiles: rows.map((profile) => ({
      ...profile,
      orderCount: Number(profile.orderCount),
      totalSpent: Number(profile.totalSpent),
      lastOrderAt: profile.lastOrderAt ? new Date(profile.lastOrderAt) : null,
    })),
    total: counts[0]?.count ?? 0,
    page,
    limit,
  };
}

export async function setProfileRole(profileId: string, role: "client" | "admin", actor: ActorProfile | null) {
  const db = await requireDb();
  const target = (await db.select().from(profiles).where(eq(profiles.id, profileId)).limit(1))[0];
  if (!target) throw new Error("Utilizador não encontrado.");
  if (actor?.id === profileId && role !== "admin") throw new Error("Não podes remover o teu próprio acesso de administrador.");
  if (role === "client" && target.role === "admin") {
    const admins = await db.select({ count: sql<number>`count(*)::int` }).from(profiles).where(eq(profiles.role, "admin"));
    if (Number(admins[0]?.count ?? 0) <= 1) throw new Error("Tem de existir pelo menos um administrador ativo.");
  }
  const updated = await db.update(profiles).set({ role, updatedAt: new Date() }).where(eq(profiles.id, profileId)).returning();
  return updated[0];
}
