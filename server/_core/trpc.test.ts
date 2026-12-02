import { describe, expect, it } from "vitest";
import { adminProcedure, protectedProcedure, router } from "./trpc";

const testRouter = router({
  protected: protectedProcedure.query(({ ctx }) => ctx.user.id),
  admin: adminProcedure.query(({ ctx }) => ctx.user.id),
});

const baseProfile = {
  id: "user-1",
  name: "Cliente Teste",
  email: "cliente@aoda.com",
  role: "client" as const,
  avatarUrl: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("trpc authorization", () => {
  it("bloqueia utilizador sem sessão em protectedProcedure", async () => {
    const caller = testRouter.createCaller({ req: {} as any, res: {} as any, user: null });
    await expect(caller.protected()).rejects.toThrow();
  });

  it("bloqueia cliente em adminProcedure", async () => {
    const caller = testRouter.createCaller({ req: {} as any, res: {} as any, user: baseProfile });
    await expect(caller.admin()).rejects.toThrow();
  });

  it("autoriza administrador em adminProcedure", async () => {
    const caller = testRouter.createCaller({
      req: {} as any,
      res: {} as any,
      user: { ...baseProfile, role: "admin" },
    });
    await expect(caller.admin()).resolves.toBe("user-1");
  });
});
