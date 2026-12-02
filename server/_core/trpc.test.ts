import { afterEach, describe, expect, it } from "vitest";
import { isAdminMfaSatisfied } from "./trpc";

const baseContext = {
  req: {} as any,
  res: {} as any,
  accessToken: "token",
  user: null,
  aal: null,
  mfaEnrolled: false,
};

afterEach(() => {
  delete process.env.ADMIN_MFA_REQUIRED;
});

describe("isAdminMfaSatisfied", () => {
  it("bloqueia administrador sem fator MFA", () => {
    process.env.ADMIN_MFA_REQUIRED = "true";
    expect(isAdminMfaSatisfied({ ...baseContext, aal: "aal1", mfaEnrolled: false })).toBe(false);
  });

  it("bloqueia administrador MFA inscrito mas ainda em aal1", () => {
    process.env.ADMIN_MFA_REQUIRED = "true";
    expect(isAdminMfaSatisfied({ ...baseContext, aal: "aal1", mfaEnrolled: true })).toBe(false);
  });

  it("autoriza apenas administrador MFA inscrito em aal2", () => {
    process.env.ADMIN_MFA_REQUIRED = "true";
    expect(isAdminMfaSatisfied({ ...baseContext, aal: "aal2", mfaEnrolled: true })).toBe(true);
  });

  it("permite desativar MFA explicitamente apenas por configuração", () => {
    process.env.ADMIN_MFA_REQUIRED = "false";
    expect(isAdminMfaSatisfied(baseContext)).toBe(true);
  });
});
