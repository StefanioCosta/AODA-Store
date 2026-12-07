import { afterEach, describe, expect, it, vi } from "vitest";
import { buildPasswordResetEmail, isEmailConfigured, sendPasswordResetEmail } from "./email";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("configuração de email", () => {
  it("exige chave e remetente", () => {
    expect(isEmailConfigured({})).toBe(false);
    expect(isEmailConfigured({ RESEND_API_KEY: "re_123" })).toBe(false);
    expect(isEmailConfigured({ EMAIL_FROM: "AODA <no-reply@aoda-store.com>" })).toBe(false);
    expect(isEmailConfigured({ RESEND_API_KEY: "re_123", EMAIL_FROM: "AODA <no-reply@aoda-store.com>" })).toBe(true);
  });
});

describe("buildPasswordResetEmail", () => {
  it("inclui o link e escapa HTML do nome", () => {
    const email = buildPasswordResetEmail({
      to: "ana@exemplo.com",
      name: "<Ana & Cia>",
      resetUrl: "https://aoda-store.com/reset-password?token=abc",
      expiresMinutes: 30,
    });

    expect(email.subject).toContain("AODA");
    expect(email.text).toContain("https://aoda-store.com/reset-password?token=abc");
    expect(email.text).toContain("30 minutos");
    expect(email.html).toContain("&lt;Ana &amp; Cia&gt;");
    expect(email.html).not.toContain("<Ana & Cia>");
  });
});

describe("sendPasswordResetEmail", () => {
  it("não envia sem configuração", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      sendPasswordResetEmail(
        { to: "ana@exemplo.com", name: "Ana", resetUrl: "https://x.test/reset", expiresMinutes: 30 },
        {},
      ),
    ).resolves.toEqual({ sent: false, reason: "email-not-configured" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("envia para a API da Resend quando configurado", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      sendPasswordResetEmail(
        { to: "ana@exemplo.com", name: "Ana", resetUrl: "https://x.test/reset", expiresMinutes: 30 },
        { RESEND_API_KEY: "re_123", EMAIL_FROM: "AODA <no-reply@aoda-store.com>" },
      ),
    ).resolves.toEqual({ sent: true });

    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer re_123");
    const payload = JSON.parse(init.body);
    expect(payload.to).toEqual(["ana@exemplo.com"]);
    expect(payload.from).toBe("AODA <no-reply@aoda-store.com>");
  });

  it("lança erro quando a Resend responde com falha", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("invalid key", { status: 401 })));

    await expect(
      sendPasswordResetEmail(
        { to: "ana@exemplo.com", name: "Ana", resetUrl: "https://x.test/reset", expiresMinutes: 30 },
        { RESEND_API_KEY: "re_123", EMAIL_FROM: "AODA <no-reply@aoda-store.com>" },
      ),
    ).rejects.toThrow("Resend respondeu 401");
  });
});
