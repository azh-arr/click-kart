import { Grid2X2, Heart, Home, ShoppingCart, User } from 'lucide-react';
import { useApp } from '../context/AppContext';

export function MobileBottomNav() {
  const { view, navigate, cartCount, wishlist, user, openAuthModal } = useApp();

  const items = [
    { id: 'home' as const, label: 'Home', icon: Home, onClick: () => navigate('home') },
    {
      id: 'catalog' as const,
      label: 'Categories',
      icon: Grid2X2,
      onClick: () => navigate('catalog', { filters: {} }),
    },
    {
      id: 'wishlist' as const,
      label: 'Wishlist',
      icon: Heart,
      badge: wishlist.length,
      onClick: () => navigate('wishlist'),
    },
    {
      id: 'account' as const,
      label: 'Account',
      icon: User,
      onClick: () => (user ? navigate('account') : openAuthModal('login')),
    },
    {
      id: 'cart' as const,
      label: 'Cart',
      icon: ShoppingCart,
      badge: cartCount,
      onClick: () => navigate('cart'),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-slate-200 min-h-14 pb-[env(safe-area-inset-bottom)] px-2 flex items-center justify-around shadow-lg"
    >
      {items.map((item) => {
        const Icon = item.icon;
        const active = view === item.id;
        return (
          <button
            key={item.id}
            onClick={item.onClick}
            className={`relative flex flex-col items-center justify-center min-w-14 min-h-[44px] py-1.5 rounded-lg transition-colors ${
              active ? 'text-teal-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <div className="relative">
              <Icon className="w-5 h-5" />
              {item.badge !== undefined && item.badge > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-yellow-400 text-teal-950 text-[10px] font-bold font-mono flex items-center justify-center">
                  {item.badge}
                </span>
              )}
            </div>
            <span className="text-[11px] leading-tight mt-0.5 whitespace-nowrap">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
}
