import { Heart, ShoppingCart, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../lib/api';
import { ProductVisual } from './ProductVisual';

export function WishlistView() {
  const { wishlist, toggleWishlist, moveWishlistToCart, navigate } = useApp();

  if (wishlist.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
          <Heart className="w-8 h-8" />
        </div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Your wishlist is empty</h1>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Save products you want to track for price drops or buy later.
        </p>
        <button
          onClick={() => navigate('catalog', { filters: {} })}
          className="px-6 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
        >
          Discover Products
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Saved Wishlist</h1>
        <p className="text-sm text-slate-500 font-mono">{wishlist.length} saved items</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {wishlist.map((item) => (
          <div
            key={item.id}
            className="bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col justify-between"
          >
            <div
              onClick={() => navigate('product', { productId: item.productId })}
              className="aspect-[4/3] bg-slate-100 cursor-pointer overflow-hidden"
            >
              <ProductVisual src={item.product.images[0]} alt={item.product.name} />
            </div>
            <div className="p-4 space-y-3">
              <div>
                <div className="text-xs text-slate-500">{item.product.brandName}</div>
                <button
                  onClick={() => navigate('product', { productId: item.productId })}
                  className="font-display font-semibold text-sm text-slate-900 hover:text-teal-700 text-left line-clamp-2 mt-0.5"
                >
                  {item.product.name}
                </button>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-mono font-bold text-slate-900">
                    {formatINR(item.product.discountedPrice)}
                  </span>
                  <span className="text-xs font-mono text-emerald-700">
                    {item.product.discountPercent}% off
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => moveWishlistToCart(item.product)}
                  disabled={item.product.stock === 0}
                  className="flex-1 py-2 px-3 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-slate-200 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <ShoppingCart className="w-3.5 h-3.5" /> Move to Cart
                </button>
                <button
                  onClick={() => toggleWishlist(item.product)}
                  aria-label="Remove from wishlist"
                  className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
