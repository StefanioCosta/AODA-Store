/** AODA Editorial Matéria Viva — checkout ligado a encomendas e inventário transacional (Pagamento na entrega). */
import { Check, ChevronLeft, Loader2, MessageCircle, ShieldCheck, Truck } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { SiteHeader } from "@/components/SiteHeader";
import { formatKz } from "@/data/catalog";
import { useStore } from "@/contexts/StoreContext";
import { trpc } from "@/lib/trpc";
import { RemoteImage } from "@/components/RemoteImage";
import { buildOrderWhatsAppUrl } from "@/lib/checkout";

export default function Checkout() {
  const { cart, cartTotal, clearCart } = useStore();
  const settingsQuery = trpc.settings.public.useQuery();
  const publicSettings = settingsQuery.data;
  const [confirmedOrder, setConfirmedOrder] = useState<{ orderNumber: string; total: number; orderId: string; customerEmail: string } | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const shippingFee = publicSettings?.shippingFee ?? 1800;
  const freeShippingThreshold = publicSettings?.freeShippingThreshold ?? 0;
  const maxItemsPerOrder = publicSettings?.maxItemsPerOrder ?? 30;
  const shipping = cart.length ? (freeShippingThreshold > 0 && cartTotal >= freeShippingThreshold ? 0 : shippingFee) : 0;
  const grandTotal = cartTotal + shipping;
  const utils = trpc.useUtils();
  const createOrder = trpc.orders.create.useMutation();

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (createOrder.isPending) return;
    if (!cart.length) {
      toast.error("O carrinho está vazio.");
      return;
    }
    if (cart.length > maxItemsPerOrder) {
      toast.error(`Uma encomenda pode ter no máximo ${maxItemsPerOrder} peças distintas.`);
      return;
    }

    const data = new FormData(event.currentTarget);
    if (data.get("acceptedTerms") !== "on") {
      toast.error("Precisas de aceitar os termos e a política de privacidade.");
      return;
    }
    const email = String(data.get("email") || "").trim();
    const key = idempotencyKey ?? crypto.randomUUID();
    setIdempotencyKey(key);

    try {
      const order = await createOrder.mutateAsync({
        paymentMethod: "cod",
        acceptedTerms: true,
        customerName: String(data.get("fullName") || ""),
        customerPhone: String(data.get("phone") || ""),
        customerEmail: email,
        shippingAddress: String(data.get("address") || ""),
        province: String(data.get("province") || ""),
        municipality: String(data.get("municipality") || ""),
        idempotencyKey: key,
        items: cart.map((line) => ({
          externalId: line.id,
          quantity: line.quantity,
          selectedSize: line.selectedSize,
          selectedColor: line.selectedColor,
        })),
      });
      setConfirmedOrder({
        orderNumber: order.orderNumber,
        total: order.total,
        orderId: order.orderId,
        customerEmail: email,
      });
      utils.orders.mine.invalidate();
      utils.orders.list.invalidate();
      utils.orders.stats.invalidate();
      clearCart();
      utils.inventory.list.invalidate();
      toast.success("Encomenda confirmada e stock reservado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível confirmar a encomenda. Tente novamente.");
    }
  };

  if (confirmedOrder) {
    return (
      <div className="paper-shell">
        <SiteHeader />
        <main className="checkout-main">
          <section className="checkout-complete">
            <div className="complete-mark"><Check size={30} /></div>
            <p className="eyebrow dark"><span /> Encomenda confirmada</p>
            <h1>Está guardada<br /><em>para ti.</em></h1>
            <p>
              A encomenda <strong>{confirmedOrder.orderNumber}</strong> entrou no estúdio e o stock das peças foi atualizado automaticamente. O pagamento será feito no momento da entrega.
            </p>
            <div className="complete-total">
              <span>Total a pagar na entrega</span>
              <strong>{formatKz(confirmedOrder.total)}</strong>
            </div>
            <a className="button button-dark" href={buildOrderWhatsAppUrl(confirmedOrder.orderNumber)} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={18} /> Falar pelo WhatsApp
            </a>
            <Link href="/shop" className="button button-teal" onClick={() => clearCart()}>
              Continuar a explorar
            </Link>
            <Link href="/account" className="text-link">Ver a minha conta</Link>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="paper-shell">
      <SiteHeader />
      <main className="checkout-main">
        <Link href="/cart" className="checkout-back"><ChevronLeft size={17} /> Voltar ao carrinho</Link>
        <div className="checkout-heading">
          <div>
            <p className="eyebrow dark"><span /> Finalizar compra</p>
            <h1>Quase na<br /><em>tua mão.</em></h1>
          </div>
          <p>O estúdio confirma a disponibilidade de cada peça antes de criar a encomenda e reservar o stock.</p>
        </div>
        {!cart.length ? (
          <section className="checkout-empty">
            <h2>Não há peças para confirmar.</h2>
            <Link href="/shop" className="button button-dark">Ir para a coleção</Link>
          </section>
        ) : (
          <form className="checkout-layout" onSubmit={submit}>
            <section className="checkout-form">
              <div className="checkout-step">
                <div className="step-marker">01</div>
                <div className="step-content">
                  <h2>Entrega</h2>
                  <p>Para sabermos onde a tua seleção vai chegar.</p>
                  <div className="checkout-fields">
                    <label>Nome completo<input required name="fullName" placeholder="O teu nome" /></label>
                    <label>Telefone<input required name="phone" inputMode="tel" placeholder="+244 9XX XXX XXX" /></label>
                    <label className="wide">E-mail<input required name="email" type="email" placeholder="o-teu-email@exemplo.com" /></label>
                    <label className="wide">Morada<input required name="address" placeholder="Rua, bairro e referência" /></label>
                    <label>
                      Província
                      <select required name="province" defaultValue="">
                        <option value="" disabled>Escolher</option>
                        <option>Luanda</option>
                        <option>Benguela</option>
                        <option>Huíla</option>
                        <option>Outra</option>
                      </select>
                    </label>
                    <label>Município<input required name="municipality" placeholder="Ex.: Talatona" /></label>
                  </div>
                </div>
              </div>
              <div className="checkout-step">
                <div className="step-marker">02</div>
                <div className="step-content">
                  <h2>Pagamento</h2>
                  <p>Pagamento simples e direto no ato da entrega.</p>
                  <div className="payment-hint">
                    <Truck size={20} />
                    <p><strong>Pagamento na entrega</strong> A encomenda reserva o stock agora e pagas apenas quando receberes a tua peça.</p>
                  </div>
                </div>
              </div>
              <div className="checkout-step">
                <div className="step-marker">03</div>
                <div className="step-content">
                  <h2>Confirmação</h2>
                  <p>Ao confirmar, o estúdio valida o stock atual e cria a tua encomenda.</p>
                  <label className="terms-check">
                    <input required type="checkbox" name="acceptedTerms" /> <span>Li e aceito os <a href="/termos">termos de compra</a> e a <a href="/privacidade">política de privacidade</a>.</span>
                  </label>
                  <button className="button button-teal checkout-submit" type="submit" disabled={createOrder.isPending}>
                    {createOrder.isPending ? <><Loader2 className="animate-spin" size={18} /> A confirmar stock…</> : <>Confirmar encomenda <Check size={18} /></>}
                  </button>
                </div>
              </div>
            </section>
            <aside className="checkout-summary">
              <p className="eyebrow dark"><span /> A tua seleção</p>
              {cart.map((line) => (
                <article key={`${line.id}-${line.selectedSize}-${line.selectedColor}`}>
                  <RemoteImage src={line.image} alt="" />
                  <div>
                    <h3>{line.name}</h3>
                    <p>{line.selectedColor} · {line.selectedSize} · {line.quantity} un.</p>
                  </div>
                  <strong>{formatKz(line.price * line.quantity)}</strong>
                </article>
              ))}
              <div className="summary-row"><span>Subtotal</span><strong>{formatKz(cartTotal)}</strong></div>
              <div className="summary-row"><span>Entrega</span><strong>{shipping === 0 ? "Grátis" : formatKz(shipping)}</strong></div>
              <div className="summary-grand"><span>Total</span><strong>{formatKz(grandTotal)}</strong></div>
              <p className="checkout-secure"><ShieldCheck size={15} /> O teu pedido será tratado com atenção pelo estúdio.</p>
            </aside>
          </form>
        )}
      </main>
    </div>
  );
}
