/** AODA Editorial Matéria Viva — arquivo pessoal de peças guardadas pelo cliente. */
import { ArrowRight, Heart, ShoppingBag, Trash2 } from "lucide-react";
import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { RemoteImage } from "@/components/RemoteImage";
import { useCatalog } from "@/contexts/CatalogContext";
import { useStore } from "@/contexts/StoreContext";
import { formatKz } from "@/data/catalog";

export default function FavoritesPage() {
  const { favorites, isFavorite, toggleFavorite, addToCart } = useStore();
  const { products, productsLoading, productsError, reloadCatalog } = useCatalog();
  const savedProducts = products.filter((product) => favorites.includes(product.id));

  return <div className="paper-shell">
    <SiteHeader />
    <main className="favorites-main">
      <section className="favorites-header">
        <div>
          <p className="eyebrow dark"><span /> Arquivo pessoal</p>
          <h1>As peças que <em>te ficaram no olho.</em></h1>
        </div>
        <Link href="/shop" className="button button-dark">Explorar coleção <ArrowRight size={17} /></Link>
      </section>

      {productsError && products.length === 0 ? (
        <section className="favorites-empty">
          <Heart size={30} />
          <h2>Não foi possível carregar o arquivo.</h2>
          <p>A coleção está temporariamente indisponível. Tenta novamente dentro de momentos.</p>
          <button type="button" className="button button-dark" onClick={() => void reloadCatalog()}>Tentar novamente</button>
        </section>
      ) : productsLoading && products.length === 0 ? (
        <section className="favorites-empty">
          <p>A carregar o arquivo…</p>
        </section>
      ) : savedProducts.length === 0 ? (
        <section className="favorites-empty">
          <Heart size={30} />
          <h2>Ainda não guardaste nenhuma peça.</h2>
          <p>Quando encontrares uma peça que te acompanha, guarda-a aqui e volta mais tarde para continuar a seleção.</p>
          <Link href="/shop" className="button button-dark">Ver a coleção <ArrowRight size={17} /></Link>
        </section>
      ) : (
        <section className="favorites-grid">
          {savedProducts.map((product) => {
            const saved = isFavorite(product.id);
            return <article key={product.id} className="favorites-card">
              <button type="button" className="favorites-image" aria-label={`Ver ${product.name}`}>
                <RemoteImage src={product.image} alt={product.name} />
                <span>{product.category}</span>
              </button>
              <div className="favorites-body">
                <div>
                  <p>{product.tag}</p>
                  <h2>{product.name}</h2>
                  <strong>{formatKz(product.price)}</strong>
                </div>
                <div className="favorites-actions">
                  <button type="button" className={saved ? "favorites-fav active" : "favorites-fav"} onClick={() => toggleFavorite(product.id)} aria-label={`${saved ? "Remover" : "Guardar"} ${product.name}`}>
                    <Heart size={17} fill={saved ? "currentColor" : "none"} />
                  </button>
                  <button type="button" className="button button-dark" onClick={() => addToCart(product)}>
                    <ShoppingBag size={16} /> Adicionar
                  </button>
                  <button type="button" className="favorites-remove" onClick={() => toggleFavorite(product.id)}>
                    <Trash2 size={15} /> Remover
                  </button>
                </div>
              </div>
            </article>;
          })}
        </section>
      )}
    </main>
  </div>;
}
