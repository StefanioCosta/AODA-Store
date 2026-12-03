import { AlertTriangle, Box, CheckCircle2, ChevronRight, CreditCard, PackagePlus, Settings, Shapes, ShoppingBag } from "lucide-react";
import { formatKz } from "@/data/catalog";
import { trpc } from "@/lib/trpc";
import { aodaAsset } from "@/lib/assets";
import { RemoteImage } from "@/components/RemoteImage";
import type { AdminProduct } from "./types";

export function Metric({ icon, label, value, note }: { icon: React.ReactNode; label: string; value: string; note: string }) {
  return <article className="metric"><div>{icon}</div><p>{label}</p><strong>{value}</strong><span>{note}</span></article>;
}

export default function Dashboard({ onNavigate, onOpenOrders }: { onNavigate: (tab: string) => void; onOpenOrders: (search: string) => void }) {
  const inventory = trpc.inventory.adminList.useQuery();
  const lowStockQuery = trpc.inventory.lowStock.useQuery();
  const statsQuery = trpc.orders.stats.useQuery();
  const categoriesQuery = trpc.categories.adminList.useQuery();
  const products = (inventory.data ?? []) as AdminProduct[];
  const lowStock = lowStockQuery.data ?? [];
  const stats = statsQuery.data;
  const activeProducts = products.filter((product) => product.active);
  const failed = inventory.isError || lowStockQuery.isError || statsQuery.isError;

  return (
    <>
      {failed && <p className="admin-error">Não foi possível carregar todos os indicadores. Verifica a ligação à base de dados e tenta novamente.</p>}
      <section className="metrics-grid">
        <Metric icon={<CreditCard />} label="Vendas registadas" value={statsQuery.isError ? "Erro" : statsQuery.isLoading ? "—" : formatKz(stats?.totalRevenue ?? 0)} note={`${stats?.pendingOrders ?? 0} ${(stats?.pendingOrders ?? 0) === 1 ? "aguarda" : "aguardam"} confirmação`} />
        <Metric icon={<ShoppingBag />} label="Encomendas" value={statsQuery.isError ? "Erro" : statsQuery.isLoading ? "—" : String(stats?.totalOrders ?? 0)} note={`${stats?.paidOrders ?? 0} válidas · ${stats?.cancelledOrders ?? 0} canceladas`} />
        <Metric icon={<Box />} label="Peças ativas" value={inventory.isError ? "Erro" : inventory.isLoading ? "—" : String(activeProducts.length)} note={`${products.length - activeProducts.length} arquivadas · ${categoriesQuery.data?.length ?? 0} categorias`} />
        <Metric icon={<AlertTriangle />} label="Stock baixo" value={lowStockQuery.isError ? "Erro" : lowStockQuery.isLoading ? "—" : String(lowStock.length)} note={lowStock.length ? "Requer reposição" : "Inventário saudável"} />
      </section>
      <section className="admin-layout">
        <article className="admin-panel quick-start">
          <p className="panel-title">Gestão autorizada</p>
          <h2>O estúdio cresce contigo.</h2>
          <p>Como administrador, podes criar e editar produtos, organizar categorias, acompanhar encomendas e definir as regras da loja.</p>
          <div className="quick-actions">
            <button onClick={() => onNavigate("Produtos")}><PackagePlus size={18} /><span><strong>Adicionar uma peça</strong><small>Roupa, casaco, acessório ou objeto</small></span><ChevronRight size={18} /></button>
            <button onClick={() => onNavigate("Categorias")}><Shapes size={18} /><span><strong>Organizar categorias</strong><small>Define como a coleção é descoberta</small></span><ChevronRight size={18} /></button>
            <button onClick={() => onNavigate("Encomendas")}><ShoppingBag size={18} /><span><strong>Rever encomendas</strong><small>Confirmar entregas e estados</small></span><ChevronRight size={18} /></button>
            <button onClick={() => onNavigate("Definições")}><Settings size={18} /><span><strong>Definições da loja</strong><small>Portes, limites e contacto</small></span><ChevronRight size={18} /></button>
          </div>
        </article>
        <article className="admin-panel collection-status">
          <p className="panel-title">Estado da coleção</p>
          <div className="collection-ring"><span>{lowStock.length}</span><small>alertas ativos</small></div>
          <div className="status-list">
            <span><i /> Stock sincronizado no checkout</span>
            <span><i /> Reserva atómica por encomenda</span>
            <span><i /> Limiar por peça configurável</span>
          </div>
        </article>
      </section>
      <section className="admin-panel stock-alert-panel">
        <div className="panel-header"><div><p className="panel-title">Inventário / atenção</p><h2>{lowStock.length ? "Peças a esgotar" : "Stock sob controlo"}</h2></div><AlertTriangle size={21} /></div>
        {lowStockQuery.isLoading ? <p>A atualizar inventário…</p> : lowStockQuery.isError ? <p className="admin-error">Não foi possível carregar os alertas de stock.</p> : lowStock.length ? (
          <div className="stock-alert-list">
            {lowStock.map((item) => (
              <article key={item.externalId}>
                <RemoteImage src={item.image || aodaAsset("favicon")} alt="" />
                <div><strong>{item.name}</strong><small>{item.category} · alerta abaixo de {item.lowStockThreshold} un.</small></div>
                <b className={item.stock === 0 ? "out" : ""}>{item.stock === 0 ? "Esgotado" : `${item.stock} un.`}</b>
              </article>
            ))}
          </div>
        ) : <p className="stock-healthy">Nenhuma peça está abaixo do limiar configurado. O estúdio está em equilíbrio.</p>}
        <button onClick={() => onNavigate("Produtos")} className="text-link">Atualizar stock no catálogo <ChevronRight size={17} /></button>
      </section>
      <section className="admin-panel table-panel">
        <div className="panel-header"><div><p className="panel-title">Peças recentes</p><h2>Catálogo publicado</h2></div><button onClick={() => onNavigate("Produtos")}>Gerir catálogo <ChevronRight size={17} /></button></div>
        {inventory.isLoading ? <p>A carregar catálogo…</p> : inventory.isError ? <p className="admin-error">Não foi possível carregar o catálogo.</p> : (
          <table>
            <thead><tr><th>Peça</th><th>Categoria</th><th>Preço</th><th>Stock</th><th>Estado</th></tr></thead>
            <tbody>
              {activeProducts.slice(0, 5).map((product) => (
                <tr key={product.externalId}>
                  <td className="product-cell"><RemoteImage src={product.image} alt="" />{product.name}</td>
                  <td>{product.category}</td>
                  <td>{formatKz(product.price)}</td>
                  <td>{product.stock} un.</td>
                  <td><span className="status-pill"><CheckCircle2 size={13} /> Ativa</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!inventory.isLoading && !inventory.isError && !activeProducts.length && <p className="admin-empty">Ainda não há peças ativas. Cria a primeira entrada da coleção.</p>}
      </section>
    </>
  );
}
