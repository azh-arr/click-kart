import { useEffect, useState } from 'react';
import { Filter, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { defaultFilters, useApp } from '../context/AppContext';
import { apiFetch } from '../lib/api';
import type { Product } from '../types';
import { ProductCard } from './ProductCard';

export function CatalogView() {
  const { categories, brands, filters, setCatalogFilters, refreshMeta } = useApp();
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const safeCategories = Array.isArray(categories) ? categories : [];
  const safeBrands = Array.isArray(brands) ? brands : [];
  const safeProducts = Array.isArray(products) ? products : [];
  const selectedCategoryObj = safeCategories.find((c) => c.id === filters.category);

  useEffect(() => {
    setPage(1);
  }, [
    filters.q,
    filters.category,
    filters.subcategory,
    filters.brand,
    filters.minPrice,
    filters.maxPrice,
    filters.minRating,
    filters.minDiscount,
    filters.sort,
    filters.deal,
    filters.trending,
    filters.isNew,
  ]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setFetchError(false);
    const params = new URLSearchParams();
    if (filters.q) params.set('q', filters.q);
    if (filters.category !== 'all') params.set('category', filters.category);
    if (filters.subcategory !== 'all') params.set('subcategory', filters.subcategory);
    if (filters.brand !== 'all') params.set('brand', filters.brand);
    if (filters.minPrice) params.set('minPrice', filters.minPrice);
    if (filters.maxPrice) params.set('maxPrice', filters.maxPrice);
    if (filters.minRating) params.set('minRating', filters.minRating);
    if (filters.minDiscount) params.set('minDiscount', filters.minDiscount);
    if (filters.sort) params.set('sort', filters.sort);
    if (filters.deal) params.set('deal', 'true');
    if (filters.trending) params.set('trending', 'true');
    if (filters.isNew) params.set('isNew', 'true');
    params.set('page', String(page));
    params.set('limit', '12');

    apiFetch<{ products: Product[]; total: number; totalPages: number }>(`/api/catalog/products?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setProducts(Array.isArray(res?.products) ? res.products : []);
        setTotal(typeof res?.total === 'number' ? res.total : 0);
        setTotalPages(typeof res?.totalPages === 'number' && res.totalPages > 0 ? res.totalPages : 1);
      })
      .catch(() => {
        if (!active) return;
        setFetchError(true);
        setProducts([]);
        setTotal(0);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, page, reloadTick]);

  const filterPanel = (
    <div className="space-y-6 text-sm">
      <div className="flex items-center justify-between">
        <span className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
          <Filter className="w-4 h-4 text-teal-700" /> Filters
        </span>
        <button
          onClick={() => setCatalogFilters(defaultFilters)}
          className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
      </div>

      {/* Category */}
      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label className="block text-xs font-semibold text-slate-700">Category</label>
        <select
          value={filters.category}
          onChange={(e) =>
            setCatalogFilters((f) => ({ ...f, category: e.target.value, subcategory: 'all' }))
          }
          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
        >
          <option value="all">All 13 Categories</option>
          {safeCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        {selectedCategoryObj && (
          <select
            value={filters.subcategory}
            onChange={(e) => setCatalogFilters((f) => ({ ...f, subcategory: e.target.value }))}
            className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 mt-2"
          >
            <option value="all">All Subcategories</option>
            {(selectedCategoryObj.subcategories || []).map((sub) => (
              <option key={sub} value={sub}>
                {sub}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Brand */}
      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label className="block text-xs font-semibold text-slate-700">Brand</label>
        <select
          value={filters.brand}
          onChange={(e) => setCatalogFilters((f) => ({ ...f, brand: e.target.value }))}
          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-sm text-slate-900"
        >
          <option value="all">All Verified Brands</option>
          {safeBrands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* Price Range */}
      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label className="block text-xs font-semibold text-slate-700">Price Range (₹)</label>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="0"
            placeholder="Min"
            value={filters.minPrice}
            onChange={(e) =>
              setCatalogFilters((f) => ({ ...f, minPrice: e.target.value }), { replace: true })
            }
            className="h-9 px-2.5 rounded-lg border border-slate-300 text-sm font-mono"
          />
          <input
            type="number"
            min="0"
            placeholder="Max"
            value={filters.maxPrice}
            onChange={(e) =>
              setCatalogFilters((f) => ({ ...f, maxPrice: e.target.value }), { replace: true })
            }
            className="h-9 px-2.5 rounded-lg border border-slate-300 text-sm font-mono"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {[
            { label: 'Under ₹2,000', min: '', max: '2000' },
            { label: '₹2k – ₹15k', min: '2000', max: '15000' },
            { label: '₹15k+', min: '15000', max: '' },
          ].map((preset) => (
            <button
              key={preset.label}
              onClick={() => setCatalogFilters((f) => ({ ...f, minPrice: preset.min, maxPrice: preset.max }))}
              className="px-2 py-1 text-xs rounded border border-slate-200 hover:border-teal-500 text-slate-600"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Rating & Discount */}
      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label className="block text-xs font-semibold text-slate-700">Minimum Rating</label>
        <div className="flex flex-wrap gap-1.5">
          {['', '4.5', '4', '3'].map((val) => (
            <button
              key={val || 'any'}
              onClick={() => setCatalogFilters((f) => ({ ...f, minRating: val }))}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                filters.minRating === val
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
              }`}
            >
              {val ? `${val}★ & up` : 'Any'}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label className="block text-xs font-semibold text-slate-700">Minimum Discount</label>
        <div className="flex flex-wrap gap-1.5">
          {['', '10', '20', '30'].map((val) => (
            <button
              key={val || 'any'}
              onClick={() => setCatalogFilters((f) => ({ ...f, minDiscount: val }))}
              className={`px-2.5 py-1 rounded text-xs font-medium border transition-colors ${
                filters.minDiscount === val
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
              }`}
            >
              {val ? `${val}%+ Off` : 'Any'}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Flags */}
      <div className="space-y-2 border-t border-slate-100 pt-4">
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
          <input
            type="checkbox"
            checked={filters.deal}
            onChange={(e) => setCatalogFilters((f) => ({ ...f, deal: e.target.checked }))}
            className="rounded border-slate-300 text-teal-700"
          />
          Today&apos;s Deals Only
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
          <input
            type="checkbox"
            checked={filters.trending}
            onChange={(e) => setCatalogFilters((f) => ({ ...f, trending: e.target.checked }))}
            className="rounded border-slate-300 text-teal-700"
          />
          Trending Products
        </label>
        <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700">
          <input
            type="checkbox"
            checked={filters.isNew}
            onChange={(e) => setCatalogFilters((f) => ({ ...f, isNew: e.target.checked }))}
            className="rounded border-slate-300 text-teal-700"
          />
          New Arrivals
        </label>
      </div>
    </div>
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 bg-white rounded-xl border border-slate-200 p-5 sticky top-20">
          {filterPanel}
        </aside>

        {/* Main Results */}
        <div className="flex-1 min-w-0 w-full space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display font-bold text-xl text-slate-900">
                {filters.q
                  ? `Search: "${filters.q}"`
                  : selectedCategoryObj
                  ? selectedCategoryObj.name
                  : filters.deal
                  ? "Today's Deals"
                  : 'All Marketplace Products'}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                {total} product{total === 1 ? '' : 's'} matching filters
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setMobileFiltersOpen(true)}
                className="lg:hidden px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-4 h-4" /> Filters
              </button>

              <select
                value={filters.sort}
                onChange={(e) => setCatalogFilters((f) => ({ ...f, sort: e.target.value }))}
                aria-label="Sort products"
                className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
              >
                <option value="popular">Sort: Popularity</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
                <option value="newest">Newest Arrivals</option>
                <option value="rating">Customer Rating</option>
                <option value="discount">Biggest Discount</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="aspect-[4/3] bg-slate-200 animate-pulse" />
                  <div className="p-4 space-y-2">
                    <div className="h-4 w-2/3 bg-slate-200 rounded animate-pulse" />
                    <div className="h-5 w-1/3 bg-slate-200 rounded animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          ) : fetchError ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-4">
              <h2 className="font-display font-bold text-lg text-slate-900">Unable to load products</h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                The ClickKart catalog service is currently unavailable or you are offline. Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={() => {
                  if (safeCategories.length === 0) refreshMeta();
                  setReloadTick((t) => t + 1);
                }}
                className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : safeProducts.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-4">
              <h2 className="font-display font-bold text-lg text-slate-900">No matching products found</h2>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                Try broadening your price range, clearing brand filters, or searching for popular items like Aether Titan, Lumina, or Sneakers.
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <button
                  onClick={() => setCatalogFilters(defaultFilters)}
                  className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
                >
                  Clear All Filters
                </button>
                {['Aether', 'Audio', 'Espresso', 'Sneakers'].map((term) => (
                  <button
                    key={term}
                    onClick={() => setCatalogFilters({ ...defaultFilters, q: term })}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-teal-400"
                  >
                    Try &ldquo;{term}&rdquo;
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
                {safeProducts.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-2 pt-4">
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-mono text-slate-600 px-2">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFiltersOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex justify-end lg:hidden">
          <div className="w-80 max-w-full bg-white h-full overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="font-display font-bold text-base">Filter Catalog</span>
              <button onClick={() => setMobileFiltersOpen(false)} className="p-1 text-slate-500">
                <X className="w-5 h-5" />
              </button>
            </div>
            {filterPanel}
            <button
              onClick={() => setMobileFiltersOpen(false)}
              className="w-full py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
            >
              Show {total} Results
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
