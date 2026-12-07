/** AODA Editorial Matéria Viva — router principal e rotas de compra, conta e estúdio. */
import { useEffect } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import ErrorBoundary from "./components/ErrorBoundary";
import { StoreProvider } from "./contexts/StoreContext";
import { CatalogProvider } from "./contexts/CatalogContext";
import { SessionProvider } from "./contexts/SessionContext";
import { Route, Switch } from "wouter";
import Home from "./pages/Home";
import Shop from "./pages/Shop";
import Favorites from "./pages/Favorites";
import { CategoryPage } from "./pages/CategoryPage";
import Auth from "./pages/Auth";
import Cart from "./pages/Cart";
import Account from "./pages/Account";
import Admin from "./pages/Admin";
import Checkout from "./pages/Checkout";
import Contact from "./pages/Contact";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Privacy from "./pages/Privacy";
import Terms from "./pages/Terms";
import NotFound from "./pages/NotFound";
import { aodaAsset } from "@/lib/assets";
import { buildOrganizationSchema, SeoMeta } from "@/lib/seo";

function AnalyticsScript() {
  useEffect(() => {
    const endpoint = import.meta.env.VITE_ANALYTICS_ENDPOINT;
    const websiteId = import.meta.env.VITE_ANALYTICS_WEBSITE_ID;
    if (endpoint && websiteId) {
      const script = document.createElement("script");
      script.defer = true;
      script.src = `${endpoint.replace(/\/$/, "")}/umami`;
      script.setAttribute("data-website-id", websiteId);
      document.head.appendChild(script);
      return () => {
        script.remove();
      };
    }
  }, []);
  return null;
}

function Story() { return <>
  <SeoMeta title="A nossa história | AODA" description="AODA é uma casa de moda e objetos pensada para acompanhar identidade, memória e presença em Luanda." canonical="https://www.aoda-store.com/story" image="https://www.aoda-store.com/og-image.jpg" schema={buildOrganizationSchema()} />
  <div className="story-page"><div className="story-image"><img src={aodaAsset("modelLogin")} alt="Modelo AODA" /></div><div><p className="eyebrow dark"><span /> A nossa história</p><h1>AODA é matéria,<br /><em>memória e presença.</em></h1><p>Uma casa de moda e objetos construída para acompanhar tudo o que escolhes mostrar, guardar e transformar.</p></div></div>
</>; }

const CasacosRoute = () => <CategoryPage category="Casacos" />;
const ObjetosRoute = () => <CategoryPage category="Objetos" />;

export default function App() { return <ErrorBoundary><SessionProvider><CatalogProvider><StoreProvider><TooltipProvider><AnalyticsScript /><Toaster richColors position="top-right" /><Switch><Route path="/" component={Home} /><Route path="/shop" component={Shop} /><Route path="/favorites" component={Favorites} /><Route path="/Casacos" component={CasacosRoute} /><Route path="/casacos" component={CasacosRoute} /><Route path="/Objetos" component={ObjetosRoute} /><Route path="/objetos" component={ObjetosRoute} /><Route path="/login" component={Auth} /><Route path="/cart" component={Cart} /><Route path="/account" component={Account} /><Route path="/admin" component={Admin} /><Route path="/checkout" component={Checkout} /><Route path="/story" component={Story} /><Route path="/contact" component={Contact} /><Route path="/forgot-password" component={ForgotPassword} /><Route path="/reset-password" component={ResetPassword} /><Route path="/privacidade" component={Privacy} /><Route path="/termos" component={Terms} /><Route component={NotFound} /></Switch></TooltipProvider></StoreProvider></CatalogProvider></SessionProvider></ErrorBoundary>; }
