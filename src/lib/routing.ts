export type AppView =
  | 'home'
  | 'catalog'
  | 'product'
  | 'cart'
  | 'wishlist'
  | 'checkout'
  | 'orders'
  | 'account'
  | 'seller'
  | 'admin';

export interface CatalogFilters {
  q: string;
  category: string;
  subcategory: string;
  brand: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
  minDiscount: string;
  sort: string;
  deal: boolean;
  trending: boolean;
  isNew: boolean;
}

export const defaultFilters: CatalogFilters = {
  q: '',
  category: 'all',
  subcategory: 'all',
  brand: 'all',
  minPrice: '',
  maxPrice: '',
  minRating: '',
  minDiscount: '',
  sort: 'popular',
  deal: false,
  trending: false,
  isNew: false,
};

export interface ParsedRoute {
  view: AppView;
  selectedProductId: string | null;
  filters: CatalogFilters;
  canonicalUrl: string;
  needsReplace: boolean;
}

export interface ClickKartHistoryState {
  __clickkart: true;
  view: AppView;
  selectedProductId: string | null;
  filters: CatalogFilters;
}

const STATIC_VIEW_PATHS: Record<Exclude<AppView, 'home' | 'product'>, string> = {
  catalog: '/catalog',
  cart: '/cart',
  wishlist: '/wishlist',
  checkout: '/checkout',
  orders: '/orders',
  account: '/account',
  seller: '/seller',
  admin: '/admin',
};

const PATH_TO_STATIC_VIEW = new Map<string, AppView>(
  Object.entries(STATIC_VIEW_PATHS).map(([view, routePath]) => [routePath, view as AppView])
);

const VALID_SORT_VALUES = new Set(['popular', 'price_asc', 'price_desc', 'newest', 'rating', 'discount']);

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function normalizeTextParam(value: string | null, fallback = ''): string {
  if (typeof value !== 'string') return fallback;
  return value.trim();
}

function parseBooleanParam(value: string | null): boolean {
  if (!value) return false;
  const lowered = value.trim().toLowerCase();
  return lowered === 'true' || lowered === '1';
}

function normalizeNumericParam(value: string | null): string {
  const trimmed = normalizeTextParam(value);
  if (!trimmed) return '';
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) return '';
  return trimmed;
}

export function parseCatalogSearch(search: string): { filters: CatalogFilters; hadMalformedParams: boolean } {
  const filters: CatalogFilters = { ...defaultFilters };
  let hadMalformedParams = false;

  if (!search || search === '?') {
    return { filters, hadMalformedParams };
  }

  try {
    const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
    const q = normalizeTextParam(params.get('q'));
    if (q) filters.q = q;

    const category = normalizeTextParam(params.get('category'), 'all');
    if (category) filters.category = category;

    const subcategory = normalizeTextParam(params.get('subcategory'), 'all');
    if (subcategory) filters.subcategory = subcategory;

    const brand = normalizeTextParam(params.get('brand'), 'all');
    if (brand) filters.brand = brand;

    const minPriceRaw = params.get('minPrice');
    if (minPriceRaw !== null) {
      const normalized = normalizeNumericParam(minPriceRaw);
      if (minPriceRaw.trim() !== '' && normalized === '') hadMalformedParams = true;
      filters.minPrice = normalized;
    }

    const maxPriceRaw = params.get('maxPrice');
    if (maxPriceRaw !== null) {
      const normalized = normalizeNumericParam(maxPriceRaw);
      if (maxPriceRaw.trim() !== '' && normalized === '') hadMalformedParams = true;
      filters.maxPrice = normalized;
    }

    const minRatingRaw = params.get('minRating');
    if (minRatingRaw !== null) {
      const normalized = normalizeNumericParam(minRatingRaw);
      if (minRatingRaw.trim() !== '' && normalized === '') hadMalformedParams = true;
      filters.minRating = normalized;
    }

    const minDiscountRaw = params.get('minDiscount');
    if (minDiscountRaw !== null) {
      const normalized = normalizeNumericParam(minDiscountRaw);
      if (minDiscountRaw.trim() !== '' && normalized === '') hadMalformedParams = true;
      filters.minDiscount = normalized;
    }

    const sortRaw = normalizeTextParam(params.get('sort'), 'popular');
    if (VALID_SORT_VALUES.has(sortRaw)) {
      filters.sort = sortRaw;
    } else if (sortRaw !== 'popular') {
      hadMalformedParams = true;
    }

    filters.deal = parseBooleanParam(params.get('deal'));
    filters.trending = parseBooleanParam(params.get('trending'));
    filters.isNew = parseBooleanParam(params.get('isNew'));
  } catch {
    return { filters: { ...defaultFilters }, hadMalformedParams: true };
  }

  return { filters, hadMalformedParams };
}

