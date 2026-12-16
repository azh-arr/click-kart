import { ArrowRight, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatINR } from '../lib/api';
import { ProductVisual } from './ProductVisual';

export function CartView() {
  const {
    cart,
    cartSubtotal,
    updateCartQty,
    removeFromCart,
    navigate,
    user,
    openAuthModal,
    setBuyNowItem,
  } = useApp();

  const freeDeliveryThreshold = 999;
  const deliveryCharge = cartSubtotal === 0 || cartSubtotal >= freeDeliveryThreshold ? 0 : 79;
  const total = cartSubtotal + deliveryCharge;

  if (cart.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center mx-auto">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h1 className="font-display font-bold text-2xl text-slate-900">Your shopping cart is empty</h1>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Explore curated deals across electronics, fashion, home furniture, and everyday essentials.
        </p>
        <button
          onClick={() => navigate('catalog', { filters: {} })}
          className="px-6 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
        >
          Explore Products
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <h1 className="font-display font-bold text-2xl text-slate-900 mb-6">Shopping Cart</h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {cart.map((item) => (
            <div key={item.id} className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 sm:items-center">
              <button
                onClick={() => navigate('product', { productId: item.productId })}
                className="w-24 h-20 rounded-xl overflow-hidden bg-slate-100 shrink-0 border border-slate-200"
              >
                <ProductVisual src={item.product.images[0]} alt={item.product.name} />
              </button>

              <div className="flex-1 min-w-0 space-y-1">
                <button
                  onClick={() => navigate('product', { productId: item.productId })}
                  className="font-display font-semibold text-base text-slate-900 hover:text-teal-700 text-left line-clamp-1"
                >
                  {item.product.name}
                </button>
                <div className="text-xs text-slate-500">
                  {item.selectedColor} · {item.selectedSize} · Sold by {item.product.sellerName}
                </div>
                <div className="flex items-baseline gap-2 pt-1">
                  <span className="font-mono font-bold text-slate-900">
                    {formatINR(item.product.discountedPrice)}
                  </span>
                  {item.product.originalPrice > item.product.discountedPrice && (
                    <span className="text-xs font-mono text-slate-400 line-through">
                      {formatINR(item.product.originalPrice)}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4">
                <div className="flex items-center border border-slate-300 rounded-lg">
                  <button
                    onClick={() => updateCartQty(item.id, item.quantity - 1)}
                    aria-label="Decrease quantity"
                    className="p-2 text-slate-600 hover:text-slate-900"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2.5 text-sm font-mono font-semibold">{item.quantity}</span>
                  <button
                    onClick={() => updateCartQty(item.id, item.quantity + 1)}
                    aria-label="Increase quantity"
                    className="p-2 text-slate-600 hover:text-slate-900"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  onClick={() => removeFromCart(item.id)}
                  aria-label="Remove item"
                  className="p-2 text-slate-400 hover:text-red-600 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Summary Card */}
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 space-y-5 sticky top-20">
          <h2 className="font-display font-bold text-lg text-slate-900">Order Summary</h2>

          {cartSubtotal < freeDeliveryThreshold ? (
            <div className="p-3 rounded-lg bg-teal-50 text-teal-900 text-xs">
              Add <span className="font-mono font-bold">{formatINR(freeDeliveryThreshold - cartSubtotal)}</span> more for free standard delivery.
            </div>
          ) : (
            <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-medium">
              Eligible for Free Standard Delivery.
            </div>
          )}

          <div className="space-y-2.5 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal ({cart.reduce((s, i) => s + i.quantity, 0)} items)</span>
              <span className="font-mono font-semibold">{formatINR(cartSubtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Standard Delivery</span>
              <span className="font-mono font-semibold">
                {deliveryCharge === 0 ? 'Free' : formatINR(deliveryCharge)}
              </span>
            </div>
            <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-slate-900">
              <span>Estimated Total</span>
              <span className="font-mono">{formatINR(total)}</span>
            </div>
          </div>

          <button
            onClick={() => {
              setBuyNowItem(null);
              if (!user) {
                openAuthModal('login');
                return;
              }
              navigate('checkout');
            }}
            className="w-full py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 text-teal-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <span>{user ? 'Proceed to Checkout' : 'Sign In to Checkout'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </aside>
      </div>
    </div>
  );
}
