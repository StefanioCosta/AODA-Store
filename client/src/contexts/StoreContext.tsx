import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import type { Product } from "@/data/catalog";
import { useSession } from "@/contexts/SessionContext";
import { trpc } from "@/lib/trpc";
export type CartLine = Product & {
  quantity: number;
  selectedSize: string;
  selectedColor: string;
};
type StoreValue = {
  cart: CartLine[];
  addToCart: (product: Product, size?: string, color?: string) => void;
  removeFromCart: (id: string, size: string, color: string) => void;
  changeQuantity: (
    id: string,
    size: string,
    color: string,
    delta: number,
  ) => void;
  clearCart: () => void;
  cartCount: number;
  cartTotal: number;
  favorites: string[];
  favoriteCount: number;
  isFavorite: (id: string) => boolean;
  toggleFavorite: (id: string) => void;
};
const StoreContext = createContext<StoreValue | null>(null);
export function StoreProvider({ children }: { children: ReactNode }) {
  const { user, loading: sessionLoading } = useSession();
  const [cart, setCart] = useState<CartLine[]>(() => {
    try {
      return JSON.parse(
        localStorage.getItem("aoda-react-cart") || "[]",
      ) as CartLine[];
    } catch {
      return [];
    }
  });
  const [favorites, setFavorites] = useState<string[]>(() => {
    try {
      return JSON.parse(
        localStorage.getItem("aoda-react-favorites") || "[]",
      ) as string[];
    } catch {
      return [];
    }
  });
  const favoritesQuery = trpc.favorites.list.useQuery(undefined, {
    enabled: Boolean(user) && !sessionLoading,
    retry: false,
  });
  const settingsQuery = trpc.settings.public.useQuery(undefined, {
    retry: false,
  });
  const maxItemQuantity = settingsQuery.data?.maxItemQuantity ?? 20;
  const toggleRemote = trpc.favorites.toggle.useMutation();
  const syncedUserRef = useRef<string | null>(null);
  const favoritesReady = !user || favoritesQuery.isFetched;
  useEffect(
    () => localStorage.setItem("aoda-react-cart", JSON.stringify(cart)),
    [cart],
  );
  useEffect(() => {
    if (favoritesReady)
      localStorage.setItem("aoda-react-favorites", JSON.stringify(favorites));
  }, [favorites, favoritesReady]);
  useEffect(() => {
    if (!favoritesQuery.data || !user || syncedUserRef.current === user.id)
      return;
    syncedUserRef.current = user.id;
    setFavorites((current) =>
      Array.from(new Set<string>([...favoritesQuery.data!, ...current])),
    );
  }, [favoritesQuery.data, user]);
  const value = useMemo<StoreValue>(
    () => ({
      cart,
      addToCart(product, size = product.sizes[0], color = product.colors[0]) {
        setCart((current) => {
          const line = current.find(
            (item) =>
              item.id === product.id &&
              item.selectedSize === size &&
              item.selectedColor === color,
          );
          const maxAllowed = product.stock != null ? Math.min(product.stock, maxItemQuantity) : maxItemQuantity;
          if (line) {
            const nextQuantity = Math.min(line.quantity + 1, maxAllowed);
            return current.map((item) =>
              item === line ? { ...item, quantity: nextQuantity } : item,
            );
          }
          if (maxAllowed <= 0) return current;
          return [
            ...current,
            {
              ...product,
              quantity: 1,
              selectedSize: size,
              selectedColor: color,
            },
          ];
        });
      },
      removeFromCart(id, size, color) {
        setCart((current) =>
          current.filter(
            (item) =>
              item.id !== id ||
              item.selectedSize !== size ||
              item.selectedColor !== color,
          ),
        );
      },
      changeQuantity(id, size, color, delta) {
        setCart((current) =>
          current.flatMap((item) => {
            if (item.id !== id || item.selectedSize !== size || item.selectedColor !== color) {
              return [item];
            }
            const nextQuantity = item.quantity + delta;
            if (nextQuantity <= 0) return [];
            const maxAllowed = item.stock != null ? Math.min(item.stock, maxItemQuantity) : maxItemQuantity;
            return [{ ...item, quantity: Math.min(nextQuantity, maxAllowed) }];
          }),
        );
      },
      clearCart() {
        setCart([]);
      },
      cartCount: cart.reduce((sum, item) => sum + item.quantity, 0),
      cartTotal: cart.reduce(
        (sum, item) => sum + item.price * item.quantity,
        0,
      ),
      favorites,
      favoriteCount: favorites.length,
      isFavorite(id) {
        return favorites.includes(id);
      },
      toggleFavorite(id) {
        setFavorites((current) =>
          current.includes(id)
            ? current.filter((item) => item !== id)
            : [...current, id],
        );
        if (user)
          void toggleRemote
            .mutateAsync({ externalId: id })
            .then(setFavorites)
            .catch(() => undefined);
      },
    }),
    [cart, favorites, user, toggleRemote, maxItemQuantity],
  );
  return (
    <StoreContext.Provider value={value}>{children}</StoreContext.Provider>
  );
}
export function useStore() {
  const context = useContext(StoreContext);
  if (!context)
    throw new Error("useStore deve ser usado dentro de StoreProvider");
  return context;
}
