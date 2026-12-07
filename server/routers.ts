import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { cleanupExpiredSessions, cleanupPasswordResetTokens, consumePasswordResetToken, createAuthProfile, createCategory, createInventoryProduct, createOrderWithInventory, createPasswordResetTokenRecord, createSession, deleteCategory, deleteInventoryProduct, getOrderById, getOrderStats, getProfile, getProfileByEmail, getPublicStoreSettings, getStoreSettings, invalidatePasswordResetTokens, isProductImageReferenced, listAuditLogs, listCategories, listCustomerNotifications, listFavorites, listInventory, listInventoryForAdmin, listLowStock, listOrderStatusHistory, listOrdersForAdmin, listOrdersForUser, listProfilesForAdmin, logCustomerNotification, recordAuditLog, revokeSession, revokeUserSessions, setInventoryActive, setInventoryStock, setProfileRole, toggleFavorite, updateCategory, updateInventoryProduct, updateOrderStatus, updateProfile, updateProfilePassword, updateStoreSettings } from "./db";
import { deleteProductImage, storagePut } from "./storage";
import { clearSessionCookie, hashPassword, readSessionToken, SESSION_TTL_MS, setSessionCookie, signSessionToken, verifyPassword, verifySessionToken } from "./_core/auth";
import { getAppBaseUrl } from "./_core/env";
import { isEmailConfigured, sendPasswordResetEmail } from "./_core/email";
import { createPasswordResetToken, hashPasswordResetToken, PASSWORD_RESET_TTL_MS } from "./_core/passwordReset";
import { createAttemptLimiter, getClientIp, normalizeAuthEmail } from "./_core/rateLimit";
import { toPublicProfile } from "./_core/context";
import { getWhatsAppIntegrationStatus, notifyCustomerWhatsApp, notifyOwner, renderCustomerMessage } from "./_core/notification";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { systemRouter } from "./_core/systemRouter";

const productInput = z.object({ name: z.string().trim().min(2).max(255), category: z.string().trim().min(2).max(80), image: z.string().trim().min(1), gallery: z.array(z.string().trim().min(1)).max(12), tag: z.string().trim().min(1).max(120), description: z.string().trim().min(2).max(3000), colors: z.array(z.string().trim().min(1).max(80)).min(1).max(20), sizes: z.array(z.string().trim().min(1).max(40)).min(1).max(20), price: z.number().int().min(0).max(100000000), stock: z.number().int().min(0).max(100000), lowStockThreshold: z.number().int().min(0).max(100000).optional() });
const categoryInput = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(1000).optional(), image: z.string().trim().max(2048).optional(), active: z.boolean().optional() });
const categoryUpdateInput = z.object({ id: z.string().uuid(), name: z.string().trim().min(2).max(80).optional(), description: z.string().trim().max(1000).optional(), image: z.string().trim().max(2048).optional(), active: z.boolean().optional() });
function categoryError(error: unknown): TRPCError {
  if (error instanceof Error && error.message.startsWith("Já existe uma categoria")) return new TRPCError({ code: "CONFLICT", message: error.message });
  if (error instanceof Error && error.message.startsWith("Categoria não encontrada")) return new TRPCError({ code: "NOT_FOUND", message: error.message });
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível guardar a categoria. Tente novamente." });
}
const acceptedTermsSchema = z.boolean().refine((value) => value === true, {
  message: "Precisas de aceitar os termos e a política de privacidade.",
});
export const orderInput = z.object({ paymentMethod: z.enum(["cod"]).default("cod"), acceptedTerms: acceptedTermsSchema, customerName: z.string().trim().min(3).max(255), customerEmail: z.string().trim().email().max(320), customerPhone: z.string().trim().min(7).max(64), shippingAddress: z.string().trim().min(6).max(1000), province: z.string().trim().min(2).max(120), municipality: z.string().trim().min(2).max(120), idempotencyKey: z.string().trim().min(1).max(128).optional(), items: z.array(z.object({ externalId: z.string().min(1).max(128), quantity: z.number().int().min(1).max(1000), selectedSize: z.string().trim().min(1).max(40), selectedColor: z.string().trim().min(1).max(80) })).min(1).max(1000) });

