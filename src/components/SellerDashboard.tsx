import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bell, Package, Plus, Store, Trash2, Upload } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatDateTime, formatINR } from '../lib/api';
import type { Product, SellerProfile } from '../types';
import { ProductVisual } from './ProductVisual';

interface SellerOverviewData {
  seller: SellerProfile;
  metrics: {
    grossRevenue: number;
    totalCommission: number;
    netPayout: number;
    totalOrders: number;
    totalProducts: number;
    lowStockCount: number;
  };
  products: Product[];
  orderItems: Array<{
    id: string;
    order_id: string;
    order_number: string;
    order_status: string;
    order_created: number;
    payment_method: string;
    customer_name: string;
    product_name: string;
    quantity: number;
    unit_price: number;
    commission_amount: number;
  }>;
  notifications: Array<{ id: string; title: string; message: string; type: string; isRead: boolean; createdAt: number }>;
}

const STUDIO_PRESETS = [
  { label: 'Flagship Phone Photo', value: '/src/assets/images/product_flagship_phone_1797254089911.jpg' },
  { label: 'Ultrabook Laptop Photo', value: '/src/assets/images/product_ultrabook_laptop_1797254091353.jpg' },
  { label: 'Studio Headphones Photo', value: '/src/assets/images/product_wireless_headphones_1797254090895.jpg' },
  { label: 'Espresso Brewer Photo', value: '/src/assets/images/product_espresso_machine_1797254091176.jpg' },
  { label: 'Running Sneakers Photo', value: '/src/assets/images/product_running_sneakers_1797254089607.jpg' },
  { label: 'Menswear Studio Render', value: 'svg:mens-jacket' },
  { label: 'Oak Lounge Chair Render', value: 'svg:furniture-chair' },
  { label: 'Botanical Serum Render', value: 'svg:beauty-serum' },
];

