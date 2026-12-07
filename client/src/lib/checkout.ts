type PublicEnv = Record<string, string | undefined>;

export const DEFAULT_WHATSAPP_NUMBER = "244956308694";

function publicValue(key: string, fallback: string, env: PublicEnv = import.meta.env ?? {}) {
  const value = env[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function getWhatsAppNumber(env?: PublicEnv) {
  return publicValue("VITE_WHATSAPP_NUMBER", DEFAULT_WHATSAPP_NUMBER, env).replace(/\D/g, "");
}

export function buildOrderWhatsAppMessage(orderNumber: string) {
  return `Olá, sou cliente da AODA. Fiz a encomenda ${orderNumber} com pagamento na entrega. Podem confirmar, por favor?`;
}

export function buildOrderWhatsAppUrl(orderNumber: string, number = getWhatsAppNumber()) {
  return `https://wa.me/${number}?text=${encodeURIComponent(buildOrderWhatsAppMessage(orderNumber))}`;
}