export function serializeCatalogFilters(filters: Partial<CatalogFilters> | undefined): string {
  if (!filters) return '';
  const merged: CatalogFilters = { ...defaultFilters, ...filters };
  const params = new URLSearchParams();

  const q = merged.q.trim();
  if (q) params.set('q', q);
  if (merged.category && merged.category !== 'all') params.set('category', merged.category.trim());
  if (merged.subcategory && merged.subcategory !== 'all') params.set('subcategory', merged.subcategory.trim());
  if (merged.brand && merged.brand !== 'all') params.set('brand', merged.brand.trim());
  if (merged.minPrice.trim()) params.set('minPrice', merged.minPrice.trim());
  if (merged.maxPrice.trim()) params.set('maxPrice', merged.maxPrice.trim());
  if (merged.minRating.trim()) params.set('minRating', merged.minRating.trim());
  if (merged.minDiscount.trim()) params.set('minDiscount', merged.minDiscount.trim());
  if (merged.sort && merged.sort !== 'popular' && VALID_SORT_VALUES.has(merged.sort)) {
    params.set('sort', merged.sort);
  }
  if (merged.deal) params.set('deal', 'true');
  if (merged.trending) params.set('trending', 'true');
  if (merged.isNew) params.set('isNew', 'true');

  const query = params.toString();
  return query ? `?${query}` : '';
}

export function formatRouteUrl(
  view: AppView,
  opts?: { productId?: string | null; filters?: Partial<CatalogFilters> }
): string {
  switch (view) {
    case 'home':
      return '/';
    case 'catalog':
      return `/catalog${serializeCatalogFilters(opts?.filters)}`;
    case 'product': {
      const id = typeof opts?.productId === 'string' ? opts.productId.trim() : '';
      return id ? `/product/${encodeURIComponent(id)}` : '/product';
    }
    default:
      return STATIC_VIEW_PATHS[view] || '/';
  }
}

export function parseRouteFromUrl(pathname: string, search = ''): ParsedRoute {
  const safePath = typeof pathname === 'string' && pathname.startsWith('/') ? pathname : '/';
  const safeSearch = typeof search === 'string' ? search : '';

  // Collapse repeated slashes and strip trailing slash (except root "/")
  let normalizedPath = safePath.replace(/\/{2,}/g, '/');
  if (normalizedPath.length > 1 && normalizedPath.endsWith('/')) {
    normalizedPath = normalizedPath.slice(0, -1);
  }
  const pathWasAdjusted = normalizedPath !== safePath;

  if (normalizedPath === '/' || normalizedPath === '/index.html') {
    const needsReplace = normalizedPath !== '/' || safeSearch !== '';
    return {
      view: 'home',
      selectedProductId: null,
      filters: { ...defaultFilters },
      canonicalUrl: '/',
      needsReplace,
    };
  }

  if (normalizedPath === '/catalog') {
    const { filters, hadMalformedParams } = parseCatalogSearch(safeSearch);
    const canonicalUrl = formatRouteUrl('catalog', { filters });
    return {
      view: 'catalog',
      selectedProductId: null,
      filters,
      canonicalUrl,
      needsReplace: pathWasAdjusted || hadMalformedParams,
    };
  }

  if (normalizedPath === '/product') {
    return {
      view: 'product',
      selectedProductId: null,
      filters: { ...defaultFilters },
      canonicalUrl: '/product',
      needsReplace: pathWasAdjusted || safeSearch !== '',
    };
  }

  if (normalizedPath.startsWith('/product/')) {
    const segments = normalizedPath.slice('/product/'.length).split('/');
    if (segments.length !== 1 || !segments[0]) {
      return {
        view: 'home',
        selectedProductId: null,
        filters: { ...defaultFilters },
        canonicalUrl: '/',
        needsReplace: true,
      };
    }

    const decodedId = safeDecodeURIComponent(segments[0]);
    const trimmedId = decodedId ? decodedId.trim() : '';
    if (!trimmedId || trimmedId === 'undefined' || trimmedId === 'null' || trimmedId.includes('/')) {
      return {
        view: 'product',
        selectedProductId: null,
        filters: { ...defaultFilters },
        canonicalUrl: '/product',
        needsReplace: true,
      };
    }

    const canonicalUrl = formatRouteUrl('product', { productId: trimmedId });
    return {
      view: 'product',
      selectedProductId: trimmedId,
      filters: { ...defaultFilters },
      canonicalUrl,
      needsReplace: pathWasAdjusted || `${safePath}` !== canonicalUrl,
    };
  }

  const staticView = PATH_TO_STATIC_VIEW.get(normalizedPath);
  if (staticView) {
    return {
      view: staticView,
      selectedProductId: null,
      filters: { ...defaultFilters },
      canonicalUrl: normalizedPath,
      needsReplace: pathWasAdjusted,
    };
  }

  // Unknown route safely resolves to Home
  return {
    view: 'home',
    selectedProductId: null,
    filters: { ...defaultFilters },
    canonicalUrl: '/',
    needsReplace: true,
  };
}

export function getCurrentRelativeUrl(): string {
  if (typeof window === 'undefined') return '/';
  return `${window.location.pathname}${window.location.search}`;
}

export function buildHistoryState(
  view: AppView,
  selectedProductId: string | null,
  filters: CatalogFilters
): ClickKartHistoryState {
  return {
    __clickkart: true,
    view,
    selectedProductId,
    filters: { ...filters },
  };
}

export function isClickKartHistoryState(value: unknown): value is ClickKartHistoryState {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Partial<ClickKartHistoryState>).__clickkart === true
  );
}
