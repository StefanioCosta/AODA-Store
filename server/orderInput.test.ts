import { describe, expect, it } from "vitest";
import { orderInput } from "./routers";

const baseOrder = {
  customerName: "Cliente AODA",
  customerEmail: "cliente@example.com",
  customerPhone: "+244900000000",
  shippingAddress: "Rua Principal, 10",
  province: "Luanda",
  municipality: "Talatona",
  items: [{ externalId: "aoda-tee", quantity: 1, selectedSize: "M", selectedColor: "Preto" }],
};

describe("validação de encomendas", () => {
  it("exige aceitação explícita dos termos", () => {
    expect(() => orderInput.parse(baseOrder)).toThrow(/termos/i);
    expect(() => orderInput.parse({ ...baseOrder, acceptedTerms: false })).toThrow(/termos/i);
  });

  it("aceita a encomenda quando os termos são aceites", () => {
    const parsed = orderInput.parse({ ...baseOrder, acceptedTerms: true });
    expect(parsed.acceptedTerms).toBe(true);
    expect(parsed.paymentMethod).toBe("cod");
  });
});
