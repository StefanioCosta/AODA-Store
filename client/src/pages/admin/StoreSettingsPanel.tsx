import { Loader2, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import type { StoreSettings } from "./types";

type SettingsForm = {
  shippingFee: string;
  freeShippingThreshold: string;
  defaultLowStockThreshold: string;
  maxItemQuantity: string;
  maxItemsPerOrder: string;
  supportEmail: string;
  supportPhone: string;
  codEnabled: boolean;
  customerNotificationsEnabled: boolean;
  orderStatusTemplate: string;
};

function toForm(settings: StoreSettings): SettingsForm {
  return {
    shippingFee: String(settings.shippingFee),
    freeShippingThreshold: String(settings.freeShippingThreshold),
    defaultLowStockThreshold: String(settings.defaultLowStockThreshold),
    maxItemQuantity: String(settings.maxItemQuantity),
    maxItemsPerOrder: String(settings.maxItemsPerOrder),
    supportEmail: settings.supportEmail,
    supportPhone: settings.supportPhone,
    codEnabled: settings.codEnabled,
    customerNotificationsEnabled: settings.customerNotificationsEnabled,
    orderStatusTemplate: settings.orderStatusTemplate,
  };
}

function parseInteger(value: string, label: string, minimum = 0) {
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < minimum) throw new Error(`Indica um valor inteiro válido para ${label}.`);
  return number;
}

export default function StoreSettingsPanel() {
  const utils = trpc.useUtils();
  const query = trpc.settings.get.useQuery();
  const integration = trpc.settings.notificationsStatus.useQuery();
  const update = trpc.settings.update.useMutation();
  const [form, setForm] = useState<SettingsForm | null>(null);

  useEffect(() => {
    if (query.data) setForm(toForm(query.data as StoreSettings));
  }, [query.data]);

  const save = async () => {
    if (!form) return;
    try {
      const maxItemQuantity = parseInteger(form.maxItemQuantity, "o limite por peça", 1);
      const maxItemsPerOrder = parseInteger(form.maxItemsPerOrder, "o limite por encomenda", 1);
      if (maxItemsPerOrder < maxItemQuantity) throw new Error("O limite total por encomenda deve ser igual ou superior ao limite por peça.");
      const payload = {
        shippingFee: parseInteger(form.shippingFee, "os portes"),
        freeShippingThreshold: parseInteger(form.freeShippingThreshold, "o limiar de portes grátis"),
        defaultLowStockThreshold: parseInteger(form.defaultLowStockThreshold, "o stock mínimo"),
        maxItemQuantity,
        maxItemsPerOrder,
        supportEmail: form.supportEmail.trim(),
        supportPhone: form.supportPhone.trim(),
        codEnabled: form.codEnabled,
        customerNotificationsEnabled: form.customerNotificationsEnabled,
        orderStatusTemplate: form.orderStatusTemplate.trim(),
      };
      if (payload.orderStatusTemplate.length < 10) throw new Error("O modelo de mensagem deve ter pelo menos 10 caracteres.");
      await update.mutateAsync(payload);
      await Promise.all([utils.settings.get.invalidate(), utils.settings.public.invalidate()]);
      toast.success("Definições da loja guardadas.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível guardar as definições.");
    }
  };

  if (query.isError) return (
    <div className="admin-panel">
      <p className="admin-error">Não foi possível carregar as definições da loja.</p>
      <button type="button" className="button button-dark" onClick={() => void query.refetch()}>Tentar novamente</button>
    </div>
  );
  if (query.isLoading || !form) return <p>A carregar definições…</p>;

  const setField = <K extends keyof SettingsForm>(key: K, value: SettingsForm[K]) => setForm({ ...form, [key]: value });

  return (
    <section className="admin-settings">
      <div className="admin-panel settings-panel">
        <div className="panel-header"><div><p className="panel-title">Definições da loja</p><h2>Regras comerciais</h2></div><Save size={20} /></div>
        <p className="admin-muted">Estes valores alimentam o checkout e as regras de inventário. Alterações passam a valer nas novas encomendas.</p>
        <div className="settings-group">
          <h3>Envio e limites</h3>
          <div className="form-grid">
            <label>Portes padrão (Kz)<input value={form.shippingFee} onChange={(event) => setField("shippingFee", event.target.value)} inputMode="numeric" /></label>
            <label>Portes grátis a partir de (Kz)<input value={form.freeShippingThreshold} onChange={(event) => setField("freeShippingThreshold", event.target.value)} inputMode="numeric" /><small>0 desativa portes grátis.</small></label>
            <label>Stock mínimo padrão<input value={form.defaultLowStockThreshold} onChange={(event) => setField("defaultLowStockThreshold", event.target.value)} inputMode="numeric" /></label>
            <label>Máximo por peça<input value={form.maxItemQuantity} onChange={(event) => setField("maxItemQuantity", event.target.value)} inputMode="numeric" /></label>
            <label>Máximo de peças por encomenda<input value={form.maxItemsPerOrder} onChange={(event) => setField("maxItemsPerOrder", event.target.value)} inputMode="numeric" /></label>
          </div>
        </div>
        <div className="settings-group">
          <h3>Pagamento</h3>
          <div className="settings-checks">
            <p className="admin-muted"><strong>Pagamento na entrega</strong> — método único ativo. A loja não processa pagamentos online, por isso esta opção não pode ser desativada.</p>
          </div>
        </div>
        <div className="settings-group">
          <h3>Contacto e notificações</h3>
          <div className="form-grid">
            <label>Email de apoio<input type="email" value={form.supportEmail} onChange={(event) => setField("supportEmail", event.target.value)} /></label>
            <label>Telefone de apoio<input value={form.supportPhone} onChange={(event) => setField("supportPhone", event.target.value)} /></label>
            <label className="wide">Modelo de mensagem ao cliente<textarea value={form.orderStatusTemplate} onChange={(event) => setField("orderStatusTemplate", event.target.value)} /><small>Variáveis disponíveis: {"{customerName}"}, {"{orderNumber}"}, {"{status}"}.</small></label>
          </div>
          <div className="settings-checks"><label><input type="checkbox" checked={form.customerNotificationsEnabled} onChange={(event) => setField("customerNotificationsEnabled", event.target.checked)} /> Enviar notificações automáticas de estado por WhatsApp</label></div>
          <p className="admin-muted">
            Integração WhatsApp: {integration.isLoading ? "a verificar…" : integration.data?.customerNotificationsConfigured ? "Twilio configurado" : "não configurada"}.{" "}
            {!integration.isLoading && !integration.data?.customerNotificationsConfigured && "Sem as variáveis TWILIO_* no servidor, os envios ficam registados como skipped."}
          </p>
        </div>
        <div className="admin-form-actions"><button type="button" className="button button-teal" onClick={() => void save()} disabled={update.isPending}>{update.isPending ? <Loader2 className="animate-spin" size={17} /> : <Save size={17} />} Guardar definições</button></div>
      </div>
    </section>
  );
}
