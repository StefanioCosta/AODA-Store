/** AODA Editorial Matéria Viva — catálogo pesquisável, guardável e aberto a várias categorias. */
import { ArrowUpRight, Heart, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Link, useSearch } from "wouter";
import { formatKz, type Product, type ProductCategory } from "@/data/catalog";
import { SiteHeader } from "@/components/SiteHeader";
import { useStore } from "@/contexts/StoreContext";
import { useCatalog } from "@/contexts/CatalogContext";
import { aodaAsset } from "@/lib/assets";
import { RemoteImage } from "@/components/RemoteImage";
import { buildOrganizationSchema, buildProductSchema, getPageMeta, SeoMeta } from "@/lib/seo";

export default function Shop() {
  const queryString = useSearch();
  const { favorites, isFavorite, toggleFavorite } = useStore();
  const { products, categories, productsLoading, productsError, reloadCatalog } = useCatalog();
  const catalogLoading = productsLoading && products.length === 0;
  const catalogUnavailable = productsError && products.length === 0;
  const params = new URLSearchParams(queryString);
  const queryCategory = params.get("category") as ProductCategory | null;
  const focusProductId = params.get("focus");
  const focusProduct = products.find((product) => product.id === focusProductId) ?? null;
  const [category, setCategory] = useState<ProductCategory | "Tudo">(queryCategory || "Tudo");
  const [search, setSearch] = useState("");
  const [savedOnly, setSavedOnly] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);
  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = category === "Tudo" || product.category === category;
      const matchesSearch = !term || `${product.name} ${product.category} ${product.tag} ${product.description}`.toLowerCase().includes(term);
      return matchesCategory && matchesSearch && (!savedOnly || favorites.includes(product.id));
    });
  }, [products, category, search, savedOnly, favorites]);

  const meta = focusProduct
    ? getPageMeta({
        title: `${focusProduct.name} | AODA`,
        description: focusProduct.description,
        canonical: `https://www.aoda-store.com/shop?focus=${encodeURIComponent(focusProduct.id)}`,
        image: focusProduct.image,
      })
    : getPageMeta({
        title: "Loja | AODA",
        description: "Descobre a coleção AODA com t-shirts, casacos, acessórios e objetos de identidade contemporânea.",
        canonical: "https://www.aoda-store.com/shop",
        image: "https://www.aoda-store.com/og-image.jpg",
      });

  return <>
    <SeoMeta
      title={meta.title}
      description={meta.description}
      canonical={meta.canonical}
      image={meta.image}
      schema={focusProduct ? buildProductSchema({
        name: focusProduct.name,
        description: focusProduct.description,
        image: focusProduct.image,
        category: focusProduct.category,
        price: focusProduct.price,
        url: meta.canonical,
        sku: focusProduct.id,
        stock: focusProduct.stock,
      }) : buildOrganizationSchema()}
    />
    <div className="paper-shell">
    <SiteHeader />
    <main className="shop-main">
      <section className="shop-intro"><p className="eyebrow dark"><span /> AODA / Coleção aberta</p><h1>Escolhe o que<br /><em>te acompanha.</em></h1><p>Roupa, casacos, acessórios, objetos e edições especiais. O estúdio não trabalha com uma categoria fechada.</p></section>
      <section className="shop-tools">
        <div className="filter-tabs" aria-label="Filtrar por categoria">
          <button type="button" className={category === "Tudo" && !savedOnly ? "chosen" : ""} onClick={() => { setCategory("Tudo"); setSavedOnly(false); }}>Tudo</button>
          {categories.map((item) => (
            <button key={item.name} type="button" className={category === item.name && !savedOnly ? "chosen" : ""} onClick={() => { setCategory(item.name); setSavedOnly(false); }}>{item.name}</button>
          ))}
          <button type="button" className={savedOnly ? "chosen saved-filter" : "saved-filter"} onClick={() => setSavedOnly((current) => !current)} aria-pressed={savedOnly}>
            <Heart size={14} fill={savedOnly ? "currentColor" : "none"} /> Guardadas {favorites.length > 0 && <span>{favorites.length}</span>}
          </button>
        </div>
        <label className="search-field" htmlFor="catalog-search"><Search size={17} /><input id="catalog-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Procurar por peça, cor ou coleção" />{search && <button type="button" className="search-clear" aria-label="Limpar pesquisa" onClick={() => setSearch("")}><X size={15} /></button>}</label>
      </section>
      <div className="shop-status"><span><SlidersHorizontal size={16} /> {shown.length} {shown.length === 1 ? "peça encontrada" : "peças encontradas"}</span><span>{savedOnly ? "Arquivo pessoal · peças guardadas" : search ? `Resultados para “${search}”` : "Preço em Kz · variantes no detalhe"}</span></div>
      <section className="shop-editorial-break"><div className="shop-editorial-copy"><p className="eyebrow light"><span /> Arquivo em movimento · 02</p><h2>Não procuramos<br /><em>preencher cabides.</em></h2><p>Cada seleção abre uma conversa entre roupa, corpo, objeto e memória. Explora o catálogo como se fosse um lookbook aberto no estúdio.</p><button type="button" onClick={() => { setCategory("Edições"); setSavedOnly(false); }} className="text-link light">Ver edições especiais <ArrowUpRight size={17} /></button></div><div className="shop-editorial-image"><RemoteImage src={aodaAsset("heroUrban")} alt="Arquivo urbano AODA" /><span>Arquivo AODA / Luanda</span></div></section>
      {catalogLoading ? <div className="empty-state"><p>A carregar a coleção…</p></div> : catalogUnavailable ? <div className="empty-state"><p>Não foi possível carregar a coleção agora.</p><button type="button" onClick={() => void reloadCatalog()}>Tentar novamente</button></div> : <>
      <section className="shop-grid">{shown.map((product, index) => <Fragment key={product.id}><article className={`catalog-card catalog-card-${(index % 5) + 1}`}><button type="button" className="catalog-image" onClick={() => setSelected(product)}><RemoteImage src={product.image} alt={product.name} /><span>{product.tag}</span><ArrowUpRight /></button><button type="button" className={`catalog-favorite ${isFavorite(product.id) ? "is-saved" : ""}`} onClick={() => toggleFavorite(product.id)} aria-label={`${isFavorite(product.id) ? "Remover" : "Guardar"} ${product.name}`} aria-pressed={isFavorite(product.id)}><Heart size={17} fill={isFavorite(product.id) ? "currentColor" : "none"} /></button><div className="catalog-info"><div><p>{product.category}</p><h2>{product.name}</h2><strong>{formatKz(product.price)}</strong>{product.oldPrice && <del>{formatKz(product.oldPrice)}</del>}</div>{product.price > 0 ? <button type="button" onClick={() => setSelected(product)} className="mini-add" aria-label={`Escolher cor e tamanho de ${product.name}`}><Plus size={18} /></button> : <button type="button" className="mini-add consult" onClick={() => setSelected(product)} aria-label={`Consultar ${product.name}`}>?</button>}</div></article>{index === 2 && <aside className="catalog-archive-marker"><span>03 / seleção contínua</span><strong>As peças não<br /><em>chegam sozinhas.</em></strong><p>Entre arquivo, matéria e gesto, a coleção continua a abrir caminhos.</p></aside>}</Fragment>)}</section>
      {shown.length === 0 && <div className="empty-state"><p>{savedOnly ? "Ainda não guardaste nenhuma peça." : "Nenhuma peça encontrada nesta pesquisa."}</p><button type="button" onClick={() => { setSearch(""); setCategory("Tudo"); setSavedOnly(false); }}>Ver a coleção completa</button></div>}
      </>}
    </main>
    {selected && <ProductDialog product={selected} onClose={() => setSelected(null)} />}
  </div>
  </>;
}

function ProductDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const { addToCart, isFavorite, toggleFavorite } = useStore();
  const [size, setSize] = useState(product.sizes[0]);
  const [color, setColor] = useState(product.colors[0]);
  const views = product.gallery?.length ? product.gallery : [product.image];
  const [activeImage, setActiveImage] = useState(views[0]);
  const saved = isFavorite(product.id);
  const stock = product.stock ?? 0;
  const canOrder = product.price > 0 && stock > 0;
  return <div className="product-dialog-backdrop" role="presentation" onMouseDown={onClose}><section className="product-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onMouseDown={(event) => event.stopPropagation()}><button type="button" className="dialog-close" onClick={onClose} aria-label="Fechar detalhe"><X size={21} /></button><div className="dialog-image"><RemoteImage src={activeImage} alt={`${product.name}, vista selecionada`} /><span>{product.tag}</span>{views.length > 1 && <div className="dialog-gallery" aria-label="Vistas do produto">{views.map((image, index) => <button key={image} type="button" onClick={() => setActiveImage(image)} className={activeImage === image ? "selected" : ""} aria-label={`Ver imagem ${index + 1} de ${product.name}`}><RemoteImage src={image} alt="" /></button>)}</div>}</div><div className="dialog-content"><div className="dialog-heading"><div><p className="eyebrow dark"><span /> {product.category}</p><h2 id="dialog-title">{product.name}</h2></div><button type="button" className={`dialog-favorite ${saved ? "is-saved" : ""}`} onClick={() => toggleFavorite(product.id)} aria-label={`${saved ? "Remover dos favoritos" : "Guardar nos favoritos"} ${product.name}`}><Heart size={19} fill={saved ? "currentColor" : "none"} /></button></div><p className="dialog-price">{formatKz(product.price)}</p><p className="dialog-description">{product.description}</p><div className="option-block"><span>Cor selecionada</span><div className="choice-row">{product.colors.map((item) => <button key={item} type="button" className={color === item ? "selected" : ""} aria-pressed={color === item} onClick={() => setColor(item)}>{item}</button>)}</div></div><div className="option-block"><span>Tamanho selecionado</span><div className="choice-row">{product.sizes.map((item) => <button key={item} type="button" className={size === item ? "selected" : ""} aria-pressed={size === item} onClick={() => setSize(item)}>{item}</button>)}</div></div>{canOrder ? <button type="button" className="button button-dark full" onClick={() => { addToCart(product, size, color); onClose(); }}>Adicionar {color} · {size} <Plus size={17} /></button> : product.price > 0 ? <button type="button" className="button button-dark full" disabled>Temporariamente esgotado</button> : <Link href="/contact" className="button button-dark full" onClick={onClose}>Pedir disponibilidade <ArrowUpRight size={17} /></Link>}<p className="dialog-note">A variante escolhida acompanha a encomenda. Stock global disponível: {stock} un.</p></div></section></div>;
}