export function SellerDashboard() {
  const { user, openAuthModal, categories, brands, showToast } = useApp();
  const [data, setData] = useState<SellerOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'inventory' | 'orders' | 'add' | 'notifications'>('inventory');

  const safeCategories = Array.isArray(categories) ? categories : [];
  const safeBrands = Array.isArray(brands) ? brands : [];

  // Add Product Form
  const [form, setForm] = useState({
    name: '',
    categoryId: 'cat_mobiles',
    subcategory: 'Smartphones',
    brandId: 'br_aether',
    description: '',
    originalPrice: '',
    discountedPrice: '',
    stock: '25',
    imageUrl: STUDIO_PRESETS[0].value,
    colors: 'Obsidian, Silver',
    sizes: 'Standard',
    deliveryInfo: 'Free Delivery in 2–3 Days',
    returnPolicy: '7-Day Replacement Policy',
  });
  const [saving, setSaving] = useState(false);

  const loadSellerData = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<SellerOverviewData>('/api/seller/overview');
      if (!res || !res.seller || !res.metrics) {
        throw new Error('Seller dashboard data was incomplete.');
      }
      setData({
        ...res,
        products: Array.isArray(res.products) ? res.products : [],
        orderItems: Array.isArray(res.orderItems) ? res.orderItems : [],
        notifications: Array.isArray(res.notifications) ? res.notifications : [],
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to load seller portal data.';
      setData(null);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && (user.role === 'seller' || user.role === 'admin')) {
      loadSellerData();
    } else {
      setLoading(false);
    }
  }, [user]);

  if (!user || (user.role !== 'seller' && user.role !== 'admin')) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <Store className="w-12 h-12 text-teal-700 mx-auto" />
        <h1 className="font-display font-bold text-2xl">Seller Portal Access</h1>
        <p className="text-sm text-slate-600">
          Sign in with an approved seller account or register a new store to manage inventory and orders.
        </p>
        <div className="flex justify-center gap-3">
          <button
            onClick={() => openAuthModal('login')}
            className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
          >
            Seller Sign In
          </button>
          <button
            onClick={() => openAuthModal('register')}
            className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold"
          >
            Register Store
          </button>
        </div>
      </div>
    );
  }

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 450_000) {
      showToast('Image must be under 450 KB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setForm((f) => ({ ...f, imageUrl: reader.result as string }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/seller/products', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          categoryId: form.categoryId,
          subcategory: form.subcategory,
          brandId: form.brandId,
          description: form.description,
          originalPrice: Number(form.originalPrice),
          discountedPrice: Number(form.discountedPrice),
          stock: Number(form.stock),
          images: [form.imageUrl],
          colors: form.colors.split(',').map((s) => s.trim()).filter(Boolean),
          sizes: form.sizes.split(',').map((s) => s.trim()).filter(Boolean),
          deliveryInfo: form.deliveryInfo,
          returnPolicy: form.returnPolicy,
        }),
      });
      showToast('Product published to live ClickKart catalog', 'success');
      setForm((f) => ({ ...f, name: '', description: '', originalPrice: '', discountedPrice: '' }));
      setTab('inventory');
      await loadSellerData();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStockUpdate = async (product: Product, nextStock: number) => {
    try {
      await apiFetch(`/api/seller/products/${product.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ stock: nextStock }),
      });
      await loadSellerData();
      showToast('Stock updated', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleOrderStatus = async (orderId: string, status: string) => {
    try {
      await apiFetch(`/api/seller/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadSellerData();
      showToast(`Order updated to ${status}`, 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-24 rounded-2xl bg-slate-200 animate-pulse" />
        <div className="h-72 rounded-2xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <Store className="w-12 h-12 text-teal-700 mx-auto" />
        <h1 className="font-display font-bold text-2xl text-slate-900">Seller Portal Unavailable</h1>
        <p className="text-sm text-slate-600">{loadError || 'Unable to load store metrics and inventory right now.'}</p>
        <button
          type="button"
          onClick={loadSellerData}
          className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
        >
          Retry Loading
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-teal-700">ClickKart Seller Central</div>
          <h1 className="font-display font-bold text-2xl text-slate-900 mt-0.5">{data.seller.storeName}</h1>
          <div className="text-xs text-slate-500 mt-1">
            Status: <span className="font-semibold capitalize text-slate-800">{data.seller.status}</span> · Commission Rate:{' '}
            <span className="font-mono">{data.seller.commissionRate}%</span> · Rating:{' '}
            <span className="font-mono">{data.seller.rating.toFixed(1)}★</span>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {(['inventory', 'orders', 'add', 'notifications'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === t ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t === 'inventory'
                ? 'Inventory'
                : t === 'orders'
                ? 'Orders'
                : t === 'add'
                ? '+ Add Product'
                : `Alerts (${data.notifications.length})`}
            </button>
          ))}
        </div>
      </div>

      {data.seller.status !== 'approved' && (
        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
          <span>
            <strong>Approval Required:</strong> Your seller account is currently <strong>{data.seller.status}</strong>. An administrator must approve your store before you can publish live products.
          </span>
        </div>
      )}

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Gross Revenue', val: formatINR(data.metrics.grossRevenue) },
          { label: 'Platform Commission', val: formatINR(data.metrics.totalCommission) },
          { label: 'Net Seller Payout', val: formatINR(data.metrics.netPayout) },
          { label: 'Total Orders', val: String(data.metrics.totalOrders) },
          { label: 'Low Stock SKUs', val: String(data.metrics.lowStockCount) },
        ].map((m) => (
          <div key={m.label} className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">{m.label}</div>
            <div className="text-xl font-bold font-mono text-slate-900 mt-1">{m.val}</div>
          </div>
        ))}
      </div>

      {tab === 'inventory' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Package className="w-5 h-5 text-teal-700" /> Store Inventory ({data.products.length})
            </h2>
            <button
              onClick={() => setTab('add')}
              className="px-3.5 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> New Listing
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4 text-right">Price</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4 text-right">Sold</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-8 rounded bg-slate-100 overflow-hidden shrink-0">
                          <ProductVisual src={p.images?.[0] || ''} alt={p.name} />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900 max-w-xs truncate">{p.name}</div>
                          <div className="text-[11px] text-slate-400">{p.isDemo ? 'Demo Sample' : 'Live Listing'}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{p.categoryName}</td>
                    <td className="py-3 px-4 text-right font-mono font-semibold">{formatINR(p.discountedPrice)}</td>
                    <td className="py-3 px-4 text-right font-mono">
                      <input
                        type="number"
                        min={0}
                        defaultValue={p.stock}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (v !== p.stock) handleQuickStockUpdate(p, v);
                        }}
                        className="w-16 h-7 px-2 text-right rounded border border-slate-300 font-mono"
                      />
                    </td>
                    <td className="py-3 px-4 text-right font-mono">{p.salesCount}</td>
                    <td className="py-3 px-4 capitalize font-medium text-slate-700">{p.status}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/seller/products/${p.id}`, { method: 'DELETE' });
                          await loadSellerData();
                          showToast('Product deactivated', 'info');
                        }}
                        aria-label="Deactivate product"
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="font-display font-bold text-lg text-slate-900">Fulfillment Orders</h2>
          </div>
          {data.orderItems.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No customer orders for your store yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-3 px-4">Order ID</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Item</th>
                    <th className="py-3 px-4 text-right">Qty</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Update Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.orderItems.map((oi) => (
                    <tr key={oi.id}>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">{oi.order_number}</td>
                      <td className="py-3 px-4 text-slate-700">{oi.customer_name}</td>
                      <td className="py-3 px-4 text-slate-900 max-w-xs truncate">{oi.product_name}</td>
                      <td className="py-3 px-4 text-right font-mono">{oi.quantity}</td>
                      <td className="py-3 px-4 text-right font-mono font-semibold">
                        {formatINR(oi.unit_price * oi.quantity)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-teal-700">{oi.order_status}</td>
                      <td className="py-3 px-4">
                        <select
                          value={oi.order_status}
                          onChange={(e) => handleOrderStatus(oi.order_id, e.target.value)}
                          className="h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                        >
                          <option value={oi.order_status} disabled>
                            {oi.order_status}
                          </option>
                          <option value="Confirmed">Confirmed</option>
                          <option value="Processing">Processing</option>
                          <option value="Packed">Packed</option>
                          <option value="Shipped">Shipped</option>
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'add' && (
        <form onSubmit={handleCreateProduct} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 max-w-3xl">
          <h2 className="font-display font-bold text-lg text-slate-900">Publish New Product</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Title</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g., Aether Studio USB-C Microphone"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Category</label>
              <select
                value={form.categoryId}
                onChange={(e) => {
                  const c = safeCategories.find((cat) => cat.id === e.target.value);
                  setForm((f) => ({
                    ...f,
                    categoryId: e.target.value,
                    subcategory: c?.subcategories?.[0] || 'General',
                  }));
                }}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
              >
                {safeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Brand</label>
              <select
                value={form.brandId}
                onChange={(e) => setForm((f) => ({ ...f, brandId: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
              >
                {safeBrands.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Original Price (₹)</label>
              <input
                required
                type="number"
                min={1}
                value={form.originalPrice}
                onChange={(e) => setForm((f) => ({ ...f, originalPrice: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Sale Price (₹)</label>
              <input
                required
                type="number"
                min={1}
                value={form.discountedPrice}
                onChange={(e) => setForm((f) => ({ ...f, discountedPrice: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Available Stock</label>
              <input
                required
                type="number"
                min={0}
                value={form.stock}
                onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Colors (comma separated)</label>
              <input
                value={form.colors}
                onChange={(e) => setForm((f) => ({ ...f, colors: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Product Description</label>
              <textarea
                required
                rows={3}
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full p-3 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">Product Image (Preset or Upload)</label>
              <div className="flex flex-wrap gap-3 items-center">
                <select
                  value={STUDIO_PRESETS.some((p) => p.value === form.imageUrl) ? form.imageUrl : ''}
                  onChange={(e) => e.target.value && setForm((f) => ({ ...f, imageUrl: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                >
                  <option value="">Custom Uploaded Image</option>
                  {STUDIO_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <label className="px-3 py-2 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5">
                  <Upload className="w-3.5 h-3.5" /> Upload Image File
                  <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                </label>
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving || data.seller.status !== 'approved'}
            className="px-6 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 text-white text-sm font-bold"
          >
            {saving ? 'Publishing...' : 'Publish Product'}
          </button>
        </form>
      )}

      {tab === 'notifications' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
          <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-teal-700" /> Seller Notifications
          </h2>
          <div className="divide-y divide-slate-100">
            {data.notifications.map((n) => (
              <div key={n.id} className="py-3 flex justify-between gap-4 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{n.title}</div>
                  <div className="text-slate-600 mt-0.5">{n.message}</div>
                </div>
                <span className="font-mono text-slate-400 shrink-0">{formatDateTime(n.createdAt)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
