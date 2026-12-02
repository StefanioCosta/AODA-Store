import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { NOT_ADMIN_ERR_MSG, UNAUTHED_ERR_MSG } from "@shared/const";
import type { TrpcContext } from "./context";
const t = initTRPC.context<TrpcContext>().create({ transformer: superjson });
export const router = t.router;
export const publicProcedure = t.procedure;
export const protectedProcedure = t.procedure.use(({ ctx, next }) => { if (!ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG }); return next({ ctx: { ...ctx, user: ctx.user } }); });
export function isAdminMfaSatisfied(ctx: TrpcContext) {
  const mfaRequired = process.env.ADMIN_MFA_REQUIRED !== "false";
  if (!mfaRequired) return true;
  return ctx.mfaEnrolled && ctx.aal === "aal2";
}

export const adminProcedure = protectedProcedure.use(({ ctx, next }) => {
  if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
  if (!isAdminMfaSatisfied(ctx)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Configura e confirma a autenticação em dois passos para continuar." });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});
