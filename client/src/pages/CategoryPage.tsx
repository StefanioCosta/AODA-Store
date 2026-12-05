/** AODA Editorial Matéria Viva — página dedicada para coleções filtradas por categoria. */
import { ArrowUpRight, Heart, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { RemoteImage } from "@/components/RemoteImage";
import { useCatalog } from "@/contexts/CatalogContext";
import { useStore } from "@/contexts/StoreContext";
import { formatKz, type Product, type ProductCategory } from "@/data/catalog";
import { buildOrganizationSchema, getPageMeta, SeoMeta } from "@/lib/seo";

export function CategoryPage({ category }: { category: "Casacos" | "Objetos" }) {
  const { products, productsLoading, productsError, reloadCatalog } = useCatalog();
  const catalogLoading = productsLoading && products.length === 0;
  const catalogUnavailable = productsError && products.length === 0;
  const { favorites, isFavorite, toggleFavorite, addToCart } = useStore();
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Product | null>(null);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = product.category === category;
      const matchesSearch = !term || `${product.name} ${product.category} ${product.tag} ${product.description}`.toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [products, category, search]);

  const meta = getPageMeta({
    title: `${category} | AODA`,
    description: category === "Casacos"
      ? "Casacos AODA com presença, volume e silhueta contemporânea para vestir o teu dia."
      : "Objetos e acessórios AODA para habitar o espaço com presença, memória e design editorial.",
    canonical: `https://www.aoda-store.com/${category.toLowerCase()}`,
    image: category === "Casacos" ? "https://www.aoda-store.com/og-image.jpg" : "https://www.aoda-store.com/og-image.jpg",
  });

  return <>
    <SeoMeta
      title={meta.title}
      description={meta.description}
      canonical={meta.canonical}
      image={meta.image}
      schema={buildOrganizationSchema()}
    />
    <div className="paper-shell">
    <SiteHeader />
    <main className="shop-main">
      <section className="shop-intro">
        <p className="eyebrow dark"><span /> AODA / {category}</p>
        <h1>{category === "Casacos" ? "Casacos para" : "Objetos para"}<br /><em>{category === "Casacos" ? "construir silhueta." : "habitar o espaço."}</em></h1>
        <p>{category === "Casacos" ? "Peças de volume, textura e presença, pensadas para acompanhar o corpo em movimento." : "Peças de uso diário e objeto de memória, pensadas para habitar a casa, o gesto e a rotina."}</p>
      </section>

      <section className="shop-tools">
        <div className="filter-tabs" aria-label="Filtrar por categoria">
          <button className="chosen" type="button">{category}</button>
          <Link href="/shop" className="filter-link">Ver coleção completa</Link>
        </div>
        <label className="search-field" htmlFor="category-search">
          <Search size={17} />
          <input id="category-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Procurar nesta categoria" />
          {search && <button type="button" className="search-clear" aria-label="Limpar pesquisa" onClick={() => setSearch("")}><X size={15} /></button>}
        </label>
      </section>

      <div className="shop-status">
        <span><SlidersHorizontal size={16} /> {shown.length} {shown.length === 1 ? "peça encontrada" : "peças encontradas"}</span>
        <span>{search ? `Resultados para “${search}”` : category === "Casacos" ? "Silhuetas e sobreposições" : "Acessórios e objetos de casa"}</span>
      </div>

      {catalogLoading ? <div className="empty-state"><p>A carregar a coleção…</p></div> : catalogUnavailable ? <div className="empty-state"><p>Não foi possível carregar a coleção agora.</p><button type="button" onClick={() => void reloadCatalog()}>Tentar novamente</button></div> : <>
      <section className="shop-grid">
        {shown.map((product, index) => (
          <Fragment key={product.id}>
            <article className={`catalog-card catalog-card-${(index % 5) + 1}`}>
              <button className="catalog-image" type="button" onClick={() => setSelected(product)}>
                <RemoteImage src={product.image} alt={product.name} />
                <span>{product.tag}</span>
                <ArrowUpRight />
              </button>
              <button className={`catalog-favorite ${isFavorite(product.id) ? "is-saved" : ""}`} type="button" onClick={() => toggleFavorite(product.id)} aria-label={`${isFavorite(product.id) ? "Remover" : "Guardar"} ${product.name}`} aria-pressed={isFavorite(product.id)}>
                <Heart size={17} fill={isFavorite(product.id) ? "currentColor" : "none"} />
              </button>
              <div className="catalog-info">
                <div>
                  <p>{product.category}</p>
                  <h2>{product.name}</h2>
                  <strong>{formatKz(product.price)}</strong>
                  {product.oldPrice && <del>{formatKz(product.oldPrice)}</del>}
                </div>
                {product.price > 0 ? <button type="button" onClick={() => setSelected(product)} className="mini-add" aria-label={`Escolher cor e tamanho de ${product.name}`}><Plus size={18} /></button> : <button type="button" className="mini-add consult" onClick={() => setSelected(product)} aria-label={`Consultar ${product.name}`}>?</button>}
              </div>
            </article>
            {index === 2 && <aside className="catalog-archive-marker"><span>03 / seleção contínua</span><strong>{category === "Casacos" ? "O casaco dá" : "O objeto dá"}<br /><em>{category === "Casacos" ? "forma ao gesto." : "presença ao espaço."}</em></strong><p>{category === "Casacos" ? "Entre volume e arquitetura, cada casaco recorta a presença do corpo." : "Entre uso e memória, cada peça transforma o espaço que habita."}</p></aside>}
          </Fragment>
        ))}
      </section>

      {shown.length === 0 && <div className="empty-state"><p>Nenhuma peça encontrada nesta categoria.</p><button type="button" onClick={() => setSearch("")}>Ver todas</button></div>}
      </>}
    </main>

    {selected && <CategoryDialog product={selected} onClose={() => setSelected(null)} favorites={favorites} isFavorite={isFavorite} toggleFavorite={toggleFavorite} addToCart={addToCart} />}
  </div>
  </>;
}

