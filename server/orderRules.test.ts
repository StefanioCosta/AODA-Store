import { describe, expect, it } from "vitest";
import { canAccessOrder, canTransition } from "./orderRules";
import { orderInput } from "./routers";

const validOrder = () => ({
  paymentMethod: "cod" as const,
  acceptedTerms: true as const,
  customerName: "Cliente Teste",
  customerEmail: "cliente@exemplo.com",
  customerPhone: "+244900000000",
  shippingAddress: "Rua do Teste, 12, Talatona",
  province: "Luanda",
  municipality: "Talatona",
  items: [{ externalId: "aoda-tee-bantu-marfim", quantity: 2, selectedSize: "M", selectedColor: "Marfim" }],
});

describe("regras de transição de estado", () => {
  it("permite transições válidas do fluxo de venda", () => {
    expect(canTransition("pending", "confirmed")).toBe(true);
    expect(canTransition("confirmed", "shipped")).toBe(true);
    expect(canTransition("shipped", "delivered")).toBe(true);
  });

  it("permite cancelar apenas antes de expedir", () => {
    expect(canTransition("pending", "cancelled")).toBe(true);
    expect(canTransition("confirmed", "cancelled")).toBe(true);
    expect(canTransition("shipped", "cancelled")).toBe(false);
    expect(canTransition("delivered", "cancelled")).toBe(false);
  });

  it("nunca permite voltar atrás nem saltar fases", () => {
    expect(canTransition("pending", "shipped")).toBe(false);
    expect(canTransition("cancelled", "shipped")).toBe(false);
    expect(canTransition("confirmed", "pending")).toBe(false);
    expect(canTransition("delivered", "confirmed")).toBe(false);
  });

  it("cancelar duas vezes só repõe uma vez e a segunda transição falha", () => {
    expect(canTransition("pending", "cancelled")).toBe(true);
    expect(canTransition("cancelled", "cancelled")).toBe(false);
    expect(canTransition("confirmed", "cancelled")).toBe(true);
    expect(canTransition("cancelled", "confirmed")).toBe(false);
  });

  it("trata estados terminais como destino final", () => {
    expect(canTransition("delivered", "delivered")).toBe(false);
    expect(canTransition("cancelled", "cancelled")).toBe(false);
  });
});

describe("permissões de acesso à encomenda", () => {
  const order = { userId: "user-1", customerEmail: "cliente@exemplo.com" };

  it("admin acede a todas as encomendas", () => {
    expect(canAccessOrder(order, { id: "user-2", role: "admin" })).toBe(true);
  });

  it("dono (userId) acede à própria encomenda", () => {
    expect(canAccessOrder(order, { id: "user-1", role: "client" })).toBe(true);
  });

  it("outro utilizador autenticado não acede", () => {
    expect(canAccessOrder(order, { id: "user-3", role: "client" })).toBe(false);
  });

  it("convidado só acede com e-mail correspondente", () => {
    const guestOrder = { userId: null, customerEmail: "cliente@exemplo.com" };
    expect(canAccessOrder(guestOrder, null, "cliente@exemplo.com")).toBe(true);
    expect(canAccessOrder(guestOrder, null, "outro@exemplo.com")).toBe(false);
    expect(canAccessOrder(guestOrder, null, "")).toBe(false);
  });
});

describe("validação do input de encomenda (idempotência e itens)", () => {
  it("aceita idempotencyKey válida", () => {
    expect(orderInput.safeParse({ ...validOrder(), idempotencyKey: "ck_abc123" }).success).toBe(true);
  });

  it("rejeita idempotencyKey demasiado longa", () => {
    expect(orderInput.safeParse({ ...validOrder(), idempotencyKey: "x".repeat(129) }).success).toBe(false);
  });

  it("rejeita carrinho sem itens", () => {
    expect(orderInput.safeParse({ ...validOrder(), items: [] }).success).toBe(false);
  });

  it("rejeita quantidade zero", () => {
    expect(orderInput.safeParse({ ...validOrder(), items: [{ ...validOrder().items[0], quantity: 0 }] }).success).toBe(false);
  });

  it("rejeita pagamento por transferência", () => {
    expect(orderInput.safeParse({ ...validOrder(), paymentMethod: "transfer" }).success).toBe(false);
  });
});
