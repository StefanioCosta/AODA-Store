/** AODA Editorial Matéria Viva — checkout ligado a encomendas e inventário transacional. */
import { Banknote, Check, ChevronLeft, FileUp, Loader2, MapPin, MessageCircle, ShieldCheck, Truck } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { SiteHeader } from "@/components/SiteHeader";
import { formatKz } from "@/data/catalog";
import { useStore } from "@/contexts/StoreContext";
import { trpc } from "@/lib/trpc";
import { RemoteImage } from "@/components/RemoteImage";
import { buildOrderWhatsAppUrl, formatIban, getBankDetails } from "@/lib/checkout";

type PaymentMethod = "transfer" | "cod";
type ProofMime = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
const PROOF_MIMES: Record<string, ProofMime> = { "image/jpeg": "image/jpeg", "image/png": "image/png", "image/webp": "image/webp", "application/pdf": "application/pdf" };
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const PAYMENT_INFO: Record<PaymentMethod, { icon: typeof Banknote; title: string; note: string }> = {
  transfer: { icon: Banknote, title: "Transferência bancária", note: "Recebe os dados e envia o comprovativo para revisão." },
  cod: { icon: Truck, title: "Pagamento na entrega", note: "Paga quando a tua encomenda chegar." },
};

function mimeFromFileName(name: string): ProofMime | undefined {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return undefined;
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result.split(",")[1] || "" : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function Checkout() {
  const { cart, cartTotal, clearCart } = useStore();
  const settingsQuery = trpc.settings.public.useQuery();
  const publicSettings = settingsQuery.data;
  const fallbackBank = getBankDetails();
  const bankIban = (publicSettings?.bankIban || fallbackBank.iban).replace(/\s+/g, "").toUpperCase();
  const bank = { name: publicSettings?.bankName || fallbackBank.name, accountHolder: publicSettings?.bankAccountHolder || fallbackBank.accountHolder, iban: bankIban, displayIban: formatIban(bankIban) };
  const paymentMethods = (Object.keys(PAYMENT_INFO) as PaymentMethod[]).filter((key) => key === "transfer" ? publicSettings?.transferEnabled !== false : publicSettings?.codEnabled !== false);
  const [method, setMethod] = useState<PaymentMethod>("transfer");
  const [proof, setProof] = useState<File | null>(null);
  const [proofStatus, setProofStatus] = useState<"idle" | "uploading" | "sent" | "error">("idle");
  const [confirmedOrder, setConfirmedOrder] = useState<{ orderNumber: string; total: number; orderId: string; customerEmail: string } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [retryProofOrderId, setRetryProofOrderId] = useState<string | null>(null);
  const shippingFee = publicSettings?.shippingFee ?? 1800;
  const freeShippingThreshold = publicSettings?.freeShippingThreshold ?? 0;
  const shipping = cart.length ? (freeShippingThreshold > 0 && cartTotal >= freeShippingThreshold ? 0 : shippingFee) : 0;
  const grandTotal = cartTotal + shipping;
  const orderNumber = useMemo(() => `AODA-${String(Date.now()).slice(-6)}`, []);
  const utils = trpc.useUtils();
  const createOrder = trpc.orders.create.useMutation();
  const uploadProof = trpc.orders.uploadProof.useMutation();

  useEffect(() => {
    if (!publicSettings) return;
    if (method === "transfer" && !publicSettings.transferEnabled && publicSettings.codEnabled) setMethod("cod");
    if (method === "cod" && !publicSettings.codEnabled && publicSettings.transferEnabled) setMethod("transfer");
  }, [publicSettings, method]);

  const retryProofUpload = async (orderId: string, email: string, file: File | null) => {
    if (!file) return;
    const mime = PROOF_MIMES[file.type] ?? mimeFromFileName(file.name);
    if (!mime) {
      setProofStatus("error");
      toast.error("O ficheiro do comprovativo tem de ser JPG, PNG, WEBP ou PDF.");
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setProofStatus("error");
      toast.error("O comprovativo pode ter, no máximo, 5 MB.");
      return;
    }
    setRetryProofOrderId(orderId);
    setProofStatus("uploading");
    try {
      const base64 = await fileToBase64(file);
      await uploadProof.mutateAsync({ orderId, customerEmail: email, mimeType: mime, fileName: file.name, base64 });
      setProofStatus("sent");
      clearCart();
      utils.inventory.list.invalidate();
      utils.orders.mine.invalidate();
      utils.orders.list.invalidate();
      setConfirmedOrder((current) => ({ orderNumber: current?.orderNumber ?? "AODA-ORDER", total: current?.total ?? 0, orderId, customerEmail: current?.customerEmail ?? "" }));
      toast.success("Comprovativo enviado para revisão.");
    } catch (error) {
      setProofStatus("error");
      setRetryProofOrderId(orderId);
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o comprovativo por agora. Entra em contacto connosco.");
    }
  };

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (createOrder.isPending) return;
    if (!cart.length) { toast.error("O carrinho está vazio."); return; }
    if (method === "transfer" && !proof) { toast.error("Envia o comprovativo para a transferência poder ser revista."); return; }

    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") || "").trim();
    const key = idempotencyKey ?? crypto.randomUUID();
    setIdempotencyKey(key);

    try {
      const order = await createOrder.mutateAsync({
        paymentMethod: method,
        customerName: String(data.get("fullName") || ""),
        customerPhone: String(data.get("phone") || ""),
        customerEmail: email,
        shippingAddress: String(data.get("address") || ""),
        province: String(data.get("province") || ""),
        municipality: String(data.get("municipality") || ""),
        idempotencyKey: key,
        items: cart.map(line => ({ externalId: line.id, quantity: line.quantity, selectedSize: line.selectedSize, selectedColor: line.selectedColor })),
      });
      setConfirmedOrder({ orderNumber: order.orderNumber, total: order.total, orderId: order.orderId, customerEmail: email });
      utils.orders.mine.invalidate();
      utils.orders.list.invalidate();
      utils.orders.stats.invalidate();
      toast.success("Encomenda confirmada e stock reservado.");

      if (method === "transfer" && proof) {
        await retryProofUpload(order.orderId, email, proof);
        return;
      }

      if (method !== "transfer") {
        clearCart();
        utils.inventory.list.invalidate();
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível confirmar a encomenda. Tente novamente.");
    }
  };

  if (confirmedOrder) return <div className="paper-shell"><SiteHeader /><main className="checkout-main"><section className="checkout-complete"><div className="complete-mark"><Check size={30} /></div><p className="eyebrow dark"><span /> {method === "transfer" && proofStatus === "error" ? "Encomenda criada — comprovativo pendente" : "Encomenda confirmada"}</p><h1>{method === "transfer" && proofStatus === "error" ? "A tua encomenda ficou registada." : <>Está guardada<br /><em>para ti.</em></>}</h1><p>{method === "transfer" && proofStatus === "error" ? <>A encomenda <strong>{confirmedOrder.orderNumber}</strong> foi criada e ficou pendente de comprovativo. O teu carrinho continua disponível para repetir o envio.</> : <>A encomenda <strong>{confirmedOrder.orderNumber}</strong> entrou no estúdio e o stock das peças foi atualizado automaticamente.</>}</p>{method === "transfer" && proof && <div className="complete-proof"><strong>{proofStatus === "sent" ? "Comprovativo enviado para revisão." : proofStatus === "uploading" ? "A enviar o comprovativo…" : proofStatus === "error" ? <>Não conseguimos associar o comprovativo por agora. <button type="button" className="text-link" onClick={() => retryProofUpload(confirmedOrder.orderId, confirmedOrder.customerEmail, proof)}>Tentar enviar novamente</button></> : "Vais poder enviar o comprovativo."}</strong></div>}<div className="complete-total"><span>Total reservado</span><strong>{formatKz(confirmedOrder.total)}</strong></div><a className="button button-dark" href={buildOrderWhatsAppUrl(confirmedOrder.orderNumber)} target="_blank" rel="noopener noreferrer"><MessageCircle size={18} /> Enviar mensagem pelo WhatsApp</a><p className="complete-whatsapp-note">Anexa o comprovativo manualmente no WhatsApp. O upload privado para o Supabase continua a ser o método principal.</p><Link href="/shop" className="button button-teal" onClick={() => clearCart()}>Continuar a explorar</Link><Link href="/account" className="text-link">Ver a minha conta</Link></section></main></div>;

  return <div className="paper-shell"><SiteHeader /><main className="checkout-main"><Link href="/cart" className="checkout-back"><ChevronLeft size={17} /> Voltar ao carrinho</Link><div className="checkout-heading"><div><p className="eyebrow dark"><span /> Finalizar compra</p><h1>Quase na<br /><em>tua mão.</em></h1></div><p>O estúdio confirma a disponibilidade de cada peça antes de criar a encomenda e reservar o stock.</p></div>{!cart.length ? <section className="checkout-empty"><h2>Não há peças para confirmar.</h2><Link href="/shop" className="button button-dark">Ir para a coleção</Link></section> : <form className="checkout-layout" onSubmit={submit}><section className="checkout-form"><div className="checkout-step"><div className="step-marker">01</div><div className="step-content"><h2>Entrega</h2><p>Para sabermos onde a tua seleção vai chegar.</p><div className="checkout-fields"><label>Nome completo<input required name="fullName" placeholder="O teu nome" /></label><label>Telefone<input required name="phone" inputMode="tel" placeholder="+244 9XX XXX XXX" /></label><label className="wide">E-mail<input required name="email" type="email" placeholder="o-teu-email@exemplo.com" /></label><label className="wide">Morada<input required name="address" placeholder="Rua, bairro e referência" /></label><label>Província<select required name="province" defaultValue=""><option value="" disabled>Escolher</option><option>Luanda</option><option>Benguela</option><option>Huíla</option><option>Outra</option></select></label><label>Município<input required name="municipality" placeholder="Ex.: Talatona" /></label></div></div></div><div className="checkout-step"><div className="step-marker">02</div><div className="step-content"><h2>Pagamento</h2><p>Escolhe a forma mais confortável para ti.</p><div className="payment-options">{paymentMethods.map((key) => { const item = PAYMENT_INFO[key]; const Icon = item.icon; return <button key={key} type="button" onClick={() => setMethod(key)} className={method === key ? "payment-option selected" : "payment-option"}><span className="payment-radio"><i /></span><Icon size={19} /><span><strong>{item.title}</strong><small>{item.note}</small></span></button>; })}</div>{method === "transfer" && <div className="transfer-box">{publicSettings?.bankAccountNumber && <p className="transfer-account"><strong>Conta:</strong> {publicSettings.bankAccountNumber}</p>}<div className="transfer-head"><Banknote size={19} /><div><strong>Dados para transferência</strong><span>{publicSettings?.bankInstructions || "Usa o teu número de encomenda como referência."}</span></div></div><dl><div><dt>Banco</dt><dd>{bank.name}</dd></div><div><dt>Titular</dt><dd>{bank.accountHolder}</dd></div><div><dt>IBAN</dt><dd>{bank.displayIban}</dd></div></dl><label className="proof-upload"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(event) => { setProof(event.target.files?.[0] || null); setProofStatus("idle"); }} /><FileUp size={21} /><span><strong>{proof ? proof.name : "Enviar comprovativo"}</strong><small>JPG, PNG, WEBP ou PDF · máximo 5 MB</small></span><b>{proof ? <Check size={16} /> : "Selecionar"}</b></label></div>}{method === "cod" && <div className="payment-hint"><Truck size={20} /><p><strong>Pagamento na entrega</strong> A encomenda reserva o stock agora e será confirmada antes da expedição.</p></div>}</div></div><div className="checkout-step"><div className="step-marker">03</div><div className="step-content"><h2>Confirmação</h2><p>Ao confirmar, o estúdio valida o stock atual e cria a tua encomenda.</p><label className="terms-check"><input required type="checkbox" /> <span>Li e aceito os termos de compra e a política de privacidade.</span></label><button className="button button-teal checkout-submit" type="submit" disabled={createOrder.isPending}>{createOrder.isPending ? <><Loader2 className="animate-spin" size={18} /> A confirmar stock…</> : <>Confirmar encomenda <Check size={18} /></>}</button></div></div></section><aside className="checkout-summary"><p className="eyebrow dark"><span /> A tua seleção</p>{cart.map((line) => <article key={`${line.id}-${line.selectedSize}-${line.selectedColor}`}><RemoteImage src={line.image} alt="" /><div><h3>{line.name}</h3><p>{line.selectedColor} · {line.selectedSize} · {line.quantity} un.</p></div><strong>{formatKz(line.price * line.quantity)}</strong></article>)}<div className="summary-row"><span>Subtotal</span><strong>{formatKz(cartTotal)}</strong></div><div className="summary-row"><span>Entrega</span><strong>{shipping === 0 ? "Grátis" : formatKz(shipping)}</strong></div><div className="summary-grand"><span>Total</span><strong>{formatKz(grandTotal)}</strong></div><p className="checkout-secure"><ShieldCheck size={15} /> O teu pedido será tratado com atenção pelo estúdio.</p></aside></form>}</main></div>;
}