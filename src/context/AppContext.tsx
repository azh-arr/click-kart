import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';
import {
  buildHistoryState,
  defaultFilters,
  formatRouteUrl,
  getCurrentRelativeUrl,
  isClickKartHistoryState,
  parseRouteFromUrl,
  type AppView,
  type CatalogFilters,
} from '../lib/routing';
import type {
  Address,
  AppNotification,
  Banner,
  Brand,
  CartItem,
  Category,
  Coupon,
  Product,
  UserProfile,
  WishlistItem,
} from '../types';

export { defaultFilters };
export type { AppView, CatalogFilters };

interface AuthStatusMeta {
  adminClaimed: boolean;
  hasEnvAdminPasscode: boolean;
  googleAuthConfigured: boolean;
  googleClientId: string | null;
  razorpayConfigured: boolean;
  razorpayKeyId: string | null;
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'error';
}

interface AppContextValue {
  view: AppView;
  navigate: (
    view: AppView,
    opts?: { productId?: string; filters?: Partial<CatalogFilters>; replace?: boolean }
  ) => void;
  selectedProductId: string | null;
  filters: CatalogFilters;
  setFilters: React.Dispatch<React.SetStateAction<CatalogFilters>>;
  setCatalogFilters: (
    updater: React.SetStateAction<CatalogFilters>,
    opts?: { replace?: boolean }
  ) => void;
  user: UserProfile | null;
  authMeta: AuthStatusMeta | null;
  authModalOpen: boolean;
  authModalTab: 'login' | 'register' | 'forgot' | 'admin';
  openAuthModal: (tab?: 'login' | 'register' | 'forgot' | 'admin') => void;
  closeAuthModal: () => void;
  loginSuccess: (token: string, user: UserProfile) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  categories: Category[];
  brands: Brand[];
  banners: Banner[];
  coupons: Coupon[];
  metaLoading: boolean;
  metaError: string | null;
  refreshMeta: () => Promise<void>;
  cart: CartItem[];
  cartCount: number;
  cartSubtotal: number;
  addToCart: (product: Product, qty?: number, color?: string, size?: string) => Promise<void>;
  updateCartQty: (cartItemId: string, qty: number) => Promise<void>;
  removeFromCart: (cartItemId: string) => Promise<void>;
  refreshCart: () => Promise<void>;
  wishlist: WishlistItem[];
  isWishlisted: (productId: string) => boolean;
  toggleWishlist: (product: Product) => Promise<void>;
  moveWishlistToCart: (product: Product) => Promise<void>;
  addresses: Address[];
  refreshAddresses: () => Promise<void>;
  notifications: AppNotification[];
  unreadNotifications: number;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  recentlyViewed: Product[];
  recordRecentlyViewed: (product: Product) => void;
  compareList: Product[];
  toggleCompare: (product: Product) => void;
  compareModalOpen: boolean;
  setCompareModalOpen: (open: boolean) => void;
  buyNowItem: { product: Product; quantity: number; selectedColor: string; selectedSize: string } | null;
  setBuyNowItem: (item: { product: Product; quantity: number; selectedColor: string; selectedSize: string } | null) => void;
  showToast: (text: string, tone?: 'info' | 'success' | 'error') => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function getInitialRoute() {
  if (typeof window === 'undefined') {
    return parseRouteFromUrl('/', '');
  }
  return parseRouteFromUrl(window.location.pathname, window.location.search);
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const initialRouteRef = useRef<ReturnType<typeof parseRouteFromUrl> | null>(null);
  if (!initialRouteRef.current) {
    initialRouteRef.current = getInitialRoute();
  }

  const [view, setView] = useState<AppView>(() => initialRouteRef.current!.view);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(
    () => initialRouteRef.current!.selectedProductId
  );
  const [filters, setFiltersState] = useState<CatalogFilters>(() => initialRouteRef.current!.filters);

  const viewRef = useRef(view);
  const selectedProductIdRef = useRef(selectedProductId);
  const filtersRef = useRef(filters);
  viewRef.current = view;
  selectedProductIdRef.current = selectedProductId;
  filtersRef.current = filters;

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authMeta, setAuthMeta] = useState<AuthStatusMeta | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'forgot' | 'admin'>('login');

