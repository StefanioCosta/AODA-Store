import { AlertCircle, Bell, ChevronLeft, ChevronRight, Clock3, ExternalLink, History, Loader2, MessageCircle, RefreshCw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { formatKz } from "@/data/catalog";
import { trpc } from "@/lib/trpc";
import { ORDER_STATUS_LABEL, ORDER_STATUS_TRANSITIONS, STATUS_FILTERS } from "./types";
import type { AdminOrder, OrderHistoryEntry, OrderNotificationLog, OrderStatus } from "./types";

const dateFormatter = new Intl.DateTimeFormat("pt-PT", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function formatDate(value: Date | string | null | undefined) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}

function notificationMessage(status: string) {
  if (status === "sent") return "Notificação enviada ao cliente por WhatsApp.";
  if (status === "skipped") return "Notificação não enviada: integração ou envio automático desativado.";
  return "A encomenda foi atualizada, mas a notificação falhou. Podes reenviar.";
}

export default function Orders({ initialSearch, initialStatus = null, onSearchChange, onStatusChange }: { initialSearch: string; initialStatus?: OrderStatus | null; onSearchChange: (value: string) => void; onStatusChange?: (value: OrderStatus | null) => void }) {
  const utils = trpc.useUtils();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<OrderStatus | null>(initialStatus);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const limit = 15;

  useEffect(() => {
    setSearchInput(initialSearch);
    setSearch(initialSearch);
    setPage(1);
  }, [initialSearch]);

  useEffect(() => {
    setStatus(initialStatus);
    setPage(1);
  }, [initialStatus]);

  const list = trpc.orders.list.useQuery({ page, limit, status: status ?? undefined, search: search || undefined, from: from || undefined, to: to || undefined }, { retry: false });
  const stats = trpc.orders.stats.useQuery();
  const history = trpc.orders.history.useQuery({ orderId: selectedId ?? "" }, { enabled: Boolean(selectedId) });
  const notifications = trpc.orders.notifications.useQuery({ orderId: selectedId ?? "" }, { enabled: Boolean(selectedId) });
  const updateStatus = trpc.orders.updateStatus.useMutation();
  const resend = trpc.orders.resendNotification.useMutation();

  const orders = (list.data?.orders ?? []) as AdminOrder[];
  const selected = useMemo(() => orders.find((order) => order.id === selectedId) ?? null, [orders, selectedId]);
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / limit));

  const applySearch = (event?: React.FormEvent) => {
    event?.preventDefault();
    setSearch(searchInput.trim());
    onSearchChange(searchInput.trim());
    setPage(1);
  };

  const changeFilterStatus = (value: OrderStatus | null) => {
    setStatus(value);
    onStatusChange?.(value);
    setPage(1);
  };

  const clearFilters = () => {
    changeFilterStatus(null);
    setFrom("");
    setTo("");
    setSearch("");
    setSearchInput("");
    onSearchChange("");
    setPage(1);
  };

  const refresh = async () => {
    await Promise.all([utils.orders.list.invalidate(), utils.orders.stats.invalidate(), utils.orders.history.invalidate(), utils.orders.notifications.invalidate()]);
  };

  const changeStatus = async (next: OrderStatus) => {
    if (!selected) return;
    if (next === "cancelled" && !window.confirm(`Cancelar a encomenda ${selected.orderNumber}? O stock das peças será reposto.`)) return;
    try {
      const updated = await updateStatus.mutateAsync({ orderId: selected.id, status: next, note: note.trim() || undefined });
      setNote("");
      await refresh();
      const notification = updated.notification;
      if (notification?.status === "sent") toast.success(`Estado atualizado. ${notificationMessage("sent")}`);
      else if (notification?.status === "failed") toast.warning(notificationMessage("failed"));
      else toast.success(`Estado atualizado para ${ORDER_STATUS_LABEL[next]}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o estado.");
    }
  };

  const resendNotification = async () => {
    if (!selected) return;
    try {
      const result = await resend.mutateAsync({ orderId: selected.id });
      await refresh();
      if (result.status === "failed") toast.error(notificationMessage(result.status));
      else if (result.status === "sent") toast.success(notificationMessage(result.status));
      else toast.message(notificationMessage(result.status));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível reenviar a notificação.");
    }
  };

  const viewProof = async () => {
    if (!selected?.paymentProofPath) return;
    try {
      const url = await utils.orders.getProofUrl.fetch({ orderId: selected.id });
      if (url) window.open(url, "_blank", "noopener,noreferrer");
      else toast.error("Esta encomenda não tem comprovativo associado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível abrir o comprovativo.");
    }
  };

  const openOrder = (order: AdminOrder) => {
    setSelectedId(order.id);
    setNote("");
  };

  return (
    <section className="orders-workspace">
      <div className="orders-filters admin-panel">
        <form className="orders-search" onSubmit={applySearch}>
          <Search size={16} />
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Encomenda, cliente, email ou telefone…" />
          <button type="submit" className="button button-dark">Procurar</button>
        </form>
        <div className="orders-filter-row">
          <div className="status-chips">
            {STATUS_FILTERS.map((filter) => <button key={filter.label} type="button" className={status === filter.value ? "active" : ""} onClick={() => changeFilterStatus(filter.value)}>{filter.label}</button>)}
          </div>
          <div className="date-filters">
            <label>De<input type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
            <label>Até<input type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
            <button type="button" className="button button-outline" onClick={clearFilters}><X size={14} /> Limpar</button>
          </div>
        </div>
        <div className="orders-summary">
          <span>{list.data?.total ?? 0} encomendas encontradas</span>
          <span>{formatKz(stats.data?.monthlyRevenue ?? 0)} este mês · ticket médio {formatKz(stats.data?.averageOrderValue ?? 0)}</span>
        </div>
      </div>

      <div className={`orders-layout ${selected ? "with-detail" : ""}`}>
        <div className="admin-panel orders-panel">
          <div className="panel-header"><div><p className="panel-title">Encomendas</p><h2>Histórico operacional</h2></div><button type="button" onClick={() => void refresh()} disabled={list.isFetching}><RefreshCw className={list.isFetching ? "animate-spin" : ""} size={16} /> Atualizar</button></div>
          {list.isLoading ? <p>A carregar encomendas…</p> : list.isError ? <p className="admin-error">Não foi possível carregar as encomendas. Confirma a ligação e tenta novamente.</p> : orders.length ? (
            <>
              <div className="orders-list">
                {orders.map((order) => (
                  <button key={order.id} type="button" className={`order-row ${selectedId === order.id ? "selected" : ""}`} onClick={() => openOrder(order)}>
                    <div className="order-number"><strong>{order.orderNumber}</strong><small>{formatDate(order.createdAt)}</small></div>
                    <div className="order-customer"><strong>{order.customerName}</strong><small>{order.customerPhone} · {order.province}</small></div>
                    <div className="order-total"><strong>{formatKz(order.total)}</strong><small>{order.items.length} {order.items.length === 1 ? "peça" : "peças"} · {order.paymentMethod === "transfer" ? "Transferência" : "Na entrega"}</small></div>
                    <span className={`order-status ${order.status}`}>{ORDER_STATUS_LABEL[order.status]}</span>
                    {order.paymentProofPath && <span className="proof-indicator" title="Comprovativo anexado"><ExternalLink size={13} /></span>}
                  </button>
                ))}
              </div>
              <div className="orders-pagination">
                <button type="button" onClick={() => setPage((value) => Math.max(1, value - 1))} disabled={page <= 1}><ChevronLeft size={15} /> Anterior</button>
                <span>Página {page} de {pages}</span>
                <button type="button" onClick={() => setPage((value) => Math.min(pages, value + 1))} disabled={page >= pages}>Seguinte <ChevronRight size={15} /></button>
              </div>
            </>
          ) : <p className="admin-empty">Nenhuma encomenda corresponde a estes filtros.</p>}
        </div>

        <aside className="admin-panel order-detail">
          {!selected ? <div className="order-detail-empty"><Clock3 size={24} /><p>Seleciona uma encomenda para ver detalhes, histórico e notificações.</p></div> : (
            <>
              <div className="panel-header"><div><p className="panel-title">Detalhe</p><h2>{selected.orderNumber}</h2></div><button type="button" className="icon-button" onClick={() => setSelectedId(null)} aria-label="Fechar detalhe"><X size={17} /></button></div>
              <span className={`order-status ${selected.status}`}>{ORDER_STATUS_LABEL[selected.status]}</span>
              <p className="order-detail-date"><Clock3 size={14} /> {formatDate(selected.createdAt)}</p>

              <div className="detail-block">
                <p className="panel-title">Cliente</p>
                <strong>{selected.customerName}</strong>
                <a href={`mailto:${selected.customerEmail}`}>{selected.customerEmail}</a>
                <a href={`https://wa.me/${selected.customerPhone.replace(/[^\d]/g, "")}`} target="_blank" rel="noopener noreferrer"><MessageCircle size={13} /> {selected.customerPhone}</a>
                <span>{selected.shippingAddress}</span>
                <span>{selected.municipality}, {selected.province}</span>
              </div>

              <div className="detail-block">
                <p className="panel-title">Pagamento</p>
                <div className="detail-line"><span>Método</span><strong>{selected.paymentMethod === "transfer" ? "Transferência" : "Pagamento na entrega"}</strong></div>
                <div className="detail-line"><span>Subtotal</span><strong>{formatKz(selected.subtotal)}</strong></div>
                <div className="detail-line"><span>Portes</span><strong>{selected.shippingFee === 0 ? "Grátis" : formatKz(selected.shippingFee)}</strong></div>
                <div className="detail-line total"><span>Total</span><strong>{formatKz(selected.total)}</strong></div>
                {selected.paymentProofPath && <button type="button" className="button button-outline" onClick={() => void viewProof()}><ExternalLink size={14} /> Ver comprovativo</button>}
              </div>

              <div className="detail-block">
                <p className="panel-title">Peças</p>
                {selected.items.map((item) => <div key={item.id} className="order-item"><span>{item.quantity}× {item.productName}<small>{item.selectedSize} · {item.selectedColor}</small></span><strong>{formatKz(item.unitPrice * item.quantity)}</strong></div>)}
              </div>

              <div className="detail-block">
                <p className="panel-title">Atualizar estado</p>
                <label className="order-note">Nota opcional<textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} placeholder="Ex.: comprovativo confirmado por telefone…" /></label>
                <div className="status-actions">
                  {ORDER_STATUS_TRANSITIONS[selected.status].map((next) => (
                    <button key={next} type="button" className={`button ${next === "cancelled" ? "button-danger" : "button-dark"}`} onClick={() => void changeStatus(next)} disabled={updateStatus.isPending}>
                      {updateStatus.isPending ? <Loader2 className="animate-spin" size={15} /> : null} Marcar como {ORDER_STATUS_LABEL[next].toLowerCase()}
                    </button>
                  ))}
                  {!ORDER_STATUS_TRANSITIONS[selected.status].length && <p className="admin-muted">Esta encomenda já está num estado final.</p>}
                </div>
              </div>

              <div className="detail-block">
                <div className="panel-header"><div><p className="panel-title"><History size={14} /> Histórico</p></div></div>
                {history.isLoading ? <p>A carregar histórico…</p> : (history.data as OrderHistoryEntry[] | undefined)?.length ? <ol className="order-timeline">{history.data!.map((entry) => <li key={entry.id}><span className={`order-status ${entry.toStatus}`}>{ORDER_STATUS_LABEL[entry.toStatus]}</span><small>{formatDate(entry.createdAt)} · {entry.changedByName || "Sistema"}</small>{entry.note && <p>{entry.note}</p>}</li>)}</ol> : <p className="admin-muted">Sem movimentos registados.</p>}
              </div>

              <div className="detail-block">
                <div className="panel-header"><div><p className="panel-title"><Bell size={14} /> Notificações ao cliente</p></div><button type="button" onClick={() => void resendNotification()} disabled={resend.isPending}>{resend.isPending ? <Loader2 className="animate-spin" size={14} /> : <RefreshCw size={14} />} Reenviar</button></div>
                {notifications.isLoading ? <p>A carregar notificações…</p> : (notifications.data as OrderNotificationLog[] | undefined)?.length ? <div className="notification-log">{notifications.data!.map((item) => <div key={item.id}><span className={`admin-badge ${item.status === "sent" ? "success" : item.status === "failed" ? "danger" : "muted"}`}>{item.status}</span><strong>{item.recipient}</strong><small>{formatDate(item.createdAt)}{item.error ? ` · ${item.error}` : ""}</small></div>)}</div> : <p className="admin-muted">Ainda não há notificações registadas para esta encomenda.</p>}
              </div>
            </>
          )}
        </aside>
      </div>

      {list.isError && <p className="admin-error"><AlertCircle size={14} /> Os filtros continuam aplicados. Ajusta a pesquisa ou limpa os filtros.</p>}
    </section>
  );
}
