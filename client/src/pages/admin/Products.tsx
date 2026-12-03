import { Archive, ImagePlus, Loader2, PackagePlus, RotateCcw, Search, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { formatKz } from "@/data/catalog";
import { aodaAsset } from "@/lib/assets";
import { trpc } from "@/lib/trpc";
import { RemoteImage } from "@/components/RemoteImage";
import type { AdminCategory, AdminProduct } from "./types";

type ProductForm = {
  name: string;
  category: string;
  price: string;
  stock: string;
  lowStockThreshold: string;
  tag: string;
  description: string;
  sizes: string;
  colors: string;
};

const BLANK_FORM: ProductForm = { name: "", category: "", price: "", stock: "", lowStockThreshold: "5", tag: "AODA", description: "", sizes: "", colors: "" };

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.readAsDataURL(file);
  });
}

function parseInteger(value: string, label: string, minimum = 0) {
  const number = Number(value);
  if (!Number.isFinite(number) || !Number.isInteger(number) || number < minimum) throw new Error(`Indica um valor inteiro válido para ${label}.`);
  return number;
}

function StockEditor({ product, onSaved }: { product: AdminProduct; onSaved: () => void }) {
  const [stock, setStock] = useState(String(product.stock));
  const setStockMutation = trpc.inventory.setStock.useMutation();
  useEffect(() => {
    setStock(String(product.stock));
  }, [product.stock]);
  const save = async () => {
    try {
      const value = parseInteger(stock, "o stock");
      await setStockMutation.mutateAsync({ externalId: product.externalId, stock: value });
      toast.success(`Stock de ${product.name} atualizado para ${value} un.`);
      onSaved();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível atualizar o stock.");
    }
  };
  return (
    <div className="admin-stock-editor">
      <input value={stock} onChange={(event) => setStock(event.target.value)} inputMode="numeric" aria-label={`Stock de ${product.name}`} />
      <button type="button" onClick={save} disabled={setStockMutation.isPending}>{setStockMutation.isPending ? <Loader2 className="animate-spin" size={14} /> : "Stock"}</button>
    </div>
  );
}