  const [categories, setCategories] = useState<Category[]>([]);
  const [brands, setBrands] = useState<Brand[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [metaLoading, setMetaLoading] = useState(true);
  const [metaError, setMetaError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [wishlist, setWishlist] = useState<WishlistItem[]>([]);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [recentlyViewed, setRecentlyViewed] = useState<Product[]>([]);
  const [compareList, setCompareList] = useState<Product[]>([]);
  const [compareModalOpen, setCompareModalOpen] = useState(false);
  const [buyNowItem, setBuyNowItem] = useState<{
    product: Product;
    quantity: number;
    selectedColor: string;
    selectedSize: string;
  } | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((text: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = `${Date.now()}_${Math.random()}`;
    setToasts((prev) => [...prev.slice(-3), { id, text, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const refreshMeta = useCallback(async () => {
    setMetaLoading(true);
    setMetaError(null);
    try {
      const [meta, status] = await Promise.all([
        apiFetch<{ categories: Category[]; brands: Brand[]; banners: Banner[]; coupons: Coupon[] }>('/api/catalog/meta'),
        apiFetch<AuthStatusMeta>('/api/auth/status'),
      ]);
      setCategories(Array.isArray(meta?.categories) ? meta.categories : []);
      setBrands(Array.isArray(meta?.brands) ? meta.brands : []);
      setBanners(Array.isArray(meta?.banners) ? meta.banners : []);
      setCoupons(Array.isArray(meta?.coupons) ? meta.coupons : []);
      setAuthMeta(status && typeof status === 'object' ? status : null);
    } catch (err: any) {
      console.error('Failed loading marketplace metadata:', err);
      setMetaError(err?.message || 'Unable to connect to marketplace service.');
    } finally {
      setMetaLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshMeta();
  }, [refreshMeta]);

  const refreshCart = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ items: CartItem[] }>('/api/cart');
      setCart(Array.isArray(res?.items) ? res.items : []);
    } catch {
      // ignore if signed out
    }
  }, [user]);

  const refreshWishlist = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ items: WishlistItem[] }>('/api/wishlist');
      setWishlist(Array.isArray(res?.items) ? res.items : []);
    } catch {
      // ignore
    }
  }, [user]);

  const refreshAddresses = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ addresses: Address[] }>('/api/auth/addresses');
      setAddresses(Array.isArray(res?.addresses) ? res.addresses : []);
    } catch {
      // ignore
    }
  }, [user]);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ notifications: AppNotification[] }>('/api/auth/notifications');
      setNotifications(Array.isArray(res?.notifications) ? res.notifications : []);
    } catch {
      // ignore
    }
  }, [user]);

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      if (res?.user) setUser(res.user);
    } catch {
      // ignore
    }
  }, []);

  const loginSuccess = useCallback(
    async (token: string, loggedUser: UserProfile) => {
      setAuthToken(token);
      setUser(loggedUser);
      setAuthModalOpen(false);

      // Sync any guest cart items to server upon sign-in
      if (cart.length > 0) {
        for (const item of cart) {
          if (item.id.startsWith('guest_')) {
            await apiFetch('/api/cart', {
              method: 'POST',
              body: JSON.stringify({
                productId: item.productId,
                quantity: item.quantity,
                selectedColor: item.selectedColor,
                selectedSize: item.selectedSize,
              }),
            }).catch(() => {});
          }
        }
      }

      const [cartRes, wishRes, addrRes, notifRes, statusRes] = await Promise.all([
        apiFetch<{ items: CartItem[] }>('/api/cart').catch(() => ({ items: [] })),
        apiFetch<{ items: WishlistItem[] }>('/api/wishlist').catch(() => ({ items: [] })),
        apiFetch<{ addresses: Address[] }>('/api/auth/addresses').catch(() => ({ addresses: [] })),
        apiFetch<{ notifications: AppNotification[] }>('/api/auth/notifications').catch(() => ({ notifications: [] })),
        apiFetch<AuthStatusMeta>('/api/auth/status').catch(() => null),
      ]);
      setCart(Array.isArray(cartRes?.items) ? cartRes.items : []);
      setWishlist(Array.isArray(wishRes?.items) ? wishRes.items : []);
      setAddresses(Array.isArray(addrRes?.addresses) ? addrRes.addresses : []);
      setNotifications(Array.isArray(notifRes?.notifications) ? notifRes.notifications : []);
      if (statusRes && typeof statusRes === 'object') setAuthMeta(statusRes);
      showToast(`Signed in as ${loggedUser.name}`, 'success');
    },
    [cart, showToast]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const initial = initialRouteRef.current || parseRouteFromUrl(window.location.pathname, window.location.search);
    const currentUrl = getCurrentRelativeUrl();
    const initialState = buildHistoryState(initial.view, initial.selectedProductId, initial.filters);

    if (initial.needsReplace || currentUrl !== initial.canonicalUrl) {
      window.history.replaceState(initialState, '', initial.canonicalUrl);
    } else if (!isClickKartHistoryState(window.history.state)) {
      window.history.replaceState(initialState, '', currentUrl);
    }

    const handlePopState = () => {
      const parsed = parseRouteFromUrl(window.location.pathname, window.location.search);
      viewRef.current = parsed.view;
      selectedProductIdRef.current = parsed.selectedProductId;
      filtersRef.current = parsed.filters;

      setAuthModalOpen(false);
      setCompareModalOpen(false);
      setView(parsed.view);
      setSelectedProductId(parsed.selectedProductId);
      setFiltersState(parsed.filters);

      if (parsed.needsReplace || getCurrentRelativeUrl() !== parsed.canonicalUrl) {
        window.history.replaceState(
          buildHistoryState(parsed.view, parsed.selectedProductId, parsed.filters),
          '',
          parsed.canonicalUrl
        );
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setUser(null);
    setCart([]);
    setWishlist([]);
    setAddresses([]);
    setNotifications([]);
    setBuyNowItem(null);
    setAuthModalOpen(false);
    setCompareModalOpen(false);

    const nextFilters = { ...defaultFilters };
    viewRef.current = 'home';
    selectedProductIdRef.current = null;
    filtersRef.current = nextFilters;
    setSelectedProductId(null);
    setFiltersState(nextFilters);
    setView('home');

    if (typeof window !== 'undefined' && getCurrentRelativeUrl() !== '/') {
      window.history.replaceState(buildHistoryState('home', null, nextFilters), '', '/');
    }
    showToast('Signed out cleanly', 'info');
  }, [showToast]);

  const navigate = useCallback(
    (
      nextView: AppView,
      opts?: { productId?: string; filters?: Partial<CatalogFilters>; replace?: boolean }
    ) => {
      const nextProductId =
        nextView === 'product'
          ? (opts?.productId !== undefined ? opts.productId : selectedProductIdRef.current) || null
          : null;
      const nextFilters = opts?.filters
        ? { ...defaultFilters, ...opts.filters }
        : filtersRef.current;

      const nextUrl = formatRouteUrl(nextView, {
        productId: nextProductId,
        filters: nextFilters,
      });

      viewRef.current = nextView;
      selectedProductIdRef.current = nextProductId;
      filtersRef.current = nextFilters;

      setAuthModalOpen(false);
      setCompareModalOpen(false);
      setSelectedProductId(nextProductId);
      if (opts?.filters) {
        setFiltersState(nextFilters);
      }
      setView(nextView);

      if (typeof window !== 'undefined') {
        const currentUrl = getCurrentRelativeUrl();
        const nextState = buildHistoryState(nextView, nextProductId, nextFilters);
        if (opts?.replace) {
          window.history.replaceState(nextState, '', nextUrl);
        } else if (nextUrl !== currentUrl) {
          window.history.pushState(nextState, '', nextUrl);
        }
        if (!opts?.replace) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    },
    []
  );

  const setCatalogFilters = useCallback(
    (updater: React.SetStateAction<CatalogFilters>, opts?: { replace?: boolean }) => {
      const prev = filtersRef.current;
      const next = typeof updater === 'function' ? updater(prev) : updater;
      filtersRef.current = next;
      setFiltersState(next);

      if (typeof window !== 'undefined' && viewRef.current === 'catalog') {
        const nextUrl = formatRouteUrl('catalog', { filters: next });
        const currentUrl = getCurrentRelativeUrl();
        if (nextUrl !== currentUrl) {
          const nextState = buildHistoryState('catalog', null, next);
          if (opts?.replace) {
            window.history.replaceState(nextState, '', nextUrl);
          } else {
            window.history.pushState(nextState, '', nextUrl);
          }
        }
      }
    },
    []
  );

  const setFilters: React.Dispatch<React.SetStateAction<CatalogFilters>> = useCallback(
    (updater) => {
      setCatalogFilters(updater, { replace: true });
    },
    [setCatalogFilters]
  );

  const openAuthModal = useCallback((tab: 'login' | 'register' | 'forgot' | 'admin' = 'login') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => setAuthModalOpen(false), []);

  const addToCart = useCallback(
    async (product: Product, qty = 1, color?: string, size?: string) => {
      const selectedColor = color || product.colors?.[0] || 'Standard';
      const selectedSize = size || product.sizes?.[0] || 'Standard';
      if (product.stock < qty) {
        showToast('Insufficient stock available', 'error');
        return;
      }

      if (!user) {
        setCart((prev) => {
          const existing = prev.find(
            (i) => i.productId === product.id && i.selectedColor === selectedColor && i.selectedSize === selectedSize
          );
          if (existing) {
            return prev.map((i) =>
              i.id === existing.id ? { ...i, quantity: Math.min(product.stock, i.quantity + qty) } : i
            );
          }
          return [
            {
              id: `guest_${Date.now()}_${Math.random()}`,
              productId: product.id,
              quantity: qty,
              selectedColor,
              selectedSize,
              product,
            },
            ...prev,
          ];
        });
        showToast(`${product.name} added to cart`, 'success');
        return;
      }

      try {
        await apiFetch('/api/cart', {
          method: 'POST',
          body: JSON.stringify({ productId: product.id, quantity: qty, selectedColor, selectedSize }),
        });
        await refreshCart();
        showToast(`${product.name} added to cart`, 'success');
      } catch (err: any) {
        showToast(err.message || 'Could not add item to cart', 'error');
      }
    },
    [user, refreshCart, showToast]
  );

  const updateCartQty = useCallback(
    async (cartItemId: string, qty: number) => {
      if (qty < 1) return;
      if (!user) {
        setCart((prev) =>
          prev.map((i) => (i.id === cartItemId ? { ...i, quantity: Math.min(i.product.stock, qty) } : i))
        );
        return;
      }
      try {
        await apiFetch(`/api/cart/${cartItemId}`, {
          method: 'PATCH',
          body: JSON.stringify({ quantity: qty }),
        });
        await refreshCart();
      } catch (err: any) {
        showToast(err.message, 'error');
      }
    },
    [user, refreshCart, showToast]
  );

  const removeFromCart = useCallback(
    async (cartItemId: string) => {
      if (!user) {
        setCart((prev) => prev.filter((i) => i.id !== cartItemId));
        return;
      }
      await apiFetch(`/api/cart/${cartItemId}`, { method: 'DELETE' });
      await refreshCart();
    },
    [user, refreshCart]
  );

  const isWishlisted = useCallback(
    (productId: string) => wishlist.some((w) => w.productId === productId),
    [wishlist]
  );

  const toggleWishlist = useCallback(
    async (product: Product) => {
      if (!user) {
        setWishlist((prev) => {
          const exists = prev.some((w) => w.productId === product.id);
          if (exists) {
            showToast('Removed from wishlist', 'info');
            return prev.filter((w) => w.productId !== product.id);
          }
          showToast('Saved to wishlist', 'success');
          return [{ id: `gw_${Date.now()}`, productId: product.id, createdAt: Date.now(), product }, ...prev];
        });
        return;
      }
      const exists = wishlist.some((w) => w.productId === product.id);
      if (exists) {
        await apiFetch(`/api/wishlist/${product.id}`, { method: 'DELETE' });
        showToast('Removed from wishlist', 'info');
      } else {
        await apiFetch('/api/wishlist', { method: 'POST', body: JSON.stringify({ productId: product.id }) });
        showToast('Saved to wishlist', 'success');
      }
      await refreshWishlist();
    },
    [user, wishlist, refreshWishlist, showToast]
  );

  const moveWishlistToCart = useCallback(
    async (product: Product) => {
      await addToCart(product, 1);
      if (!user) {
        setWishlist((prev) => prev.filter((w) => w.productId !== product.id));
      } else {
        await apiFetch(`/api/wishlist/${product.id}`, { method: 'DELETE' });
        await refreshWishlist();
      }
    },
    [addToCart, user, refreshWishlist]
  );

  const markNotificationsRead = useCallback(async () => {
    if (!user) return;
    await apiFetch('/api/auth/notifications/read-all', { method: 'POST' });
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  }, [user]);

  const recordRecentlyViewed = useCallback((product: Product) => {
    setRecentlyViewed((prev) => {
      const filtered = prev.filter((p) => p.id !== product.id);
      return [product, ...filtered].slice(0, 6);
    });
  }, []);

  const toggleCompare = useCallback(
    (product: Product) => {
      setCompareList((prev) => {
        if (prev.some((p) => p.id === product.id)) {
          return prev.filter((p) => p.id !== product.id);
        }
        if (prev.length >= 3) {
          showToast('You can compare up to 3 products at once', 'info');
          return prev;
        }
        showToast(`Added ${product.name} to compare`, 'success');
        return [...prev, product];
      });
    },
    [showToast]
  );

  const cartCount = cart.reduce((sum, i) => sum + i.quantity, 0);
  const cartSubtotal = cart.reduce((sum, i) => sum + (i.product?.discountedPrice ?? 0) * i.quantity, 0);
  const unreadNotifications = notifications.filter((n) => !n.isRead).length;

  return (
    <AppContext.Provider
      value={{
        view,
        navigate,
        selectedProductId,
        filters,
        setFilters,
        setCatalogFilters,
        user,
        authMeta,
        authModalOpen,
        authModalTab,
        openAuthModal,
        closeAuthModal,
        loginSuccess,
        logout,
        refreshUser,
        categories,
        brands,
        banners,
        coupons,
        metaLoading,
        metaError,
        refreshMeta,
        cart,
        cartCount,
        cartSubtotal,
        addToCart,
        updateCartQty,
        removeFromCart,
        refreshCart,
        wishlist,
        isWishlisted,
        toggleWishlist,
        moveWishlistToCart,
        addresses,
        refreshAddresses,
        notifications,
        unreadNotifications,
        refreshNotifications,
        markNotificationsRead,
        recentlyViewed,
        recordRecentlyViewed,
        compareList,
        toggleCompare,
        compareModalOpen,
        setCompareModalOpen,
        buyNowItem,
        setBuyNowItem,
        showToast,
      }}
    >
      {children}
      {/* Toast Notifications */}
      <div className="fixed bottom-32 md:bottom-20 right-4 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-lg shadow-lg border text-sm font-medium transition-all ${
              t.tone === 'error'
                ? 'bg-red-600 text-white border-red-700'
                : t.tone === 'success'
                ? 'bg-slate-900 text-white border-slate-800'
                : 'bg-white text-slate-900 border-slate-200'
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
