/** AODA Editorial Matéria Viva — estúdio de catálogo, reservado a perfis administradores. */
import { BarChart3, Box, ChevronRight, LayoutDashboard, LockKeyhole, RefreshCw, ScrollText, Settings, Shapes, ShieldCheck, ShieldOff, ShoppingBag, UsersRound } from "lucide-react";
import { useState } from "react";
import { Link, Redirect, useLocation } from "wouter";
import { useAuth } from "@/_core/hooks/useAuth";
import { useSession } from "@/contexts/SessionContext";
import { aodaAsset } from "@/lib/assets";
import { loginPathFor } from "@/lib/authRedirect";
import { toast } from "sonner";
import { MfaChallenge } from "@/components/admin/MfaChallenge";
import Dashboard from "./admin/Dashboard";
import Products from "./admin/Products";
import Categories from "./admin/Categories";
import Orders from "./admin/Orders";
import Operations from "./admin/Operations";
import Customers from "./admin/Customers";
import Audit from "./admin/Audit";
import StoreSettingsPanel from "./admin/StoreSettingsPanel";
import type { OrderStatus } from "./admin/types";

const nav = [
  [LayoutDashboard, "Visão geral"],
  [Box, "Produtos"],
  [Shapes, "Categorias"],
  [ShoppingBag, "Encomendas"],
  [BarChart3, "Operações"],
  [UsersRound, "Clientes"],
  [ScrollText, "Auditoria"],
  [Settings, "Definições"],
] as const;

const TABS = nav.map(([, label]) => label) as string[];

export default function Admin() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const { mfa, refreshMfa, roleReady, roleError, refreshProfile } = useSession();

  if (loading || !roleReady) return <AdminAccess title="A preparar o estúdio." message="Estamos a confirmar o teu perfil AODA." onLogout={logout} />;
  if (!isAuthenticated) return <Redirect to={loginPathFor("/admin")} />;
  if (roleError) return <AdminAccess title="Não foi possível confirmar a tua permissão." message="O serviço de perfis não respondeu. Tenta novamente antes de aceder ao estúdio." onLogout={logout} onRetry={refreshProfile} />;
  if (user?.role !== "admin") return <AdminAccess title="Este é um perfil Cliente." message="O teu perfil pode guardar peças e comprar. A gestão do catálogo está reservada ao administrador." onLogout={logout} />;
  if (mfa.required) return <MfaChallenge onVerified={refreshMfa} />;
  return <AdminWorkspace logout={logout} adminName={user.name} adminEmail={user.email ?? ""} mfaEnrolled={mfa.enrolled} onRefresh={refreshProfile} />;
}

function AdminAccess({ title, message, onLogout, onRetry }: { title: string; message: string; onLogout: () => Promise<void>; onRetry?: () => void }) {
  return (
    <div className="admin-access">
      <div>
        <LockKeyhole size={30} />
        <p className="eyebrow dark"><span /> AODA / acesso protegido</p>
        <h1>{title}</h1>
        <p>{message}</p>
        <p style={{ marginTop: "0.5rem", opacity: 0.8 }}>
          O acesso de gestão é atribuído no Supabase através do perfil em <strong>public.profiles</strong>, com <strong>role = 'admin'</strong>. Se a tua conta ainda não tiver essa role, o estúdio continua bloqueado até ser promovida.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {onRetry && <button type="button" className="button button-dark" onClick={onRetry}><RefreshCw size={17} /> Tentar novamente</button>}
          <Link href="/account" className="button button-dark">Ir para a minha conta <ChevronRight size={17} /></Link>
          <button type="button" className="button button-ghost" onClick={() => { void onLogout().finally(() => { window.location.href = "/login"; }); }}>Sair</button>
          <Link href="/shop" className="text-link">Explorar a coleção</Link>
        </div>
      </div>
    </div>
  );
}

