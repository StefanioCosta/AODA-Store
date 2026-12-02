import { describe, expect, it } from "vitest";
import { TRPCClientError } from "@trpc/client";
import { UNAUTHED_ERR_MSG } from "@shared/const";
import { getSafeReturnTo, loginPathFor, shouldRedirectToLogin } from "./authRedirect";

describe("auth redirect guard", () => {
  it("não redireciona em páginas públicas", () => {
    const error = new TRPCClientError(UNAUTHED_ERR_MSG);

    expect(shouldRedirectToLogin(error, "/login")).toBe(false);
    expect(shouldRedirectToLogin(error, "/")).toBe(false);
    expect(shouldRedirectToLogin(error, "/shop")).toBe(false);
    expect(shouldRedirectToLogin(error, "/Cart")).toBe(false);
  });

  it("redireciona páginas protegidas mesmo quando existe token no browser", () => {
    const error = new TRPCClientError(UNAUTHED_ERR_MSG);

    expect(shouldRedirectToLogin(error, "/account")).toBe(true);
    expect(shouldRedirectToLogin(error, "/admin")).toBe(true);
    expect(shouldRedirectToLogin(error, "/checkout?step=2")).toBe(true);
  });

  it("só redireciona para erros de autenticação", () => {
    expect(shouldRedirectToLogin(new TRPCClientError("Erro de base de dados"), "/admin")).toBe(false);
    expect(shouldRedirectToLogin(new Error(UNAUTHED_ERR_MSG), "/admin")).toBe(false);
  });

  it("preserva apenas destinos internos no login", () => {
    expect(getSafeReturnTo("/admin?tab=Encomendas")).toBe("/admin?tab=Encomendas");
    expect(getSafeReturnTo("https://malicioso.example")).toBeNull();
    expect(getSafeReturnTo("//malicioso.example")).toBeNull();
    expect(getSafeReturnTo("/login")).toBeNull();
    expect(loginPathFor("/admin", "?tab=Clientes")).toBe("/login?next=%2Fadmin%3Ftab%3DClientes");
  });
});
