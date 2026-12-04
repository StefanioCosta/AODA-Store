import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy } from "./security";

describe("Content Security Policy", () => {
  it("não permite scripts de qualquer origem https por omissão", () => {
    const policy = buildContentSecurityPolicy();
    expect(policy).toContain("script-src 'self'");
    expect(policy).not.toContain("script-src 'self' https:");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
  });

  it("adiciona apenas origens http(s) válidas configuradas", () => {
    const policy = buildContentSecurityPolicy({
      scriptSrc: "https://analytics.example.com, javascript:alert(1), not-a-url",
      connectSrc: "https://api.example.com",
    });
    expect(policy).toContain("script-src 'self' https://analytics.example.com");
    expect(policy).not.toContain("javascript:");
    expect(policy).not.toContain("not-a-url");
    expect(policy).toContain("connect-src 'self' https://api.example.com");
  });
});
