/** AODA — catálogo e inventário servidos pela mesma fonte transacional. */
import { createContext, useCallback, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { defineCatalogCategory, fallbackProducts, getCatalogCategories, normalizeCategoryName, type CatalogCategory, type Product } from "@/data/catalog";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { assetUrl } from "@/lib/assets";

type NewProduct = Omit<Product, "id">;
type NewCategoryInput = { name: string; description?: string; image?: string };
type AddCategoryResult = { category: CatalogCategory; storedRemotely: boolean };
type CatalogValue = {
  products: Product[];
  categories: CatalogCategory[];
  isLive: boolean;
  isCategoriesLive: boolean;
  productsLoading: boolean;
  productsError: boolean;
  categoriesLoading: boolean;
  categoriesError: boolean;
  reloadCatalog: () => Promise<void>;
  addProduct: (product: NewProduct) => Promise<void>;
  updateProduct: (id: string, changes: Partial<Omit<Product, "id">>) => Promise<void>;
  uploadProductImage: (file: File) => Promise<string>;
  addCategory: (input: NewCategoryInput) => Promise<AddCategoryResult>;
};
const CatalogContext = createContext<CatalogValue | null>(null);

function toProduct(item: { externalId: string; name: string; category: string; image: string; gallery: string[]; tag: string; description: string; colors: string[]; sizes: string[]; price: number; stock: number; lowStockThreshold?: number; active?: boolean }): Product { return { id: item.externalId, name: item.name, category: item.category as Product["category"], image: assetUrl(item.image), gallery: item.gallery.map(assetUrl), tag: item.tag, description: item.description, colors: item.colors, sizes: item.sizes, price: item.price, stock: item.stock, lowStockThreshold: item.lowStockThreshold, active: item.active }; }
function toLocalProduct(product: Product): Product { return { ...product, image: assetUrl(product.image), gallery: product.gallery?.map(assetUrl) }; }
function toCategory(item: { name: string; description: string; image: string }): CatalogCategory { return { name: item.name, description: item.description, image: assetUrl(item.image) }; }
function toBase64(file: File) { return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error("Não foi possível ler a imagem.")); reader.onload = () => resolve(String(reader.result).split(",")[1] || ""); reader.readAsDataURL(file); }); }