function AdminWorkspace({ logout, adminName, adminEmail, mfaEnrolled, onRefresh }: { logout: () => Promise<void>; adminName: string; adminEmail: string; mfaEnrolled: boolean; onRefresh: () => void }) {
  const [location, setLocation] = useLocation();
  const requestedTab = new URLSearchParams(location.split("?")[1] ?? "").get("tab");
  const tab = TABS.includes(requestedTab ?? "") ? requestedTab! : TABS[0];
  const [orderFilter, setOrderFilter] = useState<{ search: string; status: OrderStatus | null }>({ search: "", status: null });
  const [newProductSignal, setNewProductSignal] = useState(0);

  const setTab = (label: string) => setLocation(`/admin?tab=${encodeURIComponent(label)}`);

  const handleLogout = async () => {
    try {
      await logout();
      window.location.href = "/login";
    } catch {
      toast.error("Não foi possível sair da conta.");
    }
  };

  const openOrders = (search: string, status: OrderStatus | null = null) => {
    setOrderFilter({ search, status });
    setTab("Encomendas");
  };

  const startNewProduct = () => {
    setTab("Produtos");
    setNewProductSignal((current) => current + 1);
  };

  return (
    <div className="admin-shell">
      <aside className="admin-sidebar">
        <div className="admin-logo"><img src={aodaAsset("favicon")} alt="" /> <span>AODA<br /><em>Estúdio</em></span></div>
        <p className="admin-caption">Gestão de coleção</p>
        <nav aria-label="Navegação do estúdio">
          {nav.map(([Icon, label]) => (
            <button key={label} type="button" onClick={() => setTab(label)} className={tab === label ? "active" : ""} aria-current={tab === label ? "page" : undefined}><Icon size={18} />{label}</button>
          ))}
        </nav>
        <Link href="/shop" className="text-link">← Voltar à loja</Link>
        <div className="admin-owner"><div>{adminName.slice(0, 2).toUpperCase()}</div><span>{adminName}<small>{adminEmail || "Gestão autorizada"}</small></span></div>
      </aside>
      <main className="admin-main">
        <header className="admin-top">
          <div><p className="eyebrow dark"><span /> Estúdio AODA / administrador</p><h1>{tab}</h1></div>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span className={`admin-badge ${mfaEnrolled ? "success" : "muted"}`} title={mfaEnrolled ? "Autenticação em dois passos ativa" : "Autenticação em dois passos não configurada"}>
              {mfaEnrolled ? <ShieldCheck size={13} /> : <ShieldOff size={13} />}
              {mfaEnrolled ? "2FA ativo" : "2FA por ativar"}
            </span>
            <button type="button" className="button button-ghost" onClick={onRefresh} aria-label="Atualizar permissões da conta"><RefreshCw size={16} /></button>
            <button type="button" className="button button-dark" onClick={() => setTab("Operações")}><BarChart3 size={17} /> Painel operacional</button>
            <button type="button" className="button button-dark" onClick={startNewProduct}><Box size={17} /> Nova peça</button>
            <button type="button" className="button button-ghost" onClick={handleLogout}>Sair</button>
          </div>
        </header>
        {tab === "Visão geral" ? <Dashboard onNavigate={setTab} onOpenOrders={openOrders} /> :
          tab === "Produtos" ? <Products newSignal={newProductSignal} /> :
          tab === "Categorias" ? <Categories /> :
          tab === "Encomendas" ? <Orders initialSearch={orderFilter.search} initialStatus={orderFilter.status} onSearchChange={(value) => setOrderFilter((current) => ({ ...current, search: value }))} onStatusChange={(value) => setOrderFilter((current) => ({ ...current, status: value }))} /> :
          tab === "Operações" ? <Operations onNavigate={setTab} onOpenOrders={openOrders} /> :
          tab === "Clientes" ? <Customers onViewOrders={openOrders} /> :
          tab === "Auditoria" ? <Audit /> :
          <StoreSettingsPanel />}
      </main>
    </div>
  );
}
