/** AODA Editorial Matéria Viva — área de cliente com arquivo de favoritos e estado de sessão. */
import { useMemo, useState } from "react";
import { ArrowRight, Heart, Loader2, Package, Settings2, ShieldCheck } from "lucide-react";
import { Link } from "wouter";
import { SiteHeader } from "@/components/SiteHeader";
import { formatKz } from "@/data/catalog";
import { useStore } from "@/contexts/StoreContext";
import { useCatalog } from "@/contexts/CatalogContext";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { getOrderStatusLabel, getOrderStatusTone } from "@/lib/orderStatus";

const PROOF_MIMES: Record<string, "image/jpeg" | "image/png" | "image/webp" | "application/pdf"> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "application/pdf": "application/pdf",
};
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

function mimeFromFileName(name: string) {
  const ext = name.split(".").pop()?.toLowerCase();
  if (ext === "pdf") return "application/pdf";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return undefined;
}

function fileToBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result.split(",")[1] || "" : "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function Account() {
  const { favorites } = useStore();
  const { products } = useCatalog();
  const { user, profile, isAdmin, logout } = useAuth();
  const utils = trpc.useUtils();
  const { data: myOrders, isLoading: ordersLoading, isError: ordersError } = trpc.orders.mine.useQuery();
  const uploadProof = trpc.orders.uploadProof.useMutation();
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile?.name ?? "");
  const [saving, setSaving] = useState(false);
  const updateProfile = trpc.auth.updateProfile.useMutation({
    onSuccess: async () => {
      await utils.auth.me.invalidate();
      toast.success("Perfil atualizado com sucesso.");
      setIsEditing(false);
    },
    onError: (error) => {
      console.error("[Profile Update Error]", error);
      toast.error(error instanceof Error ? error.message : "Não foi possível guardar as alterações do perfil.");
    },
  });
  const saved = products.filter((product) => favorites.includes(product.id));
  const firstName = useMemo(() => profile?.name?.split(" ")[0] || user?.user_metadata?.name?.split(" ")[0] || "AODA", [profile, user]);
  const customerEmail = profile?.email || user?.email || "";

  const handleProofUpload = async (orderId: string, file: File | null) => {
    if (!file || !customerEmail) {
      toast.error("Necessitas de uma conta válida para anexar o comprovativo.");
      return;
    }
    const mime = PROOF_MIMES[file.type] ?? mimeFromFileName(file.name);
    if (!mime) {
      toast.error("O ficheiro do comprovativo tem de ser JPG, PNG, WEBP ou PDF.");
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      toast.error("O comprovativo pode ter, no máximo, 5 MB.");
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      await uploadProof.mutateAsync({ orderId, customerEmail, mimeType: mime, fileName: file.name, base64 });
      await Promise.all([utils.orders.mine.invalidate(), utils.orders.list.invalidate(), utils.orders.getProofUrl.invalidate()]);
      toast.success("Comprovativo enviado para revisão.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar o comprovativo.");
    }
  };

  const openEditor = () => {
    setDraftName(profile?.name ?? user?.user_metadata?.name ?? "");
    setIsEditing(true);
  };

  const handleSave = async () => {
    const nextName = draftName.trim();
    if (!nextName || nextName.length < 2) {
      toast.error("Escreve um nome com pelo menos 2 caracteres.");
      return;
    }

    if (!user) {
      toast.error("Precisas de iniciar sessão para guardar o perfil.");
      return;
    }

    setSaving(true);
    try {
      await updateProfile.mutateAsync({ name: nextName });
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await logout();
      window.location.href = "/login";
    } catch {
      toast.error("Não foi possível sair da conta.");
    }
  };

  return <div className="paper-shell"><SiteHeader /><main className="account-main"><section className="account-hero"><div className="account-avatar">{firstName.slice(0, 2).toUpperCase()}</div><div><p className="eyebrow dark"><span /> {isAdmin ? "Perfil administrador" : "Perfil cliente"}</p><h1>Olá, <em>{firstName}.</em></h1><p>{user ? "O teu espaço para acompanhar peças, encomendas e o que guardaste." : "Guarda peças no teu arquivo local ou entra para sincronizares a tua conta AODA."}</p></div>{user ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button type="button" className="button button-outline" onClick={openEditor}><Settings2 size={17} />Editar perfil</button><button type="button" className="button button-ghost" onClick={handleLogout}>Sair</button></div> : <Link href="/login" className="button button-outline">Entrar na conta <ArrowRight size={17} /></Link>}</section><section className="account-grid">{ordersLoading ? <article className="account-card account-orders"><p className="card-label"><Package size={16} /> Encomendas</p><h2>A carregar encomendas…</h2><p><Loader2 className="animate-spin" size={15} /> A consultar o estúdio.</p></article> : ordersError ? <article className="account-card account-orders"><p className="card-label"><Package size={16} /> Encomendas</p><h2>Não conseguimos carregar as encomendas.</h2><p>Tenta novamente dentro de instantes. Se o problema continuar, entra em contacto connosco.</p><Link href="/shop" className="text-link">Explorar a coleção <ArrowRight size={17} /></Link></article> : !myOrders?.length ? <article className="account-card account-orders"><p className="card-label"><Package size={16} /> Encomendas</p><h2>Ainda não tens encomendas a caminho.</h2><p>Quando escolheres a tua primeira peça, vais acompanhar tudo aqui — da confirmação à entrega.</p><Link href="/shop" className="text-link">Explorar a coleção <ArrowRight size={17} /></Link></article> : <article className="account-card account-orders"><p className="card-label"><Package size={16} /> Encomendas · {myOrders.length}</p><div className="account-orders-list">{myOrders.slice(0, 4).map((order) => { const tone = getOrderStatusTone(order.status); return <div key={order.id} className="account-order-row"><span className={`status-pill ${tone}`}>{getOrderStatusLabel(order.status)}</span><div><strong>{order.orderNumber}</strong><small>{formatKz(order.total)}</small></div>{order.paymentMethod === "transfer" && !order.paymentProofPath ? <label className="text-link" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ display: "none" }} onChange={(event) => handleProofUpload(order.id, event.target.files?.[0] ?? null)} />Anexar comprovativo</label> : <ArrowRight size={15} />}</div>; })}</div><Link href="/account" className="text-link">{myOrders.length > 4 ? `Ver todas as ${myOrders.length} encomendas` : "Atualizar lista"} <ArrowRight size={17} /></Link></article>}<article className="account-card account-saved"><p className="card-label"><Heart size={16} /> Guardadas · {saved.length}</p><h2>{saved.length ? "O teu arquivo está a ganhar forma." : "O teu arquivo começa agora."}</h2><p>{saved.length ? saved.slice(0, 3).map((product) => product.name).join(" · ") : "Guarda peças para rever mais tarde, sem pressa."}</p><Link href="/favorites" className="text-link">{saved.length ? "Abrir o arquivo pessoal" : "Encontrar uma peça"} <ArrowRight size={17} /></Link></article><article className="account-card dark-card"><p className="card-label"><ShieldCheck size={16} /> Conta AODA</p><h2>{isAdmin ? "O estúdio está nas tuas mãos." : "A tua presença, protegida."}</h2><p>{isAdmin ? "O teu perfil administrador pode adicionar e editar produtos no Estúdio AODA." : "O perfil cliente permite guardar peças, montar o carrinho e acompanhar as tuas encomendas."}</p>{isAdmin ? <Link href="/admin" className="text-link light">Abrir o estúdio <ArrowRight size={17} /></Link> : <Link href="/login" className="text-link light">{user ? "Confirmar a conta" : "Entrar para sincronizar"} <ArrowRight size={17} /></Link>}</article></section>{isEditing && <div className="modal-backdrop" onClick={() => setIsEditing(false)}><div className="modal-card" onClick={(event) => event.stopPropagation()}><div className="modal-header"><h3>Editar perfil</h3><button type="button" className="button button-ghost" onClick={() => setIsEditing(false)}>Fechar</button></div><label className="field-label">Nome completo<input value={draftName} onChange={(event) => setDraftName(event.target.value)} placeholder="Como te devemos chamar?" /></label><div className="modal-actions"><button type="button" className="button button-ghost" onClick={() => setIsEditing(false)}>Cancelar</button><button type="button" className="button button-dark" onClick={handleSave} disabled={saving}>{saving ? "A guardar…" : "Guardar alterações"}</button></div></div></div>}</main></div>;
}
