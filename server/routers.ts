import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { createCategory, createInventoryProduct, createOrderWithInventory, deleteCategory, deleteInventoryProduct, getOrderById, getOrderStats, getPublicStoreSettings, getStoreSettings, isProductImageReferenced, listAuditLogs, listCategories, listCustomerNotifications, listFavorites, listInventory, listInventoryForAdmin, listLowStock, listOrderStatusHistory, listOrdersForAdmin, listOrdersForUser, listProfilesForAdmin, logCustomerNotification, recordAuditLog, setInventoryActive, setInventoryStock, setPaymentProofPath, setProfileRole, toggleFavorite, updateCategory, updateInventoryProduct, updateOrderStatus, updateProfile, updateStoreSettings } from "./db";
import { deletePaymentProof, deleteProductImage, paymentProofSignedUrl, storagePut, storagePutProof } from "./storage";
import { notifyCustomerWhatsApp, notifyOwner, renderCustomerMessage } from "./_core/notification";
import { adminProcedure, protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { systemRouter } from "./_core/systemRouter";
import { canUploadProof, canViewProof } from "./orderRules";
import { storageBucket, supabaseAdmin } from "./supabase";

const productInput = z.object({ name: z.string().trim().min(2).max(255), category: z.string().trim().min(2).max(80), image: z.string().trim().min(1), gallery: z.array(z.string().trim().min(1)).max(12), tag: z.string().trim().min(1).max(120), description: z.string().trim().min(2).max(3000), colors: z.array(z.string().trim().min(1).max(80)).min(1).max(20), sizes: z.array(z.string().trim().min(1).max(40)).min(1).max(20), price: z.number().int().min(0).max(100000000), stock: z.number().int().min(0).max(100000), lowStockThreshold: z.number().int().min(0).max(100000).optional() });
const categoryInput = z.object({ name: z.string().trim().min(2).max(80), description: z.string().trim().max(1000).optional(), image: z.string().trim().max(2048).optional(), active: z.boolean().optional() });
const categoryUpdateInput = z.object({ id: z.string().uuid(), name: z.string().trim().min(2).max(80).optional(), description: z.string().trim().max(1000).optional(), image: z.string().trim().max(2048).optional(), active: z.boolean().optional() });
function categoryError(error: unknown): TRPCError {
  if (error instanceof Error && error.message.startsWith("Já existe uma categoria")) return new TRPCError({ code: "CONFLICT", message: error.message });
  if (error instanceof Error && error.message.startsWith("Categoria não encontrada")) return new TRPCError({ code: "NOT_FOUND", message: error.message });
  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível guardar a categoria. Tente novamente." });
}
export const orderInput = z.object({ paymentMethod: z.enum(["transfer", "cod"]), customerName: z.string().trim().min(3).max(255), customerEmail: z.string().trim().email().max(320), customerPhone: z.string().trim().min(7).max(64), shippingAddress: z.string().trim().min(6).max(1000), province: z.string().trim().min(2).max(120), municipality: z.string().trim().min(2).max(120), idempotencyKey: z.string().trim().min(1).max(128).optional(), items: z.array(z.object({ externalId: z.string().min(1).max(128), quantity: z.number().int().min(1).max(1000), selectedSize: z.string().trim().min(1).max(40), selectedColor: z.string().trim().min(1).max(80) })).min(1).max(1000) });

function detectImageMimeType(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg";
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return "image/png";
  if (buffer.length >= 12 && buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 && buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) return "image/webp";
  return null;
}

type ProofMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";

function detectProofMimeType(buffer: Buffer): ProofMime | null {
  if (buffer.length >= 5 && buffer.subarray(0, 4).toString("latin1") === "%PDF") return "application/pdf";
  return detectImageMimeType(buffer);
}

function extensionForMime(mime: ProofMime): string {
  switch (mime) {
    case "image/jpeg": return "jpg";
    case "image/png": return "png";
    case "image/webp": return "webp";
    case "application/pdf": return "pdf";
  }
}

const proofMimeSchema = z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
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
  bankName: z.string().trim().max(160).optional(),
  bankAccountHolder: z.string().trim().max(255).optional(),
  bankAccountNumber: z.string().trim().max(120).optional(),
  bankIban: z.string().trim().max(120).optional(),
  bankInstructions: z.string().trim().max(1000).optional(),
  supportEmail: z.string().trim().max(320).optional(),
  supportPhone: z.string().trim().max(64).optional(),
  transferEnabled: z.boolean().optional(),
  codEnabled: z.boolean().optional(),
  customerNotificationsEnabled: z.boolean().optional(),
  orderStatusTemplate: z.string().trim().min(10).max(2000).optional(),
});

