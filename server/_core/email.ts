const RESEND_ENDPOINT = "https://api.resend.com/emails";

type EmailEnv = Record<string, string | undefined>;

export type PasswordResetEmailInput = {
  to: string;
  name: string;
  resetUrl: string;
  expiresMinutes: number;
};

export function isEmailConfigured(env: EmailEnv = process.env) {
  return Boolean(env.RESEND_API_KEY?.trim() && env.EMAIL_FROM?.trim());
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPasswordResetEmail(input: PasswordResetEmailInput) {
  const name = input.name.trim() || "cliente AODA";
  const safeName = escapeHtml(name);
  const safeUrl = escapeHtml(input.resetUrl);

  return {
    subject: "Recuperar a palavra-passe da tua conta AODA",
    text: [
      `Olá ${name},`,
      "",
      "Recebemos um pedido para recuperar a palavra-passe da tua conta AODA.",
      `Abre este link para escolher uma nova palavra-passe: ${input.resetUrl}`,
      "",
      `O link é válido durante ${input.expiresMinutes} minutos e só pode ser usado uma vez.`,
      "Se não fizeste este pedido, ignora este e-mail. A tua palavra-passe atual continua válida.",
      "",
      "AODA",
    ].join("\n"),
    html: `<!doctype html>
<html lang="pt">
  <body style="margin:0;padding:0;background:#f3f0e9;color:#171918;font-family:Arial,Helvetica,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f0e9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffdf8;border:1px solid #ded9cd;padding:32px;">
            <tr><td>
              <p style="margin:0 0 24px;font-size:12px;letter-spacing:.18em;text-transform:uppercase;color:#0d6872;font-weight:700;">AODA</p>
              <h1 style="margin:0 0 16px;font-family:Georgia,'Times New Roman',serif;font-size:32px;font-weight:500;line-height:1.1;">Recuperar a palavra-passe</h1>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.7;">Olá ${safeName},</p>
              <p style="margin:0 0 24px;font-size:15px;line-height:1.7;">Recebemos um pedido para recuperar a palavra-passe da tua conta AODA. Escolhe uma nova palavra-passe através do botão abaixo.</p>
              <p style="margin:0 0 24px;">
                <a href="${safeUrl}" style="display:inline-block;background:#171918;color:#ffffff;text-decoration:none;padding:14px 22px;font-size:13px;font-weight:700;">Escolher nova palavra-passe</a>
              </p>
              <p style="margin:0 0 16px;font-size:13px;line-height:1.7;color:#5d6059;">O link é válido durante ${input.expiresMinutes} minutos e só pode ser usado uma vez.</p>
              <p style="margin:0;font-size:13px;line-height:1.7;color:#5d6059;">Se não fizeste este pedido, ignora este e-mail. A tua palavra-passe atual continua válida.</p>
              <p style="margin:28px 0 0;font-size:12px;line-height:1.6;color:#858881;word-break:break-all;">Se o botão não funcionar, copia este endereço para o navegador:<br />${safeUrl}</p>
            </td></tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`,
  };
}

export async function sendPasswordResetEmail(input: PasswordResetEmailInput, env: EmailEnv = process.env) {
  const apiKey = env.RESEND_API_KEY?.trim();
  const from = env.EMAIL_FROM?.trim();

  if (!apiKey || !from) {
    return { sent: false as const, reason: "email-not-configured" as const };
  }

  const email = buildPasswordResetEmail(input);
  const response = await fetch(RESEND_ENDPOINT, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: email.subject,
      text: email.text,
      html: email.html,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend respondeu ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
  }

  return { sent: true as const };
}
