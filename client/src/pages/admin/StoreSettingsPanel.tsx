import { CheckCircle2, Loader2, Save, ShieldCheck, ShieldOff } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import type { StoreSettings } from "./types";

type SettingsForm = {
  shippingFee: string;
  freeShippingThreshold: string;
  defaultLowStockThreshold: string;
  maxItemQuantity: string;
  maxItemsPerOrder: string;
  bankName: string;
  bankAccountHolder: string;
  bankAccountNumber: string;
  bankIban: string;
  bankInstructions: string;
  supportEmail: string;
  supportPhone: string;
  transferEnabled: boolean;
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
    bankName: settings.bankName,
    bankAccountHolder: settings.bankAccountHolder,
    bankAccountNumber: settings.bankAccountNumber,
    bankIban: settings.bankIban,
    bankInstructions: settings.bankInstructions,
    supportEmail: settings.supportEmail,
    supportPhone: settings.supportPhone,
    transferEnabled: settings.transferEnabled,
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
        bankName: form.bankName.trim(),
        bankAccountHolder: form.bankAccountHolder.trim(),
        bankAccountNumber: form.bankAccountNumber.trim(),
        bankIban: form.bankIban.trim(),
        bankInstructions: form.bankInstructions.trim(),
        supportEmail: form.supportEmail.trim(),
        supportPhone: form.supportPhone.trim(),
        transferEnabled: form.transferEnabled,
        codEnabled: form.codEnabled,
        customerNotificationsEnabled: form.customerNotificationsEnabled,
        orderStatusTemplate: form.orderStatusTemplate.trim(),
      };
      if (!payload.transferEnabled && !payload.codEnabled) throw new Error("Ativa pelo menos um método de pagamento.");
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
          <div className="form-grid">
            <label>Banco<input value={form.bankName} onChange={(event) => setField("bankName", event.target.value)} /></label>
            <label>Titular<input value={form.bankAccountHolder} onChange={(event) => setField("bankAccountHolder", event.target.value)} /></label>
            <label>Conta<input value={form.bankAccountNumber} onChange={(event) => setField("bankAccountNumber", event.target.value)} /></label>
            <label>IBAN<input value={form.bankIban} onChange={(event) => setField("bankIban", event.target.value)} /></label>
            <label className="wide">Instruções de transferência<textarea value={form.bankInstructions} onChange={(event) => setField("bankInstructions", event.target.value)} /></label>
          </div>
          <div className="settings-checks">
            <label><input type="checkbox" checked={form.transferEnabled} onChange={(event) => setField("transferEnabled", event.target.checked)} /> Aceitar transferência</label>
            <label><input type="checkbox" checked={form.codEnabled} onChange={(event) => setField("codEnabled", event.target.checked)} /> Aceitar pagamento na entrega</label>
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
        </div>
        <div className="admin-form-actions"><button type="button" className="button button-teal" onClick={() => void save()} disabled={update.isPending}>{update.isPending ? <Loader2 className="animate-spin" size={17} /> : <Save size={17} />} Guardar definições</button></div>
      </div>
      <TwoFactorSettings />
    </section>
  );
}

function TwoFactorSettings() {
  const [factors, setFactors] = useState<{ id: string; friendlyName?: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [factorsError, setFactorsError] = useState(false);
  const [enrolling, setEnrolling] = useState<{ factorId: string; qrCode: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  const loadFactors = async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    const { data, error } = await supabase.auth.mfa.listFactors();
    setFactorsError(Boolean(error));
    if (!error) setFactors(data?.totp.filter((factor) => factor.status === "verified") ?? []);
    setLoading(false);
  };

  useEffect(() => { void loadFactors(); }, []);

  const enroll = async () => {
    if (!supabase) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "AODA Admin" });
      if (error) throw error;
      if (!data?.totp) throw new Error("Não foi possível gerar o fator TOTP.");
      setEnrolling({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível ativar a autenticação em dois passos.");
    } finally {
      setBusy(false);
    }
  };

  const confirmEnroll = async () => {
    if (!supabase || !enrolling || code.trim().length < 6) return;
    setBusy(true);
    try {
      const challenge = await supabase.auth.mfa.challenge({ factorId: enrolling.factorId });
      if (challenge.error) throw challenge.error;
      const verify = await supabase.auth.mfa.verify({ factorId: enrolling.factorId, challengeId: challenge.data.id, code: code.trim() });
      if (verify.error) throw verify.error;
      setEnrolling(null);
      setCode("");
      await loadFactors();
      toast.success("Autenticação em dois passos ativada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Código inválido. Confirma o código da aplicação e tenta novamente.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async (factorId: string) => {
    if (!supabase) return;
    if (!window.confirm("Desativar a autenticação em dois passos? O acesso ao estúdio passa a depender apenas da password.")) return;
    setBusy(true);
    try {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
      await loadFactors();
      toast.success("Autenticação em dois passos desativada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível desativar. Tenta novamente com uma sessão recente.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="admin-panel settings-panel">
      <div className="panel-header"><div><p className="panel-title">Segurança</p><h2>Autenticação em dois passos</h2></div><ShieldCheck size={20} /></div>
      <p className="admin-muted">Protege o estúdio com TOTP (Google Authenticator, Authy ou 1Password). Quando ativo, o servidor exige uma sessão <strong>aal2</strong> para qualquer ação administrativa.</p>
      {factorsError && <p className="admin-error">Não foi possível consultar os fatores de segurança. Tenta novamente mais tarde.</p>}
      {loading ? <p>A verificar fatores…</p> : factors.length ? (
        <div className="mfa-active">
          <CheckCircle2 size={18} />
          <div><strong>2FA ativo</strong><small>{factors.map((factor) => factor.friendlyName || "Aplicação autenticadora").join(", ")}</small></div>
          <button type="button" className="button button-outline" onClick={() => void disable(factors[0].id)} disabled={busy}>{busy ? <Loader2 className="animate-spin" size={15} /> : <ShieldOff size={15} />} Desativar</button>
        </div>
      ) : enrolling ? (
        <div className="mfa-enroll">
          <img src={enrolling.qrCode} alt="Código QR para configurar a aplicação autenticadora" />
          <div>
            <p>1. Lê o código QR com a tua aplicação autenticadora.</p>
            <p>2. Ou introduz manualmente a chave:</p>
            <code>{enrolling.secret}</code>
            <label>3. Confirma com o código de 6 dígitos<input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" placeholder="000000" /></label>
            <div className="admin-form-actions">
              <button type="button" className="button button-teal" onClick={() => void confirmEnroll()} disabled={busy || code.length < 6}>{busy ? <Loader2 className="animate-spin" size={15} /> : <ShieldCheck size={15} />} Confirmar e ativar</button>
              <button type="button" className="button button-outline" onClick={() => { setEnrolling(null); setCode(""); }}>Cancelar</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mfa-inactive"><ShieldOff size={18} /><div><strong>2FA ainda não configurado</strong><small>Recomendado para contas administradoras.</small></div><button type="button" className="button button-dark" onClick={() => void enroll()} disabled={busy}>{busy ? <Loader2 className="animate-spin" size={15} /> : <ShieldCheck size={15} />} Ativar 2FA</button></div>
      )}
    </div>
  );
}
