/** AODA Editorial Matéria Viva — página inicial assimétrica, fotográfica e aberta a várias categorias. */
import { ArrowDownRight, ArrowRight, ArrowUpRight, Facebook, Instagram } from "lucide-react";
import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { formatKz } from "@/data/catalog";
import { SiteHeader } from "@/components/SiteHeader";
import { useStore } from "@/contexts/StoreContext";
import { useCatalog } from "@/contexts/CatalogContext";
import { aodaAsset } from "@/lib/assets";
import { RemoteImage } from "@/components/RemoteImage";
import { buildOrganizationSchema, SeoMeta } from "@/lib/seo";

export default function Home() {
  const { addToCart } = useStore();
  const { products, categories, productsLoading, productsError, categoriesError, reloadCatalog } = useCatalog();
  const [newsletterEmail, setNewsletterEmail] = useState("");

  const handleNewsletter = (event: React.FormEvent) => {
    event.preventDefault();
    if (newsletterEmail.trim()) {
      toast.success("Obrigado por te juntares à comunidade AODA.");
      setNewsletterEmail("");
    }
  };

  return <>
    <SeoMeta
      title="AODA — Matéria Viva"
      description="AODA é moda, casacos, acessórios e objetos com presença. Explora a coleção editorial da marca em Luanda."
      canonical="https://www.aoda-store.com/"
      image="https://www.aoda-store.com/og-image.jpg"
      schema={buildOrganizationSchema()}
    />
    <div className="site-shell">
    <section className="home-hero">
      <SiteHeader dark />
      <div className="hero-copy">
        <p className="eyebrow"><span /> Coleção em movimento · 01</p>
        <h1>A tua presença<br /><em>não cabe</em> numa categoria.</h1>
        <p className="hero-intro">T-shirts, casacos, acessórios e objetos de uma casa que veste identidade — do corpo à parede.</p>
        <div className="hero-buttons"><Link href="/shop" className="button button-teal">Explorar a coleção <ArrowRight size={17} /></Link><Link href="/story" className="text-link light">Conhecer AODA <ArrowDownRight size={18} /></Link></div>
      </div>
      <div className="hero-seal" aria-hidden="true"><img src={aodaAsset("favicon")} alt="" /><div><span>Feito para marcar</span><strong>o teu movimento.</strong></div></div>
      <div className="hero-image-frame"><RemoteImage src={aodaAsset("heroStillLife")} alt="Peças AODA dispostas como uma coleção editorial" /><div className="hero-image-note">Matéria viva<br />desde Luanda</div></div>
      <div className="hero-index">AODA<span>01</span></div>
    </section>

    <section className="manifesto-section">
      <div className="section-number">01 — Manifesto</div>
      <div className="manifesto-copy"><p className="eyebrow dark"><span /> Mais do que roupa</p><h2>Uma peça AODA não termina no cabide.</h2><p>É um gesto de design com memória, feito para acompanhar o teu ritmo. Aqui, cada categoria existe para alargar a forma como te expressas.</p><Link href="/shop" className="text-link">Ver todas as possibilidades <ArrowRight size={18} /></Link></div>
      <div className="manifesto-art"><RemoteImage src={aodaAsset("characterLogin")} alt="Personagem têxtil preto AODA" /><span>Objeto de coleção</span></div>
    </section>

    <section className="category-section">
      <div className="section-heading"><div><p className="eyebrow dark"><span /> Escolhe o teu gesto</p><h2>Não há uma única<br /><em>forma de vestir AODA.</em></h2></div><Link href="/shop" className="text-link">Abrir catálogo <ArrowRight size={18} /></Link></div>
      {categoriesError && categories.length === 0 ? <div className="empty-state"><p>Não foi possível carregar as categorias agora.</p><button type="button" onClick={() => void reloadCatalog()}>Tentar novamente</button></div> : <div className="category-rail">{categories.map((category, index) => <Link key={category.name} href={`/shop?category=${encodeURIComponent(category.name)}`} className={`category-card category-card-${index + 1}`}><RemoteImage src={category.image} alt="" /><div className="category-overlay" /><span className="category-no">0{index + 1}</span><div><h3>{category.name}</h3><p>{category.description}</p></div><ArrowUpRight aria-hidden="true" /></Link>)}</div>}
    </section>

    <section className="featured-section">
      <div className="feature-side"><p className="eyebrow light"><span /> Escolhas do estúdio</p><h2>Peças para<br /><em>começar por aqui.</em></h2><p>Uma edição curta de objetos, têxteis e silhuetas que atravessam a coleção.</p><Link href="/shop" className="button button-light">Ver todas as peças <ArrowRight size={17} /></Link></div>
      {productsError && products.length === 0 ? <div className="empty-state"><p>Não foi possível carregar as peças agora.</p><button type="button" onClick={() => void reloadCatalog()}>Tentar novamente</button></div> : productsLoading && products.length === 0 ? <div className="empty-state"><p>A carregar peças…</p></div> : <div className="feature-grid">{products.slice(0, 4).map((product) => <article className="product-card" key={product.id}><Link href={`/shop?focus=${product.id}`} className="product-photo"><RemoteImage src={product.image} alt={product.name} /><span>{product.tag}</span></Link><div className="product-meta"><div><p>{product.category}</p><h3>{product.name}</h3></div><div className="product-buy"><strong>{formatKz(product.price)}</strong><button type="button" onClick={() => addToCart(product)} aria-label={`Adicionar ${product.name} ao carrinho`}>+</button></div></div></article>)}</div>}
    </section>

    <section className="journal-band"><div><p className="eyebrow dark"><span /> Do estúdio</p><h2>Fica perto<br />do que nasce agora.</h2></div><form onSubmit={handleNewsletter}><label htmlFor="email">Recebe apenas o que vale guardar.</label><div><input id="email" type="email" value={newsletterEmail} onChange={(event) => setNewsletterEmail(event.target.value)} placeholder="o-teu-email@exemplo.com" /><button type="submit" aria-label="Subscrever"><ArrowRight size={20} /></button></div></form></section>
    <footer className="site-footer"><div className="footer-brand"><img className="brand-wordmark-image" src={aodaAsset("wordmark")} alt="AODA" /></div><p>Mais que uma marca, um movimento. Mais que seguidores, uma comunidade.</p><div className="footer-links"><Link href="/contact">Contacto</Link><Link href="/termos">Termos</Link><Link href="/privacidade">Privacidade</Link><a href="https://www.instagram.com/aoda.g/" target="_blank" rel="noopener noreferrer" aria-label="Instagram AODA"><Instagram size={16} /></a><a href="https://web.facebook.com/profile.php?id=61571257089588" target="_blank" rel="noopener noreferrer" aria-label="Facebook AODA"><Facebook size={16} /></a><Link href="/admin">Estúdio admin</Link></div></footer>
  </div>
  </>;
}
