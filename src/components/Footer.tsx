import { useApp } from '../context/AppContext';
import { PWAInstallButton } from './PWAInstallButton';

export function Footer() {
  const { navigate, openAuthModal, user } = useApp();

  return (
    <footer className="bg-slate-900 text-slate-300 border-t border-slate-800 mt-16 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
        <div className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-md bg-yellow-400 text-teal-950 flex items-center justify-center font-display font-extrabold text-base">
              C
            </span>
            <span className="font-display font-bold text-lg text-white">ClickKart</span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed">
            Shop Smart. Shop Everything. Verified sellers, curated brands, and dependable fulfillment across 13 product categories.
          </p>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Marketplace</h3>
          <ul className="space-y-2 text-sm">
            <li>
              <button onClick={() => navigate('catalog', { filters: {} })} className="hover:text-white transition-colors">
                Browse All Products
              </button>
            </li>
            <li>
              <button onClick={() => navigate('catalog', { filters: { deal: true } })} className="hover:text-white transition-colors">
                Today&apos;s Deals
              </button>
            </li>
            <li>
              <button onClick={() => navigate('catalog', { filters: { trending: true } })} className="hover:text-white transition-colors">
                Trending Collections
              </button>
            </li>
            <li>
              <button onClick={() => navigate('orders')} className="hover:text-white transition-colors">
                Track Your Order
              </button>
            </li>
            <li>
              <PWAInstallButton variant="footer" />
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Sell & Manage</h3>
          <ul className="space-y-2 text-sm">
            <li>
              <button
                onClick={() => (user?.role === 'seller' || user?.role === 'admin' ? navigate('seller') : openAuthModal('register'))}
                className="hover:text-white transition-colors"
              >
                Become a ClickKart Seller
              </button>
            </li>
            <li>
              <button
                onClick={() => (user?.role === 'admin' ? navigate('admin') : openAuthModal('admin'))}
                className="hover:text-white transition-colors"
              >
                Admin Operations Console
              </button>
            </li>
            <li>
              <button onClick={() => navigate('account')} className="hover:text-white transition-colors">
                Saved Addresses & Profile
              </button>
            </li>
            <li>
              <button onClick={() => navigate('wishlist')} className="hover:text-white transition-colors">
                Saved Wishlist
              </button>
            </li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-white mb-3">Support & Policies</h3>
          <ul className="space-y-2 text-sm text-slate-400">
            <li>Customer Care: support@clickkart.in</li>
            <li>7–14 Day Replacement & Return Guarantee</li>
            <li>Encrypted Checkout · COD, UPI & Cards</li>
            <li>Verified Seller Authenticity Standard</li>
          </ul>
        </div>
      </div>

      <div className="border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-400">
          <span>© {new Date().getFullYear()} ClickKart Marketplace. Shop Smart. Shop Everything.</span>
          <span>Payments powered in Test Mode unless Razorpay server keys are configured.</span>
        </div>
      </div>
    </footer>
  );
}