function CategoryDialog({ product, onClose, favorites, isFavorite, toggleFavorite, addToCart }: { product: Product; onClose: () => void; favorites: string[]; isFavorite: (id: string) => boolean; toggleFavorite: (id: string) => void; addToCart: (product: Product, size?: string, color?: string) => void; }) {
  const [size, setSize] = useState(product.sizes[0] ?? "Único");
  const [color, setColor] = useState(product.colors[0] ?? "AODA");
  const views = product.gallery?.length ? product.gallery : [product.image];
  const [activeImage, setActiveImage] = useState(views[0]);
  const saved = isFavorite(product.id);
  const stock = product.stock ?? 0;
  const canOrder = product.price > 0 && stock > 0;

  return <div className="product-dialog-backdrop" role="presentation" onMouseDown={onClose}><section className="product-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onMouseDown={(event) => event.stopPropagation()}><button className="dialog-close" type="button" onClick={onClose} aria-label="Fechar detalhe"><X size={21} /></button><div className="dialog-image"><RemoteImage src={activeImage} alt={`${product.name}, vista selecionada`} /><span>{product.tag}</span>{views.length > 1 && <div className="dialog-gallery" aria-label="Vistas do produto">{views.map((image, index) => <button key={image} type="button" onClick={() => setActiveImage(image)} className={activeImage === image ? "selected" : ""} aria-label={`Ver imagem ${index + 1} de ${product.name}`}><RemoteImage src={image} alt="" /></button>)}</div>}</div><div className="dialog-content"><div className="dialog-heading"><div><p className="eyebrow dark"><span /> {product.category}</p><h2 id="dialog-title">{product.name}</h2></div><button className={`dialog-favorite ${saved ? "is-saved" : ""}`} type="button" onClick={() => toggleFavorite(product.id)} aria-label={`${saved ? "Remover dos favoritos" : "Guardar nos favoritos"} ${product.name}`}><Heart size={19} fill={saved ? "currentColor" : "none"} /></button></div><p className="dialog-price">{formatKz(product.price)}</p><p className="dialog-description">{product.description}</p><div className="option-block"><span>Cor selecionada</span><div className="choice-row">{product.colors.map((item) => <button key={item} type="button" className={color === item ? "selected" : ""} aria-pressed={color === item} onClick={() => setColor(item)}>{item}</button>)}</div></div><div className="option-block"><span>Tamanho selecionado</span><div className="choice-row">{product.sizes.map((item) => <button key={item} type="button" className={size === item ? "selected" : ""} aria-pressed={size === item} onClick={() => setSize(item)}>{item}</button>)}</div></div>{canOrder ? <button className="button button-dark full" type="button" onClick={() => { addToCart(product, size, color); onClose(); }}>Adicionar {color} · {size} <Plus size={17} /></button> : product.price > 0 ? <button className="button button-dark full" type="button" disabled>Temporariamente esgotado</button> : <Link href="/contact" className="button button-dark full" onClick={onClose}>Pedir disponibilidade <ArrowUpRight size={17} /></Link>}<p className="dialog-note">A variante escolhida acompanha a encomenda. Stock global disponível: {stock} un.</p></div></section></div>;
}
