import { useEffect, useState } from 'react';
import {
  Armchair,
  ArrowRight,
  Baby,
  BookOpen,
  Car,
  ChevronLeft,
  ChevronRight,
  Coffee,
  Dumbbell,
  Laptop,
  Shirt,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Utensils,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import type { Product } from '../types';
import { ProductCard } from './ProductCard';

const CATEGORY_ICONS: Record<string, any> = {
  cat_mobiles: Smartphone,
  cat_computers: Laptop,
  cat_fashion: ShoppingBag,
  cat_mens: Shirt,
  cat_womens: Shirt,
  cat_home: Armchair,
  cat_kitchen: Utensils,
  cat_beauty: Sparkles,
  cat_books: BookOpen,
  cat_sports: Dumbbell,
  cat_toys: Baby,
  cat_grocery: Coffee,
  cat_auto: Car,
};

type ShowcaseTab = 'deals' | 'bestsellers' | 'trending' | 'new' | 'recommended';

export function HomeView() {
  const {
    categories,
    brands,
    banners,
    coupons,
    recentlyViewed,
    navigate,
    refreshMeta,
    metaLoading,
    metaError,
  } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [activeSlide, setActiveSlide] = useState(0);
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('deals');

  const safeCategories = Array.isArray(categories) ? categories : [];
  const safeBrands = Array.isArray(brands) ? brands : [];
  const safeBanners = Array.isArray(banners) ? banners : [];
  const safeCoupons = Array.isArray(coupons) ? coupons : [];
  const safeRecentlyViewed = Array.isArray(recentlyViewed) ? recentlyViewed : [];
  const safeProducts = Array.isArray(products) ? products : [];

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFetchError(false);
    apiFetch<{ products: Product[] }>('/api/catalog/products?limit=48')
      .then((res) => {
        if (active) setProducts(Array.isArray(res?.products) ? res.products : []);
      })
      .catch(() => {
        if (active) {
          setFetchError(true);
          setProducts([]);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  useEffect(() => {
    if (safeBanners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlide((s) => (s + 1) % safeBanners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [safeBanners.length]);

  const currentBanner = safeBanners[activeSlide] || safeBanners[0];

  const tabProducts = (() => {
    switch (activeTab) {
      case 'deals':
        return safeProducts.filter((p) => p.isDeal).slice(0, 8);
      case 'bestsellers':
        return [...safeProducts].sort((a, b) => b.salesCount - a.salesCount).slice(0, 8);
      case 'trending':
        return safeProducts.filter((p) => p.isTrending).slice(0, 8);
      case 'new':
        return safeProducts.filter((p) => p.isNew).slice(0, 8);
      case 'recommended':
        return [...safeProducts].sort((a, b) => b.rating - a.rating).slice(0, 8);
    }
  })();

  return (
    <div className="space-y-10 pb-12">
      {/* Slim 13-Category Strip */}
      {safeCategories.length > 0 && (
        <section aria-label="Product Categories" className="bg-white border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {safeCategories.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.id] || ShoppingBag;
              return (
                <button
                  key={cat.id}
                  onClick={() => navigate('catalog', { filters: { category: cat.id } })}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-teal-50 hover:text-teal-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <Icon className="w-4 h-4 text-teal-700 shrink-0" />
                  <span>{cat.name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Storefront Hero Slider */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        {currentBanner ? (
          <div className="relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 shadow-sm min-h-[340px] lg:min-h-[420px] grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-6 p-8 sm:p-12 flex flex-col justify-center bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 text-white z-10">
              <div className="text-xs font-semibold text-yellow-300 tracking-wide mb-3">
                Shop Smart · Shop Everything
              </div>
              <h1 className="font-display font-bold text-3xl sm:text-4xl lg:text-5xl leading-tight tracking-tight">
                {currentBanner.title}
              </h1>
              <p className="mt-4 text-sm sm:text-base text-teal-100 leading-relaxed max-w-lg">
                {currentBanner.subtitle}
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <button
                  onClick={() =>
                    navigate('catalog', {
                      filters: currentBanner.targetCategory ? { category: currentBanner.targetCategory } : {},
                    })
                  }
                  className="px-5 py-3 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-teal-950 text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <span>{currentBanner.ctaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => navigate('catalog', { filters: { deal: true } })}
                  className="px-5 py-3 rounded-lg bg-white/10 hover:bg-white/20 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  View All Deals
                </button>
              </div>

              {safeCoupons.length > 0 && (
                <div className="mt-6 pt-4 border-t border-white/15 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-teal-200">
                  <span>Active Offer Codes:</span>
                  {safeCoupons.slice(0, 3).map((c) => (
                    <span key={c.id} className="font-mono font-semibold text-yellow-300">
                      {c.code}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-6 relative min-h-[240px] lg:h-full bg-slate-100">
              <img
                src={currentBanner.imageUrl}
                alt={currentBanner.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent lg:hidden" />
            </div>

            {safeBanners.length > 1 && (
              <>
                <button
                  onClick={() => setActiveSlide((s) => (s - 1 + safeBanners.length) % safeBanners.length)}
                  aria-label="Previous promotional slide"
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  onClick={() => setActiveSlide((s) => (s + 1) % safeBanners.length)}
                  aria-label="Next promotional slide"
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-white text-slate-900 flex items-center justify-center shadow"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
                <div className="absolute bottom-4 right-5 z-20 flex items-center gap-1.5">
                  {safeBanners.map((b, idx) => (
                    <button
                      key={b.id}
                      onClick={() => setActiveSlide(idx)}
                      aria-label={`Slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeSlide ? 'w-6 bg-yellow-400' : 'w-2 bg-white/60 hover:bg-white'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        ) : fetchError || metaError ? (
          <div className="rounded-2xl bg-white border border-slate-200 p-8 sm:p-12 text-center space-y-3 shadow-xs">
            <h1 className="font-display font-bold text-2xl text-slate-900">Unable to load storefront</h1>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              {metaError ||
                'The ClickKart marketplace service is temporarily unavailable or you are offline. Check your connection and try again.'}
            </p>
            <button
              type="button"
              onClick={() => {
                refreshMeta();
                setReloadTick((t) => t + 1);
              }}
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
            >
              Retry Loading
            </button>
          </div>
        ) : metaLoading ? (
          <div className="h-80 rounded-2xl bg-slate-200 animate-pulse" />
        ) : (
          <div className="rounded-2xl bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 text-white p-8 sm:p-12 flex flex-col items-start justify-center min-h-[260px]">
            <div className="text-xs font-semibold text-yellow-300 tracking-wide mb-2">
              Shop Smart · Shop Everything
            </div>
            <h1 className="font-display font-bold text-3xl sm:text-4xl">Welcome to ClickKart</h1>
            <p className="mt-2 text-sm text-teal-100 max-w-lg">
              Explore curated products across electronics, home, fashion, and everyday essentials.
            </p>
            <button
              onClick={() => navigate('catalog', { filters: {} })}
              className="mt-6 px-5 py-2.5 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-teal-950 text-sm font-bold inline-flex items-center gap-2"
            >
              <span>Browse Catalog</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </section>

      {/* Curated Product Discovery Tabs */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="font-display font-bold text-2xl text-slate-900">Curated Marketplace Picks</h2>
            <p className="text-sm text-slate-500 mt-0.5">
              Verified catalog selections · Clearly tagged sample listings and live seller products
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'deals', label: "Today's Deals" },
                { id: 'bestsellers', label: 'Best Sellers' },
                { id: 'trending', label: 'Trending' },
                { id: 'new', label: 'New Arrivals' },
                { id: 'recommended', label: 'Recommended' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-white text-teal-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <div className="aspect-[4/3] bg-slate-200 animate-pulse" />
                <div className="p-4 space-y-2.5">
                  <div className="h-3 w-1/2 bg-slate-200 rounded animate-pulse" />
                  <div className="h-5 w-4/5 bg-slate-200 rounded animate-pulse" />
                  <div className="h-4 w-1/3 bg-slate-200 rounded animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : (fetchError || metaError) && safeProducts.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              Catalog is currently unavailable while disconnected from the ClickKart backend.
            </p>
            <button
              type="button"
              onClick={() => {
                refreshMeta();
                setReloadTick((t) => t + 1);
              }}
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : tabProducts.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No products available in this collection right now.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {tabProducts.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}

        <div className="flex justify-center pt-2">
          <button
            onClick={() => navigate('catalog', { filters: {} })}
            className="px-6 py-2.5 rounded-lg border border-slate-300 bg-white hover:border-teal-600 hover:text-teal-700 text-sm font-semibold text-slate-800 inline-flex items-center gap-2 transition-colors"
          >
            <span>Browse Complete Catalog</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* Recently Viewed (Appears dynamically as user browses) */}
      {safeRecentlyViewed.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-xl text-slate-900">Recently Viewed</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {safeRecentlyViewed.slice(0, 4).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Brand Collections & Category Directory */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-xl text-slate-900">Featured Brand Collections</h2>
            <button
              onClick={() => navigate('catalog', { filters: {} })}
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              All Brands
            </button>
          </div>
          {safeBrands.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">Brand collections will appear once the catalog loads.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {safeBrands.slice(0, 6).map((b) => (
                <button
                  key={b.id}
                  onClick={() => navigate('catalog', { filters: { brand: b.id } })}
                  className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 px-2 rounded-lg transition-colors"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">{b.name}</div>
                    <div className="text-xs text-slate-500">{b.tagline}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-xl text-slate-900">Shop by Department</h2>
            <span className="text-xs text-slate-500 font-mono">{safeCategories.length} Categories</span>
          </div>
          {safeCategories.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">Departments will appear once the catalog loads.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {safeCategories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => navigate('catalog', { filters: { category: cat.id } })}
                  className="p-3.5 rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 text-left transition-colors"
                >
                  <div className="text-sm font-semibold text-slate-900">{cat.name}</div>
                  <div className="text-xs text-slate-500 mt-1 truncate">
                    {(cat.subcategories || []).join(' · ')}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
