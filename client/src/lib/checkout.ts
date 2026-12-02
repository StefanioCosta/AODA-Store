type PublicEnv = Record<string, string | undefined>;

export const DEFAULT_WHATSAPP_NUMBER = "244900000000";

function publicValue(key: string, fallback: string) {
  const env: PublicEnv = (import.meta as ImportMeta & { env?: PublicEnv }).env ?? {};
  const value = env[key];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

export function getWhatsAppNumber() {
  return publicValue("VITE_WHATSAPP_NUMBER", DEFAULT_WHATSAPP_NUMBER).replace(/\D/g, "");
}

export function buildOrderWhatsAppMessage(orderNumber: string) {
  return `Olá, sou cliente da AODA. Fiz a encomenda ${orderNumber} com pagamento na entrega. Podem confirmar, por favor?`;
}

export function buildOrderWhatsAppUrl(orderNumber: string, number = getWhatsAppNumber()) {
  return `https://wa.me/${number}?text=${encodeURIComponent(buildOrderWhatsAppMessage(orderNumber))}`;
}
