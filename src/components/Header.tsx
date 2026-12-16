import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  GitCompareArrows,
  Heart,
  LogOut,
  Package,
  Search,
  ShieldCheck,
  ShoppingCart,
  Store,
  User,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatINR } from '../lib/api';
import { ProductVisual } from './ProductVisual';
import { PWAInstallButton } from './PWAInstallButton';

interface SearchSuggestions {
  products: Array<{
    id: string;
    name: string;
    price: number;
    image: string;
    categoryName: string;
    brandName: string;
  }>;
  categories: Array<{ id: string; name: string; slug: string }>;
  brands: Array<{ id: string; name: string; slug: string }>;
  popular: string[];
  history: string[];
}

export function Header() {
  const {
    view,
    navigate,
    user,
    logout,
    openAuthModal,
    cartCount,
    wishlist,
    notifications,
    unreadNotifications,
    markNotificationsRead,
    compareList,
    setCompareModalOpen,
    filters,
  } = useApp();

  const [searchInput, setSearchInput] = useState(filters.q);
  const [searchOpen, setSearchOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<SearchSuggestions | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);

  const searchRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSearchInput(filters.q);
  }, [filters.q]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) setSearchOpen(false);
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setNotifOpen(false);
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) setAccountOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch<SearchSuggestions>(
          `/api/catalog/search-suggestions?q=${encodeURIComponent(searchInput)}`
        );
        setSuggestions({
          products: Array.isArray(res?.products) ? res.products : [],
          categories: Array.isArray(res?.categories) ? res.categories : [],
          brands: Array.isArray(res?.brands) ? res.brands : [],
          popular: Array.isArray(res?.popular) ? res.popular : [],
          history: Array.isArray(res?.history) ? res.history : [],
        });
      } catch {
        setSuggestions(null);
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchInput, searchOpen]);

  const executeSearch = async (query: string) => {
    setSearchOpen(false);
    setSearchInput(query);
    if (user && query.trim()) {
      apiFetch('/api/catalog/search-history', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim() }),
      }).catch(() => {});
    }
    navigate('catalog', { filters: { q: query.trim() } });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeSearch(searchInput);
  };

  return (
    <header className="sticky top-0 z-40 bg-teal-700 text-white border-b border-teal-800 shadow-sm pt-[env(safe-area-inset-top)]">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
        {/* Zone 1: Brand Wordmark */}
        <button
          onClick={() => navigate('home')}
          className="flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-yellow-300 rounded-md min-h-[44px]"
        >
          <span className="w-8 h-8 rounded-lg bg-yellow-400 text-teal-950 flex items-center justify-center font-display font-extrabold text-lg shadow-sm">
            C
          </span>
          <span className="font-display font-bold text-lg sm:text-xl tracking-tight text-white">ClickKart</span>
        </button>

        {/* Search Autocomplete */}
        <div ref={searchRef} className="relative flex-1 min-w-0 max-w-xl">
          <form onSubmit={handleSubmit} className="relative flex items-center">
            <input
              type="search"
              value={searchInput}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setSearchInput(e.target.value);
                setSearchOpen(true);
              }}
              placeholder="Search products, brands, and categories..."
              aria-label="Search ClickKart catalog"
              className="w-full h-10 pl-4 pr-20 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-yellow-400"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-10 p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Submit search"
              className="absolute right-1 h-8 w-8 rounded-md bg-yellow-400 hover:bg-yellow-300 text-teal-950 flex items-center justify-center transition-colors"
            >
              <Search className="w-4 h-4" />
            </button>
          </form>

          {searchOpen && suggestions && (
            <div className="absolute left-0 right-0 top-11 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
              {(suggestions.products || []).length > 0 && (
                <div className="p-2 border-b border-slate-100">
                  <div className="px-2.5 py-1 text-xs font-semibold text-slate-500">Matching Products</div>
                  {(suggestions.products || []).map((p) => (
                    <button
                      key={p.id}
                      onClick={() => {
                        setSearchOpen(false);
                        navigate('product', { productId: p.id });
                      }}
                      className="w-full flex items-center gap-3 px-2.5 py-2 hover:bg-slate-50 rounded-lg text-left transition-colors"
                    >
                      <div className="w-10 h-10 rounded-md overflow-hidden bg-slate-100 shrink-0">
                        <ProductVisual src={p.image} alt={p.name} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-slate-900 truncate">{p.name}</div>
                        <div className="text-xs text-slate-500">
                          {p.brandName} · {p.categoryName}
                        </div>
                      </div>
                      <div className="text-sm font-semibold font-mono text-slate-900 shrink-0">
                        {formatINR(p.price)}
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {((suggestions.categories || []).length > 0 || (suggestions.brands || []).length > 0) && (
                <div className="p-2 border-b border-slate-100 flex flex-wrap gap-1.5">
                  {(suggestions.categories || []).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        setSearchOpen(false);
                        navigate('catalog', { filters: { category: c.id } });
                      }}
                      className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-teal-50 hover:text-teal-700 rounded-md text-slate-700 transition-colors"
                    >
                      Category: {c.name}
                    </button>
                  ))}
                  {(suggestions.brands || []).map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        setSearchOpen(false);
                        navigate('catalog', { filters: { brand: b.id } });
                      }}
                      className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-teal-50 hover:text-teal-700 rounded-md text-slate-700 transition-colors"
                    >
                      Brand: {b.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="p-3 bg-slate-50/70 space-y-2">
                {(suggestions.history || []).length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1.5">Recent Searches</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(suggestions.history || []).map((item) => (
                        <button
                          key={item}
                          onClick={() => executeSearch(item)}
                          className="px-2.5 py-1 text-xs bg-white border border-slate-200 hover:border-teal-400 rounded-md text-slate-700"
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {(suggestions.popular || []).length > 0 && (
                  <div>
                    <div className="text-xs font-medium text-slate-500 mb-1.5">Popular Searches</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(suggestions.popular || []).map((item) => (
                        <button
                          key={item}
                          onClick={() => executeSearch(item)}
                          className="px-2.5 py-1 text-xs bg-white border border-slate-200 hover:border-teal-400 rounded-md text-slate-700"
                        >
                          {item}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Zone 2: Concise Single-Line Nav Links */}
        <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-teal-100">
          <button
            onClick={() => navigate('catalog', { filters: {} })}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              view === 'catalog' ? 'text-yellow-300 font-semibold' : ''
            }`}
          >
            Catalog
          </button>
          <button
            onClick={() => navigate('catalog', { filters: { deal: true } })}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Deals
          </button>
          <button
            onClick={() => {
              if (user?.role === 'seller' || user?.role === 'admin') {
                navigate('seller');
              } else {
                openAuthModal('register');
              }
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              view === 'seller' ? 'text-yellow-300 font-semibold' : ''
            }`}
          >
            Seller Portal
          </button>
          <button
            onClick={() => {
              if (user?.role === 'admin') {
                navigate('admin');
              } else {
                openAuthModal('admin');
              }
            }}
            className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
              view === 'admin' ? 'text-yellow-300 font-semibold' : ''
            }`}
          >
            Admin
          </button>
        </nav>

        {/* Zone 3: Install, Account, Wishlist, Cart */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <PWAInstallButton variant="header" />
          {compareList.length > 0 && (
            <button
              onClick={() => setCompareModalOpen(true)}
              title="Compare products"
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-800 hover:bg-teal-900 text-xs font-medium text-white whitespace-nowrap shrink-0"
            >
              <GitCompareArrows className="w-4 h-4 text-yellow-300" />
              <span className="font-mono">{compareList.length}</span>
            </button>
          )}

          {user && (
            <div ref={notifRef} className="relative hidden sm:block">
              <button
                onClick={() => {
                  const next = !notifOpen;
                  setNotifOpen(next);
                  if (next && unreadNotifications > 0) markNotificationsRead();
                }}
                aria-label="Notifications"
                className="relative p-2 rounded-lg hover:bg-teal-600/80 transition-colors"
              >
                <Bell className="w-5 h-5" />
                {unreadNotifications > 0 && (
                  <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-yellow-400 text-teal-950 text-[10px] font-bold font-mono flex items-center justify-center">
                    {unreadNotifications}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-12 w-80 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 overflow-hidden z-50">
                  <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-sm font-semibold">Notifications</span>
                    <span className="text-xs text-slate-500">{notifications.length} recent</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-xs text-slate-500 text-center">No notifications yet.</div>
                    ) : (
                      notifications.map((n) => (
                        <div key={n.id} className="p-3 hover:bg-slate-50">
                          <div className="text-xs font-semibold text-slate-900">{n.title}</div>
                          <div className="text-xs text-slate-600 mt-0.5">{n.message}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            onClick={() => navigate('wishlist')}
            aria-label="Wishlist"
            className="hidden md:flex items-center gap-1.5 p-2 rounded-lg hover:bg-teal-600/80 transition-colors relative"
          >
            <Heart className="w-5 h-5" />
            {wishlist.length > 0 && (
              <span className="text-xs font-mono font-semibold text-yellow-300">{wishlist.length}</span>
            )}
          </button>

          <button
            onClick={() => navigate('cart')}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-teal-800/80 hover:bg-teal-900 transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingCart className="w-4 h-4 text-yellow-300" />
            <span className="hidden sm:inline text-sm font-medium">Cart</span>
            <span className="px-1.5 py-0.5 rounded bg-yellow-400 text-teal-950 text-xs font-bold font-mono">
              {cartCount}
            </span>
          </button>

          {user ? (
            <div ref={accountRef} className="relative">
              <button
                onClick={() => setAccountOpen((o) => !o)}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white text-teal-800 hover:bg-teal-50 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <User className="w-4 h-4" />
                <span className="max-w-24 truncate hidden sm:inline">{(user.name || 'Account').split(' ')[0]}</span>
              </button>
              {accountOpen && (
                <div className="absolute right-0 top-12 w-56 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 py-1.5 z-50">
                  <div className="px-4 py-2 border-b border-slate-100">
                    <div className="text-sm font-semibold truncate">{user.name}</div>
                    <div className="text-xs text-slate-500 truncate">{user.email}</div>
                  </div>
                  <button
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('account');
                    }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <User className="w-4 h-4 text-slate-500" /> My Profile & Addresses
                  </button>
                  <button
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('orders');
                    }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Package className="w-4 h-4 text-slate-500" /> Orders & Tracking
                  </button>
                  <button
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('wishlist');
                    }}
                    className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5"
                  >
                    <Heart className="w-4 h-4 text-slate-500" /> Saved Wishlist
                  </button>
                  {(user.role === 'seller' || user.role === 'admin') && (
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        navigate('seller');
                      }}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5 text-teal-700 font-medium"
                    >
                      <Store className="w-4 h-4" /> Seller Dashboard
                    </button>
                  )}
                  {user.role === 'admin' && (
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        navigate('admin');
                      }}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-slate-50 flex items-center gap-2.5 text-teal-700 font-medium"
                    >
                      <ShieldCheck className="w-4 h-4" /> Admin Console
                    </button>
                  )}
                  <div className="border-t border-slate-100 mt-1 pt-1">
                    <button
                      onClick={() => {
                        setAccountOpen(false);
                        logout();
                      }}
                      className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2.5"
                    >
                      <LogOut className="w-4 h-4" /> Sign Out
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => openAuthModal('login')}
              className="px-4 py-2 rounded-lg bg-yellow-400 hover:bg-yellow-300 text-teal-950 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
