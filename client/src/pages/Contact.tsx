/** AODA Editorial Matéria Viva — contacto público com canais diretos, redes e a linguagem de comunidade fornecida pela marca. */
import { ArrowUpRight, Facebook, Instagram, Mail, MessageCircle, Phone } from "lucide-react";
import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { aodaAsset } from "@/lib/assets";
import { buildOrganizationSchema, SeoMeta } from "@/lib/seo";

const facebookUrl = "https://web.facebook.com/profile.php?id=61571257089588";
const instagramUrl = "https://www.instagram.com/aoda.g/";

export default function Contact() {
  return <>
    <SeoMeta
      title="Contacto | AODA"
      description="Fale com a AODA por WhatsApp, e-mail ou redes sociais para encomendas, colaboração ou conhecer a coleção."
      canonical="https://www.aoda-store.com/contact"
      image="https://www.aoda-store.com/og-image.jpg"
      schema={buildOrganizationSchema()}
    />
    <div className="paper-shell"><SiteHeader /><main className="contact-main"><section className="contact-lead"><div><p className="eyebrow dark"><span /> AODA / Comunidade</p><h1>Mais que uma marca,<br /><em>um movimento.</em></h1><p>AODA nasce para estar perto de quem escolhe vestir, partilhar e construir identidade. Mais que seguidores, somos uma comunidade.</p><a className="button button-teal" href="https://wa.me/244956308694" target="_blank" rel="noopener noreferrer">Falar no WhatsApp <MessageCircle size={17} /></a></div><figure><img src={aodaAsset("tshirtDuo")} alt="Peças da coleção AODA em preto, branco e verde" /><figcaption>Arquivo de coleção / AODA</figcaption></figure></section><section className="contact-grid"><article className="contact-manifest"><p className="eyebrow light"><span /> Identidade AODA</p><h2>Mais que uma marca,<br />um <em>movimento.</em></h2><p>Mais que seguidores, uma comunidade. Somos AODA — uma casa aberta a novas peças, novos corpos e novas ideias.</p><Link href="/shop" className="text-link light">Ver a coleção <ArrowUpRight size={17} /></Link></article><article className="contact-channels"><p className="eyebrow dark"><span /> Contactos</p><h2>Fica por perto.</h2><a href="tel:+244956308694"><Phone size={18} /><span><small>Telefone</small><strong>956 308 694</strong></span></a><a href="mailto:aoda.g@outlook.pt"><Mail size={18} /><span><small>E-mail comercial</small><strong>aoda.g@outlook.pt</strong></span></a><a href="mailto:aoda.world@gmail.com"><Mail size={18} /><span><small>E-mail geral</small><strong>aoda.world@gmail.com</strong></span></a><div className="contact-social"><a href={instagramUrl} target="_blank" rel="noopener noreferrer"><Instagram size={17} /> Instagram <ArrowUpRight size={15} /></a><a href={facebookUrl} target="_blank" rel="noopener noreferrer"><Facebook size={17} /> Facebook <ArrowUpRight size={15} /></a></div></article></section></main></div>
  </>;
}