export default function Products({ newSignal = 0 }: { newSignal?: number }) {
  const utils = trpc.useUtils();
  const inventory = trpc.inventory.adminList.useQuery();
  const categoriesQuery = trpc.categories.adminList.useQuery();
  const createProduct = trpc.inventory.create.useMutation();
  const updateProduct = trpc.inventory.update.useMutation();
  const uploadImage = trpc.inventory.uploadImage.useMutation();
  const removeImage = trpc.inventory.removeImage.useMutation();
  const setActive = trpc.inventory.setActive.useMutation();
  const removeProduct = trpc.inventory.remove.useMutation();
  const createCategory = trpc.categories.create.useMutation();

  const products = (inventory.data ?? []) as AdminProduct[];
  const categories = (categoriesQuery.data ?? []) as AdminCategory[];
  const [form, setForm] = useState<ProductForm>(BLANK_FORM);
  const [category, setCategory] = useState(categories[0]?.name ?? "");
  const [filterCategory, setFilterCategory] = useState("");
  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [initialImages, setInitialImages] = useState<string[]>([]);
  const [sessionUploads, setSessionUploads] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [search, setSearch] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!category && categories[0]?.name) setCategory(categories[0].name);
  }, [categories, category]);

  const refresh = async () => {
    await Promise.all([
      utils.inventory.adminList.invalidate(),
      utils.inventory.list.invalidate(),
      utils.inventory.lowStock.invalidate(),
      utils.categories.adminList.invalidate(),
    ]);
  };

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = filterCategory ? product.category === filterCategory : true;
      const matchesSearch = !term || product.name.toLowerCase().includes(term) || product.category.toLowerCase().includes(term) || product.tag.toLowerCase().includes(term);
      return matchesCategory && matchesSearch;
    });
  }, [products, filterCategory, search]);

  const reset = async () => {
    const newUploads = sessionUploads.filter((image) => !initialImages.includes(image));
    setForm(BLANK_FORM);
    setEditing(null);
    setImages([]);
    setInitialImages([]);
    setSessionUploads([]);
    for (const image of newUploads) {
      try { await removeImage.mutateAsync({ url: image }); } catch { /* limpeza best-effort */ }
    }
  };

  useEffect(() => {
    if (newSignal <= 0) return;
    const hasFormChanges = Object.entries(form).some(([key, value]) => value !== BLANK_FORM[key as keyof ProductForm]);
    const hasUnsavedWork = Boolean(editing) || images.length > 0 || sessionUploads.length > 0 || hasFormChanges;
    if (hasUnsavedWork && !window.confirm("Descartar as alterações por guardar e começar uma nova peça?")) return;
    void reset();
  }, [newSignal]);

  const selectImages = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const uploaded: string[] = [];
      for (const file of files) {
        if (!file.type.match(/^image\/(jpeg|png|webp)$/)) throw new Error("Seleciona imagens JPG, PNG ou WebP.");
        if (file.size > 8 * 1024 * 1024) throw new Error("Cada imagem pode ter, no máximo, 8 MB.");
        const result = await uploadImage.mutateAsync({ fileName: file.name, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp", base64: await toBase64(file) });
        uploaded.push(result.url);
      }
      setImages((current) => current.concat(uploaded));
      setSessionUploads((current) => current.concat(uploaded));
      toast.success(`${uploaded.length} ${uploaded.length === 1 ? "imagem enviada" : "imagens enviadas"} para a galeria.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar as imagens.");
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const removePreview = async (image: string) => {
    setImages((current) => current.filter((item) => item !== image));
    if (sessionUploads.includes(image)) {
      setSessionUploads((current) => current.filter((item) => item !== image));
      try { await removeImage.mutateAsync({ url: image }); } catch { /* será limpo mais tarde */ }
    }
  };

  const createCategoryInline = async () => {
    const name = newCategoryName.trim();
    if (name.length < 2) {
      toast.error("Escreve um nome com pelo menos 2 caracteres.");
      return;
    }
    try {
      const created = await createCategory.mutateAsync({ name });
      setCategory(created.name);
      setNewCategoryName("");
      await refresh();
      toast.success(`Categoria “${created.name}” criada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível criar a categoria.");
    }
  };

  const save = async () => {
    try {
      if (form.name.trim().length < 2) throw new Error("Indica o nome da peça.");
      if (editing && !images.length) throw new Error("Mantém pelo menos uma imagem na galeria da peça.");
      const selectedCategory = category || categories[0]?.name || "";
      if (!selectedCategory) throw new Error("Cria ou seleciona uma categoria primeiro.");
      const price = parseInteger(form.price, "o preço");
      const stock = parseInteger(form.stock, "o stock");
      const lowStockThreshold = parseInteger(form.lowStockThreshold || "5", "o stock mínimo");
      const sizes = form.sizes.split(",").map((value) => value.trim()).filter(Boolean);
      const colors = form.colors.split(",").map((value) => value.trim()).filter(Boolean);
      const payload = {
        name: form.name.trim(),
        category: selectedCategory,
        price,
        stock,
        lowStockThreshold,
        tag: form.tag.trim() || "AODA",
        description: form.description.trim() || "Peça AODA criada no estúdio.",
        sizes: sizes.length ? sizes : ["Único"],
        colors: colors.length ? colors : ["AODA"],
        image: images[0] || editing?.image || aodaAsset("heroNatureCatalog"),
        gallery: images.length ? images : (editing?.gallery ?? []),
      };
      if (editing) {
        await updateProduct.mutateAsync({ externalId: editing.externalId, product: payload });
        const removed = initialImages.filter((image) => !images.includes(image));
        for (const image of removed) {
          try { await removeImage.mutateAsync({ url: image }); } catch { /* imagem partilhada ou já removida */ }
        }
        toast.success("Peça, stock e galeria atualizados.");
      } else {
        await createProduct.mutateAsync(payload);
        toast.success("Peça criada no catálogo.");
      }
      await refresh();
      await reset();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível guardar a peça.");
    }
  };

  const edit = (product: AdminProduct) => {
    const gallery = product.gallery?.length ? product.gallery : [product.image];
    setEditing(product);
    setCategory(product.category);
    setInitialImages(gallery);
    setImages(gallery);
    setSessionUploads([]);
    setForm({
      name: product.name,
      category: product.category,
      price: String(product.price),
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold ?? 5),
      tag: product.tag,
      description: product.description,
      sizes: product.sizes.join(", "),
      colors: product.colors.join(", "),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const toggleActive = async (product: AdminProduct) => {
    const next = !product.active;
    if (!next && !window.confirm(`Arquivar “${product.name}”? A peça deixa de aparecer na loja, mas o histórico é preservado.`)) return;
    try {
      await setActive.mutateAsync({ externalId: product.externalId, active: next });
      await refresh();
      toast.success(next ? "Peça reativada no catálogo." : "Peça arquivada. Podes reativá-la quando quiseres.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o estado da peça.");
    }
  };

  const remove = async (product: AdminProduct) => {
    if (!window.confirm(`Eliminar “${product.name}” definitivamente? Esta ação não pode ser anulada.`)) return;
    try {
      await removeProduct.mutateAsync({ externalId: product.externalId });
      await refresh();
      if (editing?.externalId === product.externalId) await reset();
      toast.success("Peça eliminada do catálogo.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível eliminar a peça.");
    }
  };

  if (categoriesQuery.isLoading || inventory.isLoading) return <p>A carregar catálogo…</p>;
  if (categoriesQuery.isError || inventory.isError) return <p className="admin-error">Não foi possível carregar o catálogo ou as categorias.</p>;

  return (
    <section className="admin-products">
      <div className="product-form-card">
        <p className="panel-title">{editing ? "Editar peça" : "Criar uma peça"}</p>
        <h2>{editing ? editing.name : "Nova entrada de coleção"}</h2>
        <p>{editing ? "Atualiza os detalhes editoriais, comerciais e visuais desta peça." : "Carrega imagens diretamente para a galeria do produto e publica a nova entrada."}</p>
        <div className="form-grid">
          <label>Nome da peça<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder="Ex.: T-shirt Bantu" /></label>
          <label>Categoria<select value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((item) => <option key={item.id} value={item.name}>{item.name}{item.active ? "" : " (arquivada)"}</option>)}</select></label>
          <div className="wide admin-inline-create">
            <label>Nova categoria<input value={newCategoryName} onChange={(event) => setNewCategoryName(event.target.value)} placeholder="Ex.: Casa & Objetos" /></label>
            <button type="button" className="button button-outline" onClick={createCategoryInline} disabled={createCategory.isPending}>Adicionar categoria</button>
          </div>
          <label>Preço em Kz<input value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} inputMode="numeric" placeholder="Ex.: 20000" /></label>
          <label>Stock disponível<input value={form.stock} onChange={(event) => setForm({ ...form, stock: event.target.value })} inputMode="numeric" placeholder="Ex.: 12" /></label>
          <label>Stock mínimo<input value={form.lowStockThreshold} onChange={(event) => setForm({ ...form, lowStockThreshold: event.target.value })} inputMode="numeric" placeholder="Ex.: 5" /><small>Alerta quando o stock chegar a este valor.</small></label>
          <label>Etiqueta<input value={form.tag} onChange={(event) => setForm({ ...form, tag: event.target.value })} placeholder="Ex.: Nova peça" /></label>
          <label>Tamanhos<input value={form.sizes} onChange={(event) => setForm({ ...form, sizes: event.target.value })} placeholder="Ex.: S, M, L, XL" /><small>Separar por vírgulas.</small></label>
          <label>Cores<input value={form.colors} onChange={(event) => setForm({ ...form, colors: event.target.value })} placeholder="Ex.: Carvão, Marfim" /><small>Separar por vírgulas.</small></label>
          <label className="wide">Descrição<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Material, corte, edição, história da peça…" /></label>
          <label className="wide image-upload-field"><span>Galeria de imagens</span><input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={selectImages} disabled={uploading} /><div className="upload-dropzone">{uploading ? <><Loader2 className="animate-spin" size={19} /> A enviar imagens…</> : <><ImagePlus size={19} /> Escolher imagens <small>JPG, PNG ou WebP · até 8 MB cada</small></>}</div></label>
          {images.length > 0 && <div className="image-previews wide">{images.map((image) => <div key={image}><RemoteImage src={image} alt="Pré-visualização da galeria" /><button type="button" onClick={() => void removePreview(image)} aria-label="Remover imagem"><X size={15} /></button></div>)}</div>}
        </div>
        <div className="admin-form-actions">
          <button type="button" onClick={() => void save()} disabled={uploading || createProduct.isPending || updateProduct.isPending} className="button button-teal">{createProduct.isPending || updateProduct.isPending ? <Loader2 className="animate-spin" size={17} /> : <PackagePlus size={17} />}{editing ? "Guardar alterações" : "Guardar peça"}</button>
          {editing && <button type="button" className="button button-outline" onClick={() => void reset()}><RotateCcw size={16} /> Cancelar edição</button>}
        </div>
      </div>
      <div className="admin-panel product-list">
        <div className="panel-header">
          <div><p className="panel-title">Coleção</p><h2>{filterCategory || "Todas as peças"}</h2></div>
          <div className="admin-list-tools">
            <div className="admin-search-field"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Procurar peça…" /></div>
            <select value={filterCategory} onChange={(event) => setFilterCategory(event.target.value)} aria-label="Filtrar por categoria"><option value="">Todas</option>{categories.map((item) => <option key={item.id} value={item.name}>{item.name}</option>)}</select>
          </div>
        </div>
        <p className="admin-list-count">{filtered.length} peças · {filtered.filter((item) => !item.active).length} arquivadas</p>
        {filtered.map((product) => (
          <article key={product.externalId} className={product.active ? "" : "archived"}>
            <RemoteImage src={product.image} alt="" />
            <div>
              <strong>{product.name} {!product.active && <span className="admin-badge muted">Arquivada</span>}</strong>
              <small>{product.tag} · {product.colors.join(", ")} · {product.sizes.join(", ")} · mínimo {product.lowStockThreshold ?? 5}</small>
            </div>
            <span>{formatKz(product.price)}</span>
            <StockEditor product={product} onSaved={() => void refresh()} />
            <div className="admin-row-actions">
              <button type="button" onClick={() => edit(product)}>Editar</button>
              <button type="button" onClick={() => void toggleActive(product)}>{product.active ? <><Archive size={13} /> Arquivar</> : <><RotateCcw size={13} /> Reativar</>}</button>
              <button type="button" className="danger" onClick={() => void remove(product)}><Trash2 size={13} /> Eliminar</button>
            </div>
          </article>
        ))}
        {!filtered.length && <p className="admin-empty">Nenhuma peça encontrada com estes filtros.</p>}
      </div>
    </section>
  );
}