function productImageKey(value: string) {
  try {
    const parsed = new URL(value, "https://local.invalid");
    const marker = `/object/public/${storageBucket}/`;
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
    logout: protectedProcedure.mutation(async ({ ctx }) => {
      try {
        if (supabaseAdmin && ctx.accessToken) await supabaseAdmin.auth.admin.signOut(ctx.accessToken);
      } catch (error) {
        console.warn("[Logout] Não foi possível revogar o token no servidor:", error);
      }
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

      return profile;
    })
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
          bankName: "Banco Atlântico",
          bankAccountHolder: "Stefanio Elisandro Suluka Costa",
          bankAccountNumber: "",
          bankIban: "AO06005500005258779510183",
          bankInstructions: "Usa o número da encomenda como referência.",
          supportEmail: "",
          supportPhone: "",
          transferEnabled: true,
          codEnabled: true,
        };
      }
    }),
    get: adminProcedure.query(async () => getStoreSettings()),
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
      const safeBaseName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "upload";
      const safeName = safeBaseName.length > 120 ? `${safeBaseName.slice(0, 120)}.png` : safeBaseName;
      try {
        const uploaded = await storagePut(`products/${ctx.user.id}/${Date.now()}-${safeName}`, data, input.mimeType);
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
        const order = await createOrderWithInventory(ctx.user?.id || null, input);
        if (order.inserted) {
          const notificationContent = `${order.orderNumber} · ${input.customerName} · ${new Intl.NumberFormat("pt-AO").format(order.total)} Kz · ${input.paymentMethod === "transfer" ? "transferência (comprovativo por rever)" : "pagamento na entrega"}.`;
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
    uploadProof: publicProcedure.input(z.object({
      orderId: z.string().uuid(),
      customerEmail: z.string().trim().email().max(320),
      mimeType: proofMimeSchema,
      fileName: z.string().min(1).max(255),
      base64: z.string().min(1),
    })).mutation(async ({ ctx, input }) => {
      const data = Buffer.from(input.base64, "base64");
      if (!data.length) throw new TRPCError({ code: "BAD_REQUEST", message: "O ficheiro está vazio." });
      if (data.length > 5 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "O comprovativo pode ter, no máximo, 5 MB." });
      const actualType = detectProofMimeType(data);
      if (actualType !== input.mimeType) throw new TRPCError({ code: "BAD_REQUEST", message: "O ficheiro não é um comprovativo válido (JPG, PNG, WebP ou PDF)." });

      const order = await getOrderById(input.orderId);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Encomenda não encontrada." });
      const matchesCustomerEmail = input.customerEmail.toLowerCase() === order.customerEmail.toLowerCase();
      const isGuestOrder = !order.userId;
      const isOwnerOrAdmin = ctx.user && (ctx.user.role === "admin" || (order.userId !== null && ctx.user.id === order.userId));

      if (order.userId && !isOwnerOrAdmin) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Este comprovativo não pode ser anexado a esta encomenda." });
      }
      if (isGuestOrder && !matchesCustomerEmail) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Este comprovativo não pode ser anexado a esta encomenda." });
      }
      if (!canUploadProof(order, ctx.user, input.customerEmail)) {
        throw new TRPCError({ code: "FORBIDDEN", message: "Esta encomenda já não aceita comprovativos." });
      }

      const safeBaseName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "comprovativo";
      const key = `orders/${order.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}-${safeBaseName.slice(0, 60)}.${extensionForMime(input.mimeType)}`;
      try {
        await storagePutProof(key, data, input.mimeType);
      } catch (error) {
        console.error("[Upload Proof] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível guardar o comprovativo. Tente novamente." });
      }
      try {
        await setPaymentProofPath(order.id, key);
      } catch (error) {
        console.error("[Upload Proof] Persist error:", error);
        try {
          await deletePaymentProof(key);
        } catch (cleanupError) {
          console.error("[Upload Proof] Cleanup error:", cleanupError);
        }
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível associar o comprovativo à encomenda." });
      }
      void notifyOwner({
        title: "AODA / comprovativo recebido",
        content: `${order.orderNumber} · ${order.customerName} · comprovativo para rever.`,
        templateKey: "proof",
        variables: {
          "1": order.orderNumber,
          "2": order.customerName,
        },
      }).catch((error) => {
        console.error("[Orders] Owner notification unavailable:", error);
      });
      return { ok: true, path: key };
    }),
    getProofUrl: protectedProcedure.input(z.object({ orderId: z.string().uuid() })).query(async ({ ctx, input }) => {
      const order = await getOrderById(input.orderId);
      if (!order) throw new TRPCError({ code: "NOT_FOUND", message: "Encomenda não encontrada." });
      if (!canViewProof(order, ctx.user)) throw new TRPCError({ code: "FORBIDDEN", message: "Sem permissão para ver este comprovativo." });
      if (!order.paymentProofPath) return null;
      try {
        return await paymentProofSignedUrl(order.paymentProofPath, 3600);
      } catch (error) {
        console.error("[Proof URL] Error:", error);
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Não foi possível gerar o link do comprovativo." });
      }
    }),
  })
});

export type AppRouter = typeof appRouter;
