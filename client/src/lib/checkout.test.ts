import { describe, expect, it } from "vitest";
import { buildOrderWhatsAppMessage, buildOrderWhatsAppUrl, getWhatsAppNumber } from "./checkout";

describe("checkout público", () => {
  it("usa exactamente o número de WhatsApp oficial", () => {
    expect(getWhatsAppNumber()).toBe("244900000000");
  });

  it("cria o link do WhatsApp com a mensagem codificada e o número da encomenda", () => {
    const message = buildOrderWhatsAppMessage("AODA-ABC123");
    const url = buildOrderWhatsAppUrl("AODA-ABC123");

    expect(message).toContain("AODA-ABC123");
    expect(url).toBe(`https://wa.me/244900000000?text=${encodeURIComponent(message)}`);
    expect(url).toContain("AODA-ABC123");
  });
});