export function CatalogProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const inventory = trpc.inventory.list.useQuery(undefined, { retry: false, staleTime: 5 * 60 * 1000 });
  const categoryQuery = trpc.categories.list.useQuery(undefined, { retry: false, staleTime: 5 * 60 * 1000 });
  const createProduct = trpc.inventory.create.useMutation();
  const editProduct = trpc.inventory.update.useMutation();
  const uploadImage = trpc.inventory.uploadImage.useMutation();
  const createCategory = trpc.categories.create.useMutation();
  const utils = trpc.useUtils();
  const refetchProducts = inventory.refetch;
  const refetchCategories = categoryQuery.refetch;
  const reloadCatalog = useCallback(async () => {
    await Promise.all([refetchProducts(), refetchCategories()]);
  }, [refetchProducts, refetchCategories]);
  const allowLocalFallback = !import.meta.env.PROD;
  const products = useMemo(() => {
    if (inventory.data) return inventory.data.map(toProduct);
    return allowLocalFallback ? fallbackProducts.map(toLocalProduct) : [];
  }, [inventory.data, allowLocalFallback]);
  const categories = useMemo<CatalogCategory[]>(() => {
    const local = allowLocalFallback ? getCatalogCategories() : [];
    if (!categoryQuery.data?.length) return local;
    const byName = new Map(categoryQuery.data.map((category) => { const mapped = toCategory(category); return [mapped.name.toLowerCase(), mapped] as const; }));
    local.forEach((category) => { if (!byName.has(category.name.toLowerCase())) byName.set(category.name.toLowerCase(), category); });
    return Array.from(byName.values());
  }, [categoryQuery.data, allowLocalFallback]);
  const value = useMemo<CatalogValue>(() => ({
    products,
    categories,
    isLive: Boolean(inventory.data),
    isCategoriesLive: Boolean(categoryQuery.data?.length),
    productsLoading: inventory.isLoading,
    productsError: inventory.isError,
    categoriesLoading: categoryQuery.isLoading,
    categoriesError: categoryQuery.isError,
    reloadCatalog,
    async addProduct(product) { if (user?.role !== "admin") throw new Error("Apenas o administrador pode criar produtos."); await createProduct.mutateAsync({ name: product.name, category: product.category, image: product.image, gallery: product.gallery?.length ? product.gallery : [product.image], tag: product.tag, description: product.description, colors: product.colors, sizes: product.sizes, price: product.price, stock: product.stock || 0, lowStockThreshold: product.lowStockThreshold }); await utils.inventory.list.invalidate(); },
    async updateProduct(id, changes) { if (user?.role !== "admin") throw new Error("Apenas o administrador pode editar produtos."); const current = products.find(product => product.id === id); if (!current) throw new Error("A peça não existe no inventário do estúdio."); const next = { ...current, ...changes, gallery: changes.gallery?.length ? changes.gallery : current.gallery || [changes.image || current.image] }; await editProduct.mutateAsync({ externalId: id, product: { name: next.name, category: next.category, image: next.image, gallery: next.gallery || [next.image], tag: next.tag, description: next.description, colors: next.colors, sizes: next.sizes, price: next.price, stock: next.stock || 0, lowStockThreshold: next.lowStockThreshold } }); await utils.inventory.list.invalidate(); },
    async uploadProductImage(file) { if (user?.role !== "admin") throw new Error("Apenas o administrador pode enviar imagens."); if (!file.type.match(/^image\/(jpeg|png|webp)$/)) throw new Error("Seleciona uma imagem JPG, PNG ou WebP."); if (file.size > 8 * 1024 * 1024) throw new Error("Cada imagem pode ter, no máximo, 8 MB."); const uploaded = await uploadImage.mutateAsync({ fileName: file.name, mimeType: file.type as "image/jpeg" | "image/png" | "image/webp", base64: await toBase64(file) }); return uploaded.url; },
    async addCategory(input) {
      if (user?.role !== "admin") throw new Error("Apenas o administrador pode criar categorias.");
      const name = normalizeCategoryName(input.name);
      if (name.length < 2) throw new Error("O nome da categoria tem de ter pelo menos 2 caracteres.");
      if (categories.some((category) => category.name.toLowerCase() === name.toLowerCase())) throw new Error("Já existe uma categoria com este nome.");
      try {
        const created = await createCategory.mutateAsync({ name, description: input.description?.trim() || undefined, image: input.image?.trim() || undefined });
        await utils.categories.list.invalidate();
        return { category: toCategory({ name: created.name, description: created.description, image: created.image || "" }), storedRemotely: true };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (/já existe/i.test(message)) throw new Error("Já existe uma categoria com este nome.");
        if (!/fetch failed|failed to fetch|network|load failed|indispon|não foi possível|database|base de dados/i.test(message)) throw error;
        if (!allowLocalFallback) throw error;
        const next = defineCatalogCategory(name, input.description, input.image);
        const category = next.find((item) => item.name.toLowerCase() === name.toLowerCase());
        if (!category) throw error;
        return { category, storedRemotely: false };
      }
    },
  }), [products, categories, inventory.data, inventory.isLoading, inventory.isError, categoryQuery.data, categoryQuery.isLoading, categoryQuery.isError, reloadCatalog, user?.role, createProduct, editProduct, uploadImage, createCategory, utils]);
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>;
}
export function useCatalog() { const context = useContext(CatalogContext); if (!context) throw new Error("useCatalog deve ser usado dentro de CatalogProvider"); return context; }