const AUTH_WINDOW_MS = 15 * 60_000;
// Mensagem genérica: não confirma se um e-mail já está registado (evita enumeração de contas).
const GENERIC_REGISTER_ERROR = "Não foi possível criar a conta. Se já tens conta, inicia sessão.";
const loginLimiter = createAttemptLimiter({ maxAttempts: 5, windowMs: AUTH_WINDOW_MS });
const loginIpLimiter = createAttemptLimiter({ maxAttempts: 20, windowMs: AUTH_WINDOW_MS });
const registerLimiter = createAttemptLimiter({ maxAttempts: 10, windowMs: 60 * 60_000 });
const registerEmailLimiter = createAttemptLimiter({ maxAttempts: 3, windowMs: 60 * 60_000 });
const resetRequestIpLimiter = createAttemptLimiter({ maxAttempts: 5, windowMs: 15 * 60_000 });
const resetRequestEmailLimiter = createAttemptLimiter({ maxAttempts: 3, windowMs: 60 * 60_000 });
const resetPasswordLimiter = createAttemptLimiter({ maxAttempts: 10, windowMs: 15 * 60_000 });

function normalizedEmail(email: string) {
  return normalizeAuthEmail(email);
}

function maskEmail(email: string) {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

function rateLimitError(retryAfterMs: number) {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  return new TRPCError({
    code: "TOO_MANY_REQUESTS",
    message: `Demasiadas tentativas. Tenta novamente em ${seconds} segundos.`,
  });
}

function requestId(req: { headers?: Record<string, string | string[] | undefined> }) {
  const value = req.headers?.["x-request-id"];
  return Array.isArray(value) ? value[0] : value;
}

/** Base pública usada nos links de email. Configurável por ambiente. */
function publicAppUrl() {
  return getAppBaseUrl();
}

async function issueSession(userId: string, role: string) {
  const session = await createSession(userId, new Date(Date.now() + SESSION_TTL_MS));
  const token = await signSessionToken({ userId, role, sessionId: session.id });
  void cleanupExpiredSessions().catch((error) => {
    console.warn("[Sessions] Limpeza de sessões falhou:", error instanceof Error ? error.message : error);
  });
  return token;
}

function detectImageMimeType(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.length >= 12 && buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) return "image/webp";
  return null;
}

const orderStatusSchema = z.enum(["pending", "confirmed", "shipped", "delivered", "cancelled"]);
type OrderStatusValue = z.infer<typeof orderStatusSchema>;

const ORDER_STATUS_LABEL: Record<OrderStatusValue, string> = {
  pending: "Pendente",
  confirmed: "Confirmada",
  shipped: "Expedida",
  delivered: "Entregue",
  cancelled: "Cancelada",
};

const storeSettingsInput = z.object({
  shippingFee: z.number().int().min(0).max(100000000).optional(),
  freeShippingThreshold: z.number().int().min(0).max(100000000).optional(),
  defaultLowStockThreshold: z.number().int().min(0).max(100000).optional(),
  maxItemQuantity: z.number().int().min(1).max(1000).optional(),
  maxItemsPerOrder: z.number().int().min(1).max(1000).optional(),
  supportEmail: z.string().trim().max(320).optional(),
  supportPhone: z.string().trim().max(64).optional(),
  codEnabled: z.boolean().optional(),
  customerNotificationsEnabled: z.boolean().optional(),
  orderStatusTemplate: z.string().trim().min(10).max(2000).optional(),
});

function productImageKey(value: string) {
  try {
    const parsed = new URL(value, "https://local.invalid");
    const marker = "/uploads/";
    const index = parsed.pathname.indexOf(marker);
    if (index === -1) return null;
    const key = decodeURIComponent(parsed.pathname.slice(index + marker.length));
    return key.startsWith("products/") ? key : null;
  } catch {
    return null;
  }
}

