import { AccountView } from './components/AccountView';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { CartView } from './components/CartView';
import { CatalogView } from './components/CatalogView';
import { CheckoutView } from './components/CheckoutView';
import { CompareModal } from './components/CompareModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { HomeView } from './components/HomeView';
import { LaunchSplash } from './components/LaunchSplash';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OrdersView } from './components/OrdersView';
import { ProductDetailView } from './components/ProductDetailView';
import { PWAController } from './components/PWAController';
import { SellerDashboard } from './components/SellerDashboard';
import { ShoppingAssistant } from './components/ShoppingAssistant';
import { WishlistView } from './components/WishlistView';
import { AppProvider, useApp } from './context/AppContext';

function AppShell() {
  const { view } = useApp();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <LaunchSplash />
      <Header />
      <main className="flex-1">
        {view === 'home' && <HomeView />}
        {view === 'catalog' && <CatalogView />}
        {view === 'product' && <ProductDetailView />}
        {view === 'cart' && <CartView />}
        {view === 'wishlist' && <WishlistView />}
        {view === 'checkout' && <CheckoutView />}
        {view === 'orders' && <OrdersView />}
        {view === 'account' && <AccountView />}
        {view === 'seller' && <SellerDashboard />}
        {view === 'admin' && <AdminDashboard />}
      </main>
      <Footer />
      <MobileBottomNav />
      <ShoppingAssistant />
      <PWAController />
      <AuthModal />
      <CompareModal />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppShell />
      </AppProvider>
    </ErrorBoundary>
  );
}
