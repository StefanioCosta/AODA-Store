import { ArrowLeft, Compass } from "lucide-react";
import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <div className="paper-shell">
      <SiteHeader />
      <main className="cart-main">
        <section className="cart-empty">
          <Compass size={42} />
          <p className="eyebrow dark"><span /> 404 · Fora de rota</p>
          <h2>A peça ou página que procuras não existe ou mudou de lugar.</h2>
          <p style={{ maxWidth: "480px", color: "var(--color-muted, #666)", marginBottom: "1.5rem" }}>
            O endereço pode ter sido alterado ou o link já não está ativo. Podes regressar à coleção ou voltar à página inicial.
          </p>
          <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", justifyContent: "center" }}>
            <Link className="button button-dark" href="/shop">
              Explorar a coleção
            </Link>
            <Link className="button button-outline" href="/">
              <ArrowLeft size={16} /> Página inicial
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