async function sendStatusNotification(order: { id: string; orderNumber: string; status: string; customerName: string; customerPhone: string }, actor: { id: string } | null) {
  const settings = await getStoreSettings();
  if (!settings.customerNotificationsEnabled) {
    return { status: "skipped" as const, error: "Notificações ao cliente estão desativadas nas definições." };
  }
  const status = ORDER_STATUS_LABEL[order.status as OrderStatusValue] ?? order.status;
  const message = renderCustomerMessage(settings.orderStatusTemplate, {
    customerName: order.customerName,
    orderNumber: order.orderNumber,
    status,
  });
  const result = await notifyCustomerWhatsApp(order.customerPhone, message, {
    orderNumber: order.orderNumber,
    status,
    customerName: order.customerName,
  });
  await logCustomerNotification({
    orderId: order.id,
    recipient: order.customerPhone,
    templateKey: "order-status",
    status: result.status,
    message,
    error: result.error,
    createdById: actor?.id ?? null,
  });
  return result;
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(({ ctx }) => ctx.user),
    register: publicProcedure.input(z.object({
      name: z.string().trim().min(2, "Escreve o teu nome completo.").max(120),
      email: z.string().trim().email("Indica um e-mail válido.").max(320),
      password: z.string().min(8, "A palavra-passe deve ter pelo menos 8 caracteres.").max(200),
      acceptedTerms: acceptedTermsSchema,
    })).mutation(async ({ ctx, input }) => {
      const email = normalizedEmail(input.email);
      const ip = getClientIp(ctx.req);
      const ipKey = `ip:${ip}`;
      const emailKey = `email:${email}`;
      if (registerLimiter.isBlocked(ipKey) || registerEmailLimiter.isBlocked(emailKey)) {
        const retryAfterMs = Math.max(registerLimiter.retryAfterMs(ipKey), registerEmailLimiter.retryAfterMs(emailKey));
        console.warn("[Auth] register blocked", { requestId: requestId(ctx.req), ip, email: maskEmail(email) });
        throw rateLimitError(retryAfterMs);
      }
      registerLimiter.recordAttempt(ipKey);
      registerEmailLimiter.recordAttempt(emailKey);

      const existing = await getProfileByEmail(email);
      if (existing) {
        throw new TRPCError({ code: "CONFLICT", message: GENERIC_REGISTER_ERROR });
      }
      const passwordHash = await hashPassword(input.password);
      let created: Awaited<ReturnType<typeof createAuthProfile>>;
      try {
        created = await createAuthProfile({
          name: input.name,
          email,
          passwordHash,
          role: "client",
          termsAcceptedAt: new Date(),
        });
      } catch (error) {
        const code = typeof error === "object" && error && "code" in error ? String((error as { code?: string }).code) : undefined;
        if (code === "23505") {
          throw new TRPCError({ code: "CONFLICT", message: GENERIC_REGISTER_ERROR });
        }
        throw error;
      }
      const token = await issueSession(created.id, created.role);
      setSessionCookie(ctx.req, ctx.res, token);
      return { user: toPublicProfile(created) };
    }),
    login: publicProcedure.input(z.object({
      email: z.string().trim().email("Indica um e-mail válido.").max(320),
      password: z.string().min(1, "Indica a tua palavra-passe.").max(200),
    })).mutation(async ({ ctx, input }) => {
      const email = normalizedEmail(input.email);
      const ip = getClientIp(ctx.req);
      const ipKey = `ip:${ip}`;
      const pairKey = `pair:${ip}|${email}`;
      if (loginLimiter.isBlocked(pairKey) || loginIpLimiter.isBlocked(ipKey)) {
        const retryAfterMs = Math.max(loginLimiter.retryAfterMs(pairKey), loginIpLimiter.retryAfterMs(ipKey));
        console.warn("[Auth] login blocked", { requestId: requestId(ctx.req), ip, email: maskEmail(email) });
        throw rateLimitError(retryAfterMs);
      }

      const profile = await getProfileByEmail(email);
      const valid = profile ? await verifyPassword(input.password, profile.passwordHash) : false;
      if (!profile || !valid) {
        loginLimiter.recordAttempt(pairKey);
        loginIpLimiter.recordAttempt(ipKey);
        console.warn("[Auth] login failed", { requestId: requestId(ctx.req), ip, email: maskEmail(email) });
        throw new TRPCError({ code: "UNAUTHORIZED", message: "E-mail ou palavra-passe incorretos." });
      }

      loginLimiter.reset(pairKey);
      loginIpLimiter.reset(ipKey);
      const token = await issueSession(profile.id, profile.role);
      setSessionCookie(ctx.req, ctx.res, token);
      return { user: toPublicProfile(profile) };
    }),
    /**
     * Pede a recuperação por email. A resposta é sempre genérica para não
     * revelar se o endereço existe.
     */
    requestPasswordReset: publicProcedure.input(z.object({
      email: z.string().trim().email("Indica um e-mail válido.").max(320),
    })).mutation(async ({ ctx, input }) => {
      const email = normalizedEmail(input.email);
      const ip = getClientIp(ctx.req);
      const ipKey = `ip:${ip}`;
      const emailKey = `email:${email}`;

      if (resetRequestIpLimiter.isBlocked(ipKey) || resetRequestEmailLimiter.isBlocked(emailKey)) {
        const retryAfterMs = Math.max(resetRequestIpLimiter.retryAfterMs(ipKey), resetRequestEmailLimiter.retryAfterMs(emailKey));
        console.warn("[Auth] password reset request blocked", { requestId: requestId(ctx.req), ip, email: maskEmail(email) });
        throw rateLimitError(retryAfterMs);
      }
      resetRequestIpLimiter.recordAttempt(ipKey);
      resetRequestEmailLimiter.recordAttempt(emailKey);

      try {
        const profile = await getProfileByEmail(email);
        if (profile) {
          const { token, tokenHash } = createPasswordResetToken();
          const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
          await createPasswordResetTokenRecord(profile.id, tokenHash, expiresAt);

          const resetUrl = `${publicAppUrl()}/reset-password?token=${encodeURIComponent(token)}`;
          try {
            const result = await sendPasswordResetEmail({
              to: profile.email,
              name: profile.name,
              resetUrl,
              expiresMinutes: Math.round(PASSWORD_RESET_TTL_MS / 60_000),
            });
            if (!result.sent) {
              if (process.env.NODE_ENV !== "production") {
                console.info(`[Auth] Link de recuperação (desenvolvimento): ${resetUrl}`);
              } else {
                console.warn("[Auth] Pedido de recuperação criado, mas o envio de email não está configurado.", {
                  requestId: requestId(ctx.req),
                  emailConfigured: isEmailConfigured(),
                });
              }
            }
          } catch (error) {
            console.error("[Auth] Falha ao enviar email de recuperação:", {
              requestId: requestId(ctx.req),
              error: error instanceof Error ? error.message : String(error),
            });
          }

          void cleanupPasswordResetTokens().catch((error) => {
            console.warn("[Auth] Limpeza de tokens de recuperação falhou:", error instanceof Error ? error.message : error);
          });
        }
      } catch (error) {
        // Não revelar falhas internas ao utilizador; apenas registar.
        console.error("[Auth] Pedido de recuperação falhou:", {
          requestId: requestId(ctx.req),
          error: error instanceof Error ? error.message : String(error),
        });
      }

      return { ok: true } as const;
    }),
    resetPassword: publicProcedure.input(z.object({
      token: z.string().trim().min(32, "Link inválido.").max(256),
      password: z.string().min(8, "A nova palavra-passe deve ter pelo menos 8 caracteres.").max(200),
    })).mutation(async ({ ctx, input }) => {
      const ip = getClientIp(ctx.req);
      if (resetPasswordLimiter.isBlocked(ip)) {
        throw rateLimitError(resetPasswordLimiter.retryAfterMs(ip));
      }
      resetPasswordLimiter.recordAttempt(ip);

      const nextHash = await hashPassword(input.password);
      let userId: string | null = null;
      try {
        userId = await consumePasswordResetToken(hashPasswordResetToken(input.token), nextHash);
      } catch (error) {
        console.error("[Auth] Reset de palavra-passe falhou:", {
          requestId: requestId(ctx.req),
          error: error instanceof Error ? error.message : String(error),
        });
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível alterar a palavra-passe. Tenta novamente." });
      }

      if (!userId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Este link de recuperação é inválido ou já expirou. Pede um novo link.",
        });
      }

      clearSessionCookie(ctx.req, ctx.res);
      console.info("[Auth] Palavra-passe redefinida e sessões revogadas.", { requestId: requestId(ctx.req), userId });
      return { ok: true } as const;
    }),
    logout: publicProcedure.mutation(async ({ ctx }) => {
      const token = readSessionToken(ctx.req);
      if (token) {
        const verified = await verifySessionToken(token);
        if (verified) {
          try {
            await revokeSession(verified.sessionId);
          } catch (error) {
            console.error("[Auth] Falha ao revogar sessão no logout:", {
              requestId: requestId(ctx.req),
              error: error instanceof Error ? error.message : String(error),
            });
          }
        }
      }
      clearSessionCookie(ctx.req, ctx.res);
      return { success: true } as const;
    }),
    changePassword: protectedProcedure.input(z.object({
      currentPassword: z.string().min(1).max(200),
      newPassword: z.string().min(8, "A nova palavra-passe deve ter pelo menos 8 caracteres.").max(200),
    })).mutation(async ({ ctx, input }) => {
      const profile = await getProfile(ctx.user.id);
      if (!profile) throw new TRPCError({ code: "NOT_FOUND", message: "Perfil não encontrado." });
      const valid = await verifyPassword(input.currentPassword, profile.passwordHash);
      if (!valid) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A palavra-passe atual está incorreta." });
      }
      const nextHash = await hashPassword(input.newPassword);
      await updateProfilePassword(profile.id, nextHash);
      await invalidatePasswordResetTokens(profile.id);
      await revokeUserSessions(profile.id);
      const token = await issueSession(profile.id, profile.role);
      setSessionCookie(ctx.req, ctx.res, token);
      return { success: true } as const;
    }),
    updateProfile: protectedProcedure.input(z.object({
      name: z.string().trim().min(2).max(120).optional(),
      avatarUrl: z.string().trim().max(2048).optional().nullable(),
    })).mutation(async ({ ctx, input }) => {
      const profile = await updateProfile({
        id: ctx.user.id,
        name: input.name,
        email: ctx.user.email,
        avatarUrl: input.avatarUrl,
        role: ctx.user.role,
      });

      if (!profile) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível guardar o perfil." });
      }

      return toPublicProfile(profile);
    }),
  }),
  settings: router({
    public: publicProcedure.query(async () => {
      try {
        return await getPublicStoreSettings();
      } catch (error) {
        console.error("[Public Settings] Error:", error);
        return {
          shippingFee: 1800,
          freeShippingThreshold: 0,
          defaultLowStockThreshold: 5,
          maxItemQuantity: 20,
          maxItemsPerOrder: 30,
          supportEmail: "",
          supportPhone: "",
          codEnabled: true,
        };
      }
    }),
    get: adminProcedure.query(async () => getStoreSettings()),
    notificationsStatus: adminProcedure.query(() => getWhatsAppIntegrationStatus()),
    update: adminProcedure.input(storeSettingsInput).mutation(async ({ ctx, input }) => {
      try {
        const settings = await updateStoreSettings(input, ctx.user);
        await recordAuditLog(ctx.user, { action: "settings.update", entityType: "settings", entityId: "store", metadata: input });
        return settings;
      } catch (error) {
        console.error("[Update Settings] Error:", error);
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Não foi possível guardar as definições." });
      }
    }),
  }),
  customers: router({
    list: adminProcedure.input(z.object({
      search: z.string().trim().max(200).optional(),
      role: z.enum(["client", "admin"]).optional(),
      page: z.number().int().min(1).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    })).query(async ({ input }) => listProfilesForAdmin(input)),
    setRole: adminProcedure.input(z.object({ profileId: z.string().uuid(), role: z.enum(["client", "admin"]) })).mutation(async ({ ctx, input }) => {
      try {
        const profile = await setProfileRole(input.profileId, input.role, ctx.user);
        await recordAuditLog(ctx.user, { action: "customer.setRole", entityType: "profile", entityId: input.profileId, metadata: { role: input.role } });
        return profile;
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Não foi possível alterar a permissão." });
      }
    }),
  }),
  audit: router({
    list: adminProcedure.input(z.object({
      page: z.number().int().min(1).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    })).query(async ({ input }) => listAuditLogs(input)),
  }),
  favorites: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await listFavorites(ctx.user.id);
      } catch (error) {
        console.error("[Favorites] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível carregar favoritos. Tente novamente mais tarde."
        });
      }
    }),
    toggle: protectedProcedure.input(z.object({ externalId: z.string().min(1).max(128) })).mutation(async ({ ctx, input }) => {
      try {
        return await toggleFavorite(ctx.user.id, input.externalId);
      } catch (error) {
        if (error instanceof Error && error.message === "Produto não encontrado.") {
          throw new TRPCError({ code: "NOT_FOUND", message: error.message });
        }
        console.error("[Toggle Favorite] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível alterar favorito. Tente novamente mais tarde."
        });
      }
    })
  }),
  categories: router({
    list: publicProcedure.query(async () => {
      try {
        return await listCategories();
      } catch (error) {
        console.error("[Categories List] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Categorias indisponíveis temporariamente." });
      }
    }),
    adminList: adminProcedure.query(async () => {
      try {
        return await listCategories({ includeInactive: true });
      } catch (error) {
        console.error("[Categories Admin List] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível carregar as categorias." });
      }
    }),
    create: adminProcedure.input(categoryInput).mutation(async ({ ctx, input }) => {
      try {
        const category = await createCategory(input);
        await recordAuditLog(ctx.user, { action: "category.create", entityType: "category", entityId: category.id, metadata: { name: category.name } });
        return category;
      } catch (error) {
        console.error("[Create Category] Error:", error);
        throw categoryError(error);
      }
    }),
    update: adminProcedure.input(categoryUpdateInput).mutation(async ({ ctx, input }) => {
      try {
        const category = await updateCategory(input.id, input);
        await recordAuditLog(ctx.user, { action: "category.update", entityType: "category", entityId: input.id, metadata: input });
        return category;
      } catch (error) {
        console.error("[Update Category] Error:", error);
        throw categoryError(error);
      }
    }),
    remove: adminProcedure.input(z.object({ id: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      try {
        const category = await deleteCategory(input.id);
        await recordAuditLog(ctx.user, { action: "category.remove", entityType: "category", entityId: input.id, metadata: { name: category.name } });
        return { ok: true as const };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Não foi possível eliminar a categoria." });
      }
    }),
  }),
  inventory: router({
    list: publicProcedure.query(async () => {
      try {
        return await listInventory();
      } catch (error) {
        console.error("[Inventory List] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Catálogo indisponível temporariamente."
        });
      }
    }),
    adminList: adminProcedure.query(async () => {
      try {
        return await listInventoryForAdmin();
      } catch (error) {
        console.error("[Admin Inventory List] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível carregar o inventário completo." });
      }
    }),
    lowStock: adminProcedure.query(async () => {
      try {
        return await listLowStock();
      } catch (error) {
        console.error("[Low Stock] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível carregar itens com stock baixo."
        });
      }
    }),
    create: adminProcedure.input(productInput).mutation(async ({ ctx, input }) => {
      try {
        const externalId = await createInventoryProduct(input);
        await recordAuditLog(ctx.user, { action: "product.create", entityType: "product", entityId: externalId, metadata: { name: input.name, category: input.category } });
        return externalId;
      } catch (error) {
        console.error("[Create Product] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível criar o produto."
        });
      }
    }),
    update: adminProcedure.input(z.object({ externalId: z.string().min(1).max(128), product: productInput })).mutation(async ({ ctx, input }) => {
      try {
        await updateInventoryProduct(input.externalId, input.product);
        await recordAuditLog(ctx.user, { action: "product.update", entityType: "product", entityId: input.externalId, metadata: { name: input.product.name } });
        return { ok: true as const };
      } catch (error) {
        console.error("[Update Product] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível atualizar o produto."
        });
      }
    }),
    setStock: adminProcedure.input(z.object({ externalId: z.string().min(1).max(128), stock: z.number().int().min(0).max(100000) })).mutation(async ({ ctx, input }) => {
      try {
        await setInventoryStock(input.externalId, input.stock);
        await recordAuditLog(ctx.user, { action: "product.setStock", entityType: "product", entityId: input.externalId, metadata: { stock: input.stock } });
        return { ok: true as const };
      } catch (error) {
        console.error("[Set Stock] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível atualizar o stock."
        });
      }
    }),
    setActive: adminProcedure.input(z.object({ externalId: z.string().min(1).max(128), active: z.boolean() })).mutation(async ({ ctx, input }) => {
      try {
        const product = await setInventoryActive(input.externalId, input.active);
        await recordAuditLog(ctx.user, { action: input.active ? "product.activate" : "product.archive", entityType: "product", entityId: input.externalId, metadata: { name: product.name } });
        return { ok: true as const, active: input.active };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Não foi possível alterar o estado do produto." });
      }
    }),
    remove: adminProcedure.input(z.object({ externalId: z.string().min(1).max(128) })).mutation(async ({ ctx, input }) => {
      try {
        const product = await deleteInventoryProduct(input.externalId);
        const urls = new Set<string>();
        if (product.image) urls.add(product.image);
        try {
          for (const url of JSON.parse(product.galleryJson || "[]")) if (typeof url === "string") urls.add(url);
        } catch {
          console.warn("[Remove Product] Galeria inválida:", product.galleryJson);
        }
        for (const url of Array.from(urls)) {
          const key = productImageKey(url);
          if (!key) continue;
          try {
            if (!(await isProductImageReferenced(url))) await deleteProductImage(key);
          } catch (cleanupError) {
            console.error("[Remove Product] Falha ao limpar imagem:", cleanupError);
          }
        }
        await recordAuditLog(ctx.user, { action: "product.remove", entityType: "product", entityId: input.externalId, metadata: { name: product.name } });
        return { ok: true as const };
      } catch (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Não foi possível eliminar o produto." });
      }
    }),
    removeImage: adminProcedure.input(z.object({ url: z.string().trim().min(1).max(2048) })).mutation(async ({ ctx, input }) => {
      const key = productImageKey(input.url);
      if (!key) throw new TRPCError({ code: "BAD_REQUEST", message: "Este ficheiro não pertence à galeria gerida pelo estúdio." });
      if (await isProductImageReferenced(input.url)) {
        throw new TRPCError({ code: "CONFLICT", message: "Esta imagem ainda está associada a uma peça do catálogo." });
      }
      try {
        await deleteProductImage(key);
        await recordAuditLog(ctx.user, { action: "product.removeImage", entityType: "product", entityId: key });
        return { ok: true as const };
      } catch (error) {
        console.error("[Remove Product Image] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível remover a imagem do storage." });
      }
    }),
    uploadImage: adminProcedure.input(z.object({ fileName: z.string().min(1).max(255), mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]), base64: z.string().min(1) })).mutation(async ({ ctx, input }) => {
      const data = Buffer.from(input.base64, "base64");
      if (!data.length || data.length > 8 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "Cada imagem pode ter, no máximo, 8 MB." });
      const actualType = detectImageMimeType(data);
      if (!actualType || actualType !== input.mimeType) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "O ficheiro não é uma imagem válida JPEG, PNG ou WebP." });
      }
      const extension = actualType === "image/jpeg" ? "jpg" : actualType === "image/png" ? "png" : "webp";
      const safeBaseName = input.fileName
        .replace(/\.[^.]*$/, "")
        .replace(/[^a-zA-Z0-9_-]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 100) || "upload";
      const safeName = `${safeBaseName}.${extension}`;
      try {
        const uploaded = await storagePut(`products/${ctx.user.id}/${Date.now()}-${safeName}`, data, actualType);
        await recordAuditLog(ctx.user, { action: "product.uploadImage", entityType: "product", entityId: uploaded.key, metadata: { fileName: input.fileName } });
        return uploaded;
      } catch (error) {
        console.error("[Upload Image] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível fazer upload da imagem."
        });
      }
    })
  }),
  orders: router({
    create: publicProcedure.input(orderInput).mutation(async ({ ctx, input }) => {
      try {
        const order = await createOrderWithInventory(ctx.user?.id || null, { ...input, acceptedTerms: true });
        if (order.inserted) {
          console.info("[Orders] Encomenda criada", {
            requestId: requestId(ctx.req),
            orderNumber: order.orderNumber,
            itemCount: input.items.reduce((sum, item) => sum + item.quantity, 0),
            total: order.total,
          });
          const notificationContent = `${order.orderNumber} · ${input.customerName} · ${new Intl.NumberFormat("pt-AO").format(order.total)} Kz · pagamento na entrega.`;
          void notifyOwner({
            title: "AODA / nova encomenda",
            content: notificationContent,
            templateKey: "new-order",
            variables: {
              "1": order.orderNumber,
              "2": input.customerName,
              "3": new Intl.NumberFormat("pt-AO").format(order.total),
            },
          }).catch((error) => {
            console.error("[Orders] Owner notification unavailable:", error);
          });
          if (order.newlyLowStock.length) {
            const lowStockContent = `${order.newlyLowStock.map(item => `${item.name}: ${item.stock} un.`).join(" · ")} após a encomenda ${order.orderNumber}.`;
            void notifyOwner({
              title: "AODA / alerta de stock baixo",
              content: lowStockContent,
              templateKey: "low-stock",
              variables: {
                "1": order.orderNumber,
                "2": order.newlyLowStock.map(item => `${item.name}: ${item.stock} un.`).join(" · "),
              },
            }).catch((error) => {
              console.error("[Inventory] Owner notification unavailable:", error);
            });
          }
        }
        return order;
      } catch (error) {
        const message = error instanceof Error ? error.message : "";
        const isBusinessError =
          message.startsWith("A encomenda") ||
          message.startsWith("Uma encomenda") ||
          message.startsWith("Cada peça") ||
          message.startsWith("O pagamento na entrega") ||
          message.startsWith("Uma ou mais peças") ||
          message.startsWith("A peça") ||
          message.includes("já não tem stock suficiente");
        if (isBusinessError) {
          throw new TRPCError({ code: "BAD_REQUEST", message });
        }
        console.error("[Create Order] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível processar a encomenda. Tente novamente."
        });
      }
    }),
    mine: protectedProcedure.query(async ({ ctx }) => {
      try {
        return await listOrdersForUser(ctx.user.id);
      } catch (error) {
        console.error("[Orders Mine] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível carregar as tuas encomendas. Tente novamente."
        });
      }
    }),
    stats: adminProcedure.query(async () => {
      try {
        return await getOrderStats();
      } catch (error) {
        console.error("[Orders Stats] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível carregar as estatísticas da loja."
        });
      }
    }),
    list: adminProcedure.input(z.object({
      page: z.number().int().min(1).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      status: orderStatusSchema.optional(),
      search: z.string().trim().max(200).optional(),
      from: z.string().trim().max(40).optional(),
      to: z.string().trim().max(40).optional(),
    })).query(async ({ input }) => {
      try {
        return await listOrdersForAdmin({ page: input.page, limit: input.limit, status: input.status, search: input.search, from: input.from, to: input.to });
      } catch (error) {
        console.error("[Orders List] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível carregar as encomendas. Tente novamente."
        });
      }
    }),
    updateStatus: adminProcedure.input(z.object({ orderId: z.string().uuid(), status: orderStatusSchema, note: z.string().trim().max(1000).optional() })).mutation(async ({ ctx, input }) => {
      try {
        const updated = await updateOrderStatus(input.orderId, input.status, ctx.user, input.note);
        await recordAuditLog(ctx.user, { action: "order.updateStatus", entityType: "order", entityId: input.orderId, metadata: { status: input.status, orderNumber: updated.orderNumber, note: input.note ?? null } });
        let notification: Awaited<ReturnType<typeof sendStatusNotification>>;
        try {
          notification = await sendStatusNotification(updated, ctx.user);
        } catch (notificationError) {
          console.error("[Update Order Status] Notification unavailable:", notificationError);
          notification = { status: "failed", error: notificationError instanceof Error ? notificationError.message : "Notificação indisponível." };
        }
        return { ...updated, notification };
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Transição inválida")) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        console.error("[Update Order Status] Error:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Não foi possível atualizar o estado da encomenda."
        });
      }
    }),
    history: adminProcedure.input(z.object({ orderId: z.string().uuid() })).query(async ({ input }) => listOrderStatusHistory(input.orderId)),
    notifications: adminProcedure.input(z.object({ orderId: z.string().uuid() })).query(async ({ input }) => listCustomerNotifications(input.orderId)),
    resendNotification: adminProcedure.input(z.object({ orderId: z.string().uuid() })).mutation(async ({ ctx, input }) => {
      const order = await getOrderById(input.orderId);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Encomenda não encontrada." });
      let notification: Awaited<ReturnType<typeof sendStatusNotification>>;
      try {
        notification = await sendStatusNotification(order, ctx.user);
      } catch (notificationError) {
        console.error("[Resend Notification] Unavailable:", notificationError);
        notification = { status: "failed", error: notificationError instanceof Error ? notificationError.message : "Notificação indisponível." };
      }
      await recordAuditLog(ctx.user, { action: "order.resendNotification", entityType: "order", entityId: input.orderId, metadata: { status: notification.status } });
      return notification;
    }),
  })
});

export type AppRouter = typeof appRouter;
