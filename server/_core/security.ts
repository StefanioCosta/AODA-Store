function extraOrigins(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)
    .filter((value) => {
      try {
        const parsed = new URL(value);
        return ["http:", "https:"].includes(parsed.protocol);
      } catch {
        return false;
      }
    });
}

export function buildContentSecurityPolicy(input: { scriptSrc?: string; connectSrc?: string } = {}) {
  const scriptSrc = ["'self'", ...extraOrigins(input.scriptSrc)];
  const connectSrc = ["'self'", ...extraOrigins(input.connectSrc)];

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    `script-src ${scriptSrc.join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${connectSrc.join(" ")}`,
    "media-src 'self' https:",
    "worker-src 'self' blob:",
  ].join("; ");
}
