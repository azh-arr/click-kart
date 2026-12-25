import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  GitCompareArrows,
  Heart,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShoppingCart,
  Star,
  Store,
  Truck,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatDate, formatINR } from '../lib/api';
import type { Product, Review } from '../types';
import { ProductCard } from './ProductCard';
import { ProductVisual } from './ProductVisual';

export function ProductDetailView() {
  const {
    selectedProductId,
    navigate,
    addToCart,
    setBuyNowItem,
    isWishlisted,
    toggleWishlist,
    compareList,
    toggleCompare,
    recordRecentlyViewed,
    user,
    openAuthModal,
    showToast,
  } = useApp();

  const [product, setProduct] = useState<Product | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [activeImage, setActiveImage] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState({ x: 50, y: 50 });
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedSize, setSelectedSize] = useState('');
  const [qty, setQty] = useState(1);

  // Review form
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revComment, setRevComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (!selectedProductId) {
      setProduct(null);
      setReviews([]);
      setRelated([]);
      setFetchError('Product link is missing or invalid.');
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setFetchError(null);
    setActiveImage(0);
    setZoomed(false);
    setQty(1);

    apiFetch<{ product: Product; reviews: Review[]; related: Product[] }>(
      `/api/catalog/products/${encodeURIComponent(selectedProductId)}`
    )
      .then((res) => {
        if (!active) return;
        const prod = res?.product;
        if (!prod || !prod.id) {
          setProduct(null);
          setReviews([]);
          setRelated([]);
          setFetchError('Product details could not be loaded.');
          return;
        }
        setProduct(prod);
        setReviews(Array.isArray(res.reviews) ? res.reviews : []);
        setRelated(Array.isArray(res.related) ? res.related : []);
        setSelectedColor(Array.isArray(prod.colors) && prod.colors[0] ? prod.colors[0] : 'Standard');
        setSelectedSize(Array.isArray(prod.sizes) && prod.sizes[0] ? prod.sizes[0] : 'Standard');
        recordRecentlyViewed(prod);
      })
      .catch((err: any) => {
        if (active) {
          setProduct(null);
          setReviews([]);
          setRelated([]);
          setFetchError(err?.message || 'Unable to load product details right now.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedProductId, recordRecentlyViewed, reloadTick]);

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!zoomed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    setZoomOrigin({ x, y });
  };

  const handleBuyNow = () => {
    if (!product) return;
    setBuyNowItem({
      product,
      quantity: qty,
      selectedColor,
      selectedSize,
    });
    if (!user) {
      openAuthModal('login');
      return;
    }
    navigate('checkout');
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    if (!user) {
      openAuthModal('login');
      return;
    }
    setSubmittingReview(true);
    try {
      const res = await apiFetch<{ review: Review }>(`/api/catalog/products/${product.id}/reviews`, {
        method: 'POST',
        body: JSON.stringify({ rating: revRating, title: revTitle, comment: revComment }),
      });
      setReviews((prev) => [res.review, ...prev]);
      setRevTitle('');
      setRevComment('');
      showToast('Review published successfully', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-6 aspect-[4/3] bg-slate-200 rounded-2xl animate-pulse" />
        <div className="lg:col-span-6 space-y-4">
          <div className="h-8 w-3/4 bg-slate-200 rounded animate-pulse" />
          <div className="h-6 w-1/3 bg-slate-200 rounded animate-pulse" />
          <div className="h-32 w-full bg-slate-200 rounded animate-pulse" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display font-bold text-2xl">Product unavailable</h1>
        {fetchError && <p className="text-sm text-slate-600">{fetchError}</p>}
        <div className="flex items-center justify-center gap-3">
          {fetchError && selectedProductId && (
            <button
              type="button"
              onClick={() => setReloadTick((t) => t + 1)}
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold"
            >
              Retry
            </button>
          )}
          <button
            onClick={() => navigate('catalog', { filters: {} })}
            className="px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold"
          >
            Back to Catalog
          </button>
        </div>
      </div>
    );
  }

  const productImages = Array.isArray(product.images) ? product.images : [];
  const productColors = Array.isArray(product.colors) ? product.colors : [];
  const productSizes = Array.isArray(product.sizes) ? product.sizes : [];
  const productSpecs = product.specs && typeof product.specs === 'object' ? product.specs : {};
  const wishlisted = isWishlisted(product.id);
  const compared = compareList.some((p) => p.id === product.id);
  const savings = Math.max(0, product.originalPrice - product.discountedPrice);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-12">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-slate-500">
        <button
          onClick={() => navigate('catalog', { filters: {} })}
          className="inline-flex items-center gap-1 hover:text-teal-700 font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Catalog
        </button>
        <span>/</span>
        <button
          onClick={() => navigate('catalog', { filters: { category: product.categoryId } })}
          className="hover:text-teal-700"
        >
          {product.categoryName}
        </button>
        <span>/</span>
        <span className="text-slate-900 font-medium truncate">{product.name}</span>
      </div>

      {/* Main Split: Sticky Gallery + Contiguous Purchase Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Gallery */}
        <div className="lg:col-span-6 lg:sticky lg:top-20 space-y-3">
          <div
            onClick={() => setZoomed((z) => !z)}
            onMouseMove={handleMouseMove}
            onMouseLeave={() => setZoomed(false)}
            className="relative aspect-[4/3] bg-white rounded-2xl border border-slate-200 overflow-hidden cursor-zoom-in"
          >
            <div
              className="w-full h-full transition-transform duration-150"
              style={
                zoomed
                  ? {
                      transform: 'scale(1.85)',
                      transformOrigin: `${zoomOrigin.x}% ${zoomOrigin.y}%`,
                    }
                  : undefined
              }
            >
              <ProductVisual src={productImages[activeImage] || productImages[0] || ''} alt={product.name} />
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomed((z) => !z);
              }}
              className="absolute bottom-3 right-3 px-2.5 py-1.5 rounded-lg bg-white/90 border border-slate-200 text-xs font-medium text-slate-700 flex items-center gap-1 shadow-sm"
            >
              <ZoomIn className="w-3.5 h-3.5" /> {zoomed ? 'Reset Zoom' : 'Click to Zoom'}
            </button>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {productImages.map((img, idx) => (
              <button
                key={idx}
                onClick={() => setActiveImage(idx)}
                className={`w-20 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-colors ${
                  activeImage === idx ? 'border-teal-700' : 'border-slate-200 hover:border-slate-400'
                }`}
              >
                <ProductVisual src={img} alt={`${product.name} view ${idx + 1}`} />
              </button>
            ))}
          </div>
        </div>

        {/* Purchase Module */}
        <div className="lg:col-span-6 bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2">
              <span className="font-semibold text-teal-700">{product.brandName}</span>
              <span>·</span>
              <span>{product.subcategory}</span>
              <span>·</span>
              <span>{product.isDemo ? 'Demo Sample Listing' : 'Live Seller Listing'}</span>
            </div>

            <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 leading-tight">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-3 mt-3 text-sm">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold font-mono text-xs border border-emerald-200">
                <Star className="w-3.5 h-3.5 fill-emerald-600 text-emerald-600" />
                {product.rating.toFixed(1)}
              </span>
              <span className="text-slate-500 text-xs font-mono">
                {reviews.length} Verified Reviews · {product.salesCount} Sold
              </span>
            </div>
          </div>

          {/* Price Block */}
          <div className="py-4 border-y border-slate-100 space-y-1">
            <div className="flex items-baseline gap-3">
              <span className="text-3xl font-bold font-mono text-slate-900">
                {formatINR(product.discountedPrice)}
              </span>
              {product.originalPrice > product.discountedPrice && (
                <>
                  <span className="text-base font-mono text-slate-400 line-through">
                    {formatINR(product.originalPrice)}
                  </span>
                  <span className="text-sm font-bold font-mono text-emerald-700">
                    {product.discountPercent}% off · Save {formatINR(savings)}
                  </span>
                </>
              )}
            </div>
            <p className="text-xs text-slate-500">Inclusive of all taxes · Free delivery on orders ₹999+</p>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed">{product.description}</p>

          {/* Variations */}
          <div className="space-y-4">
            {productColors.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Color / Finish: <span className="text-slate-900">{selectedColor}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {productColors.map((c) => (
                    <button
                      key={c}
                      onClick={() => setSelectedColor(c)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        selectedColor === c
                          ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {productSizes.length > 0 && (
              <div>
                <div className="text-xs font-semibold text-slate-700 mb-2">
                  Variant / Size: <span className="text-slate-900">{selectedSize}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {productSizes.map((s) => (
                    <button
                      key={s}
                      onClick={() => setSelectedSize(s)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        selectedSize === s
                          ? 'border-teal-700 bg-teal-50 text-teal-800 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quantity & Stock */}
            <div className="flex items-center gap-4">
              <div className="flex items-center border border-slate-300 rounded-lg">
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="p-2.5 text-slate-600 hover:text-slate-900"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-3 text-sm font-mono font-semibold">{qty}</span>
                <button
                  onClick={() => setQty((q) => Math.min(Math.min(10, product.stock), q + 1))}
                  aria-label="Increase quantity"
                  className="p-2.5 text-slate-600 hover:text-slate-900"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <span
                className={`text-xs font-semibold ${
                  product.stock > 5 ? 'text-emerald-700' : product.stock > 0 ? 'text-amber-700' : 'text-red-600'
                }`}
              >
                {product.stock > 0 ? `${product.stock} units in stock` : 'Currently out of stock'}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <button
              disabled={product.stock === 0}
              onClick={() => addToCart(product, qty, selectedColor, selectedSize)}
              className="py-3 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <ShoppingCart className="w-4 h-4" /> Add to Cart
            </button>
            <button
              disabled={product.stock === 0}
              onClick={handleBuyNow}
              className="py-3 px-4 rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:bg-slate-200 text-teal-950 text-sm font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Zap className="w-4 h-4" /> Buy Now
            </button>
          </div>

          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={() => toggleWishlist(product)}
              className={`flex-1 py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                wishlisted
                  ? 'border-red-200 bg-red-50 text-red-700'
                  : 'border-slate-200 text-slate-700 hover:border-slate-400'
              }`}
            >
              <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
              {wishlisted ? 'Saved in Wishlist' : 'Save to Wishlist'}
            </button>
            <button
              onClick={() => toggleCompare(product)}
              className={`flex-1 py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                compared
                  ? 'border-teal-600 bg-teal-50 text-teal-700'
                  : 'border-slate-200 text-slate-700 hover:border-slate-400'
              }`}
            >
              <GitCompareArrows className="w-4 h-4" />
              {compared ? 'Added to Compare' : 'Compare Specs'}
            </button>
          </div>

          {/* Fulfillment & Seller Metadata */}
          <div className="bg-slate-50 rounded-xl border border-slate-200/80 p-4 space-y-2.5 text-xs text-slate-700">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>{product.deliveryInfo}</span>
            </div>
            <div className="flex items-start gap-2.5">
              <RotateCcw className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>{product.returnPolicy}</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Store className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
              <span>
                Sold by <strong className="text-slate-900">{product.sellerName}</strong> ({product.sellerRating?.toFixed(1)}★ Seller Rating)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Specifications & Reviews */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Tech Specs */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-display font-bold text-xl text-slate-900">Technical Specifications</h2>
          <dl className="divide-y divide-slate-100 text-sm">
            {Object.entries(productSpecs).map(([k, v]) => (
              <div key={k} className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 font-medium">{k}</dt>
                <dd className="text-slate-900 font-medium text-right">{v}</dd>
              </div>
            ))}
            {Object.keys(productSpecs).length === 0 && (
              <p className="text-slate-500 text-sm py-2">Standard manufacturer specifications included in packaging.</p>
            )}
          </dl>
        </div>

        {/* Customer Reviews */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-xl text-slate-900">Customer Reviews</h2>
            <span className="text-sm font-mono font-semibold text-slate-700">
              {(product.rating ?? 0).toFixed(1)} / 5.0 ({reviews.length})
            </span>
          </div>

          <form onSubmit={handleSubmitReview} className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">Write a Customer Review</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    type="button"
                    key={star}
                    onClick={() => setRevRating(star)}
                    className="p-0.5"
                    aria-label={`Rate ${star} stars`}
                  >
                    <Star
                      className={`w-4 h-4 ${
                        star <= revRating ? 'fill-yellow-400 text-yellow-500' : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>
            <input
              type="text"
              required
              placeholder="Review headline (e.g., Great battery life)"
              value={revTitle}
              onChange={(e) => setRevTitle(e.target.value)}
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
            />
            <textarea
              required
              rows={2}
              placeholder="Share your experience with build quality, fit, and delivery..."
              value={revComment}
              onChange={(e) => setRevComment(e.target.value)}
              className="w-full p-3 rounded-lg border border-slate-300 bg-white text-sm"
            />
            <button
              type="submit"
              disabled={submittingReview}
              className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
            >
              {submittingReview ? 'Submitting...' : user ? 'Post Review' : 'Sign In to Review'}
            </button>
          </form>

          <div className="divide-y divide-slate-100">
            {reviews.length === 0 ? (
              <p className="text-sm text-slate-500 py-4">No reviews yet. Be the first to review this product.</p>
            ) : (
              reviews.map((rv) => (
                <div key={rv.id} className="py-4 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-xs font-mono font-bold">
                        {rv.rating}★
                      </span>
                      <span className="font-semibold text-sm text-slate-900">{rv.title}</span>
                    </div>
                    <span className="text-xs text-slate-400 font-mono">{formatDate(rv.createdAt)}</span>
                  </div>
                  <p className="text-sm text-slate-700">{rv.comment}</p>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{rv.userName}</span>
                    {rv.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <Check className="w-3.5 h-3.5" /> Verified Buyer
                      </span>
                    )}
                    {!rv.verifiedPurchase && (
                      <span className="inline-flex items-center gap-1 text-slate-400">
                        <ShieldCheck className="w-3.5 h-3.5" /> Community Member
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-4">
          <h2 className="font-display font-bold text-xl text-slate-900">Related Products</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
