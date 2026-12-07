import { describe, expect, it } from "vitest";
import { buildOrderWhatsAppMessage, buildOrderWhatsAppUrl, DEFAULT_WHATSAPP_NUMBER } from "./checkout";

describe("checkout público", () => {
  it("define o número oficial por omissão", () => {
    expect(DEFAULT_WHATSAPP_NUMBER).toBe("244956308694");
  });

  it("cria o link do WhatsApp com a mensagem codificada e o número da encomenda", () => {
    const message = buildOrderWhatsAppMessage("AODA-ABC123");
    const url = buildOrderWhatsAppUrl("AODA-ABC123", "244956308694");

    expect(message).toContain("AODA-ABC123");
    expect(url).toBe(`https://wa.me/244956308694?text=${encodeURIComponent(message)}`);
    expect(url).toContain("AODA-ABC123");
  });
});
