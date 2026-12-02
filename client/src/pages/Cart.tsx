/** AODA Editorial Matéria Viva — carrinho simples, legível e preparado para checkout seguro. */
import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { formatKz } from "@/data/catalog";
import { useStore } from "@/contexts/StoreContext";
import { RemoteImage } from "@/components/RemoteImage";
import { trpc } from "@/lib/trpc";

export default function Cart() {
  const { cart, cartTotal, changeQuantity, removeFromCart } = useStore();
  const settingsQuery = trpc.settings.public.useQuery();
  const publicSettings = settingsQuery.data;
  const shippingFee = publicSettings?.shippingFee ?? 1800;
  const freeShippingThreshold = publicSettings?.freeShippingThreshold ?? 0;
  const shipping = cart.length ? (freeShippingThreshold > 0 && cartTotal >= freeShippingThreshold ? 0 : shippingFee) : 0;

  return (
    <div className="paper-shell">
      <SiteHeader />
      <main className="cart-main">
        <div className="cart-title">
          <p className="eyebrow dark"><span /> A tua seleção</p>
          <h1>O que vai<br /><em>contigo.</em></h1>
        </div>
        {cart.length === 0 ? (
          <section className="cart-empty">
            <ShoppingBag size={38} />
            <h2>O teu carrinho está à espera de uma peça.</h2>
            <Link className="button button-dark" href="/shop">
              Abrir coleção <ArrowRight size={17} />
            </Link>
          </section>
        ) : (
          <div className="cart-layout">
            <section className="cart-lines">
              {cart.map((line) => (
                <article className="cart-line" key={`${line.id}-${line.selectedSize}-${line.selectedColor}`}>
                  <RemoteImage src={line.image} alt={line.name} />
                  <div>
                    <p>{line.category}</p>
                    <h2>{line.name}</h2>
                    <span>{line.selectedColor} · {line.selectedSize}</span>
                    <strong>{formatKz(line.price)}</strong>
                  </div>
                  <div className="cart-line-actions">
                    <button
                      type="button"
                      onClick={() => removeFromCart(line.id, line.selectedSize, line.selectedColor)}
                      aria-label={`Remover ${line.name}`}
                    >
                      <Trash2 size={17} />
                    </button>
                    <div className="quantity">
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.id, line.selectedSize, line.selectedColor, -1)}
                        aria-label="Diminuir quantidade"
                      >
                        <Minus size={14} />
                      </button>
                      <span>{line.quantity}</span>
                      <button
                        type="button"
                        onClick={() => changeQuantity(line.id, line.selectedSize, line.selectedColor, 1)}
                        aria-label="Aumentar quantidade"
                      >
                        <Plus size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </section>
            <aside className="summary-card">
              <p className="eyebrow dark"><span /> Resumo</p>
              <div><span>Subtotal</span><strong>{formatKz(cartTotal)}</strong></div>
              <div><span>Entrega</span><strong>{formatKz(shipping)}</strong></div>
              <div className="summary-total"><span>Total</span><strong>{formatKz(cartTotal + shipping)}</strong></div>
              <Link href="/checkout" className="button button-teal full">
                Continuar para checkout <ArrowRight size={17} />
              </Link>
              <p>Transferência bancária ou pagamento na entrega.</p>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}
