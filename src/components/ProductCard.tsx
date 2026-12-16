import React from 'react';
import { GitCompareArrows, Heart, ShoppingCart, Star } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../lib/api';
import type { Product } from '../types';
import { ProductVisual } from './ProductVisual';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { navigate, addToCart, isWishlisted, toggleWishlist, compareList, toggleCompare } = useApp();
  const wishlisted = isWishlisted(product.id);
  const compared = compareList.some((p) => p.id === product.id);

  const handleOpen = () => {
    navigate('product', { productId: product.id });
  };

  const handleAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    addToCart(product, 1);
  };

  const handleWishlist = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleWishlist(product);
  };

  const handleCompare = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleCompare(product);
  };

  return (
    <article
      onClick={handleOpen}
      className="group bg-white rounded-xl border border-slate-200 hover:border-teal-300 hover:shadow-md transition-all duration-200 hover:-translate-y-0.5 flex flex-col overflow-hidden cursor-pointer"
    >
      {/* 4:3 Studio Visual Surface */}
      <div className="relative aspect-[4/3] bg-slate-100 overflow-hidden">
        <ProductVisual
          src={product.images?.[0] || ''}
          alt={product.name}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />

        {/* Maximum 1 subtle corner tag (no badge spam) */}
        {product.discountPercent > 0 && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-yellow-400 text-teal-950 text-xs font-bold font-mono">
            {product.discountPercent}% OFF
          </span>
        )}

        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
          <button
            onClick={handleWishlist}
            aria-label={wishlisted ? 'Remove from wishlist' : 'Add to wishlist'}
            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
              wishlisted
                ? 'bg-red-50 border-red-200 text-red-600'
                : 'bg-white/90 border-slate-200 text-slate-600 hover:text-red-600'
            }`}
          >
            <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
          </button>
          <button
            onClick={handleCompare}
            aria-label="Compare product"
            title="Compare product"
            className={`w-8 h-8 rounded-lg flex items-center justify-center border transition-colors ${
              compared
                ? 'bg-teal-600 border-teal-700 text-white'
                : 'bg-white/90 border-slate-200 text-slate-600 hover:text-teal-700'
            }`}
          >
            <GitCompareArrows className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Structured Content */}
      <div className="p-4 flex flex-col flex-1 justify-between gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 mb-1">
            <span className="truncate font-medium">
              {product.brandName} · {product.categoryName}
            </span>
            {product.isDemo && <span className="text-[11px] text-slate-400 shrink-0">Sample</span>}
          </div>

          <h3 className="font-display font-semibold text-base text-slate-900 leading-snug line-clamp-2 group-hover:text-teal-700 transition-colors">
            {product.name}
          </h3>

          <div className="flex items-center gap-2 mt-1.5 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-900 font-mono">
              <Star className="w-3.5 h-3.5 fill-yellow-400 text-yellow-500" />
              {(product.rating ?? 0).toFixed(1)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-slate-500 font-mono">{product.reviewCount} reviews</span>
            {product.stock <= 5 && product.stock > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-700 font-medium">Only {product.stock} left</span>
              </>
            )}
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-lg font-bold font-mono text-slate-900">
              {formatINR(product.discountedPrice)}
            </span>
            {product.originalPrice > product.discountedPrice && (
              <span className="text-xs font-mono text-slate-400 line-through">
                {formatINR(product.originalPrice)}
              </span>
            )}
          </div>

          <button
            onClick={handleAdd}
            disabled={product.stock === 0}
            className="px-3 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{product.stock === 0 ? 'Out of Stock' : 'Add'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
