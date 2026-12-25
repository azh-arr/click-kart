import React, { useEffect, useState } from 'react';
import { BarChart3, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatDate, formatINR } from '../lib/api';
import type { Banner, Brand, Category, Coupon, Order, Product, Review } from '../types';

interface AdminOverview {
  kpis: {
    totalRevenue: number;
    totalOrders: number;
    totalCustomers: number;
    totalProducts: number;
    pendingSellers: number;
  };
  categorySales: Array<{ category: string; revenue: number; units: number }>;
  orders: Order[];
  products: Product[];
  customers: Array<{ id: string; name: string; email: string; role: string; email_verified: number; created_at: number }>;
  sellers: Array<{
    id: string;
    store_name: string;
    owner_name: string;
    owner_email: string;
    gstin: string;
    status: 'pending' | 'approved' | 'suspended';
    commission_rate: number;
    total_sales: number;
  }>;
  categories: Category[];
  brands: Brand[];
  coupons: Array<Coupon & { discount_type: string; discount_value: number; min_order: number }>;
  banners: Array<Banner & { image_url: string; cta_text: string }>;
  reviews: Review[];
}

type AdminTab = 'analytics' | 'products' | 'sellers' | 'orders' | 'catalog_meta' | 'marketing' | 'reviews';

export function AdminDashboard() {
  const { user, openAuthModal, refreshMeta, showToast } = useApp();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('analytics');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  const [newProd, setNewProd] = useState({
    name: '',
    categoryId: 'cat_mobiles',
    brandId: 'br_aether',
    description: '',
    originalPrice: '',
    discountedPrice: '',
    stock: '20',
  });
  const [newCat, setNewCat] = useState({ name: '', description: '' });
  const [newBrand, setNewBrand] = useState({ name: '', tagline: '' });
  const [newCoupon, setNewCoupon] = useState({ code: '', discountType: 'percent', discountValue: '15', minOrder: '1000' });
  const [newBanner, setNewBanner] = useState({ title: '', subtitle: '', ctaText: 'Shop Now', targetCategory: 'cat_mobiles' });

  const loadAdmin = async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      if (!res || !res.kpis) {
        throw new Error('Admin overview data was incomplete.');
      }
      setData({
        ...res,
        categorySales: Array.isArray(res.categorySales) ? res.categorySales : [],
        orders: Array.isArray(res.orders) ? res.orders : [],
        products: Array.isArray(res.products) ? res.products : [],
        customers: Array.isArray(res.customers) ? res.customers : [],
        sellers: Array.isArray(res.sellers) ? res.sellers : [],
        categories: Array.isArray(res.categories) ? res.categories : [],
        brands: Array.isArray(res.brands) ? res.brands : [],
        coupons: Array.isArray(res.coupons) ? res.coupons : [],
        banners: Array.isArray(res.banners) ? res.banners : [],
        reviews: Array.isArray(res.reviews) ? res.reviews : [],
      });
    } catch (err: any) {
      const msg = err?.message || 'Unable to load admin console data.';
      setData(null);
      setLoadError(msg);
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.role === 'admin') {
      loadAdmin();
    } else {
      setLoading(false);
    }
  }, [user]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-teal-700 mx-auto" />
        <h1 className="font-display font-bold text-2xl">Administrator Console</h1>
        <p className="text-sm text-slate-600">
          Protected by server-side role verification. Sign in or claim your first-run Administrator account.
        </p>
        <button
          onClick={() => openAuthModal('admin')}
          className="px-6 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold"
        >
          Admin Sign In / Setup
        </button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-4">
        <div className="h-24 rounded-2xl bg-slate-200 animate-pulse" />
        <div className="h-80 rounded-2xl bg-slate-200 animate-pulse" />
      </div>
    );
  }

  if (loadError || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <ShieldCheck className="w-12 h-12 text-teal-700 mx-auto" />
        <h1 className="font-display font-bold text-2xl text-slate-900">Admin Console Unavailable</h1>
        <p className="text-sm text-slate-600">{loadError || 'Unable to load marketplace administration data.'}</p>
        <button
          type="button"
          onClick={loadAdmin}
          className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold cursor-pointer"
        >
          Retry Loading
        </button>
      </div>
    );
  }

  const maxCatRevenue = Math.max(1, ...data.categorySales.map((c) => c.revenue));

  const handleSellerDecision = async (sellerId: string, status: 'approved' | 'suspended' | 'pending', commissionRate?: number) => {
    await apiFetch(`/api/admin/sellers/${sellerId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, commissionRate }),
    });
    await loadAdmin();
    showToast(`Seller status updated to ${status}`, 'success');
  };

  const handleOrderStatus = async (orderId: string, status: string) => {
    try {
      await apiFetch(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      await loadAdmin();
      showToast(`Order moved to ${status}`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Failed to update order status', 'error');
    }
  };

  const handleCreateAdminProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/products', {
        method: 'POST',
        body: JSON.stringify({
          ...newProd,
          originalPrice: Number(newProd.originalPrice),
          discountedPrice: Number(newProd.discountedPrice),
          stock: Number(newProd.stock),
        }),
      });
      setNewProd({ name: '', categoryId: 'cat_mobiles', brandId: 'br_aether', description: '', originalPrice: '', discountedPrice: '', stock: '20' });
      await loadAdmin();
      showToast('Direct product created', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-teal-700">ClickKart Operations</div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Admin Console</h1>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'analytics', label: 'Analytics' },
              { id: 'products', label: 'Products' },
              { id: 'sellers', label: `Sellers (${data.kpis.pendingSellers} pending)` },
              { id: 'orders', label: 'Orders & Returns' },
              { id: 'catalog_meta', label: 'Categories & Brands' },
              { id: 'marketing', label: 'Coupons & Banners' },
              { id: 'reviews', label: 'Reviews & Users' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap ${
                tab === t.id ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Total Sales Revenue', value: formatINR(data.kpis.totalRevenue) },
          { label: 'Total Orders', value: String(data.kpis.totalOrders) },
          { label: 'Registered Customers', value: String(data.kpis.totalCustomers) },
          { label: 'Active Products', value: String(data.kpis.totalProducts) },
          { label: 'Pending Seller Approvals', value: String(data.kpis.pendingSellers) },
        ].map((k) => (
          <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-4">
            <div className="text-xs text-slate-500">{k.label}</div>
            <div className="text-xl font-bold font-mono text-slate-900 mt-1">{k.value}</div>
          </div>
        ))}
      </div>

      {tab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-teal-700" /> Revenue by Category
            </h2>
            <div className="space-y-3">
              {data.categorySales.map((cs) => (
                <div key={cs.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700">{cs.category}</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {formatINR(cs.revenue)} · {cs.units} units
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-teal-700 rounded-full"
                      style={{ width: `${Math.max(4, Math.round((cs.revenue / maxCatRevenue) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-slate-900">Recent Customer Orders</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {data.orders.slice(0, 6).map((o) => (
                <div key={o.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono font-semibold text-slate-900">{o.orderNumber}</div>
                    <div className="text-slate-500">{o.customerName}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-slate-900">{formatINR(o.totalAmount)}</div>
                    <div className="text-teal-700 font-medium">{o.status}</div>
                  </div>
                </div>
              ))}
              {data.orders.length === 0 && <p className="text-slate-500 py-4">No orders placed yet.</p>}
            </div>
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-6">
          <form onSubmit={handleCreateAdminProduct} className="bg-white rounded-2xl border border-slate-200 p-6 grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-4 font-display font-bold text-base text-slate-900">Add Direct Marketplace Product</div>
            <input
              required
              placeholder="Product Name"
              value={newProd.name}
              onChange={(e) => setNewProd((p) => ({ ...p, name: e.target.value }))}
              className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-300 text-sm"
            />
            <select
              value={newProd.categoryId}
              onChange={(e) => setNewProd((p) => ({ ...p, categoryId: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
            >
              {data.categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select
              value={newProd.brandId}
              onChange={(e) => setNewProd((p) => ({ ...p, brandId: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
            >
              {data.brands.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
            <input
              required
              type="number"
              placeholder="MRP (₹)"
              value={newProd.originalPrice}
              onChange={(e) => setNewProd((p) => ({ ...p, originalPrice: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
            />
            <input
              required
              type="number"
              placeholder="Sale Price (₹)"
              value={newProd.discountedPrice}
              onChange={(e) => setNewProd((p) => ({ ...p, discountedPrice: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
            />
            <input
              required
              type="number"
              placeholder="Stock"
              value={newProd.stock}
              onChange={(e) => setNewProd((p) => ({ ...p, stock: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-slate-300 font-mono text-sm"
            />
            <button type="submit" className="h-9 rounded-lg bg-teal-700 text-white text-xs font-bold flex items-center justify-center gap-1">
              <Plus className="w-4 h-4" /> Create Product
            </button>
            <textarea
              required
              rows={2}
              placeholder="Product Description"
              value={newProd.description}
              onChange={(e) => setNewProd((p) => ({ ...p, description: e.target.value }))}
              className="sm:col-span-4 p-3 rounded-lg border border-slate-300 text-sm"
            />
          </form>

          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-4">Seller</th>
                  <th className="py-3 px-4 text-right">Sale Price</th>
                  <th className="py-3 px-4 text-right">Stock</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Delete</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.products.map((p) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-semibold text-slate-900">{p.name}</td>
                    <td className="py-3 px-4 text-slate-600">{p.sellerName}</td>
                    <td className="py-3 px-4 text-right font-mono">{formatINR(p.discountedPrice)}</td>
                    <td className="py-3 px-4 text-right font-mono">
                      <input
                        type="number"
                        defaultValue={p.stock}
                        onBlur={async (e) => {
                          const v = Number(e.target.value);
                          if (v !== p.stock) {
                            await apiFetch(`/api/admin/products/${p.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ stock: v }),
                            });
                            await loadAdmin();
                          }
                        }}
                        className="w-16 h-7 px-2 text-right rounded border border-slate-300 font-mono"
                      />
                    </td>
                    <td className="py-3 px-4 capitalize">{p.status}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={async () => {
                          await apiFetch(`/api/admin/products/${p.id}`, { method: 'DELETE' });
                          await loadAdmin();
                          showToast('Product deactivated', 'info');
                        }}
                        className="p-1 text-slate-400 hover:text-red-600"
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

      {tab === 'sellers' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4">Store Name</th>
                <th className="py-3 px-4">Owner</th>
                <th className="py-3 px-4">GSTIN</th>
                <th className="py-3 px-4 text-right">Sales</th>
                <th className="py-3 px-4">Commission %</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.sellers.map((s) => (
                <tr key={s.id}>
                  <td className="py-3 px-4 font-semibold text-slate-900">{s.store_name}</td>
                  <td className="py-3 px-4 text-slate-600">{s.owner_name} ({s.owner_email})</td>
                  <td className="py-3 px-4 font-mono">{s.gstin || '—'}</td>
                  <td className="py-3 px-4 text-right font-mono">{formatINR(s.total_sales)}</td>
                  <td className="py-3 px-4 font-mono">{s.commission_rate}%</td>
                  <td className="py-3 px-4 capitalize font-semibold">{s.status}</td>
                  <td className="py-3 px-4 text-right space-x-2">
                    {s.status !== 'approved' && (
                      <button
                        onClick={() => handleSellerDecision(s.id, 'approved')}
                        className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                      >
                        Approve
                      </button>
                    )}
                    {s.status !== 'suspended' && (
                      <button
                        onClick={() => handleSellerDecision(s.id, 'suspended')}
                        className="px-2.5 py-1 rounded bg-red-600 text-white font-semibold"
                      >
                        Suspend
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'orders' && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4">Payment</th>
                <th className="py-3 px-4">Reason</th>
                <th className="py-3 px-4">Update Status</th>
              </tr>
            </thead>
            
<tbody className="divide-y divide-slate-100">
  {data.orders.map((o) => {
    const isOpen = expandedOrderId === o.id;

    return (
      <React.Fragment key={o.id}>
        <tr>
          <td className="py-3 px-4 font-mono font-semibold text-slate-900">
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() =>
                setExpandedOrderId(isOpen ? null : o.id)
              }
              className="underline decoration-slate-300 hover:text-teal-700 cursor-pointer"
            >
              {o.orderNumber}
            </button>
          </td>

          <td className="py-3 px-4">
            {o.customerName || o.address?.fullName || '—'}
          </td>

          <td className="py-3 px-4 text-right font-mono font-bold">
            {formatINR(o.totalAmount)}
          </td>

          <td className="py-3 px-4">
            {o.paymentMethod} · {o.paymentStatus}
          </td>

          <td className="py-3 px-4 text-slate-500">
            {o.returnReason || o.cancellationReason || '—'}
          </td>

          <td className="py-3 px-4">
            <select
              value={o.status}
              onChange={(e) =>
                handleOrderStatus(o.id, e.target.value)
              }
              className="h-8 px-2 rounded border border-slate-300 bg-white text-xs"
            >
              {[
                'Order Placed',
                'Confirmed',
                'Processing',
                'Packed',
                'Shipped',
                'Out for Delivery',
                'Delivered',
                'Cancelled',
                'Returned',
                'Refunded'
              ].map((st) => (
                <option key={st} value={st}>{st}</option>
              ))}
            </select>
          </td>
        </tr>

        {isOpen && (
          <tr className="bg-slate-50">
            <td colSpan={6} className="p-4">
              <div className="space-y-3">
                <div>
                  <strong>Customer:</strong>{' '}
                  {o.customerName || o.address?.fullName || '—'}
                  {' · '}
                  {o.customerEmail || 'No email'}
                </div>

                <div>
                  <strong>Address:</strong>{' '}
                  {[
                    o.address?.line1,
                    o.address?.city,
                    o.address?.state,
                    o.address?.postalCode
                  ].filter(Boolean).join(', ') || '—'}
                </div>

                <div>
                  <strong>Subtotal:</strong> {formatINR(o.subtotal)}
                  {' · '}
                  <strong>Delivery:</strong> {formatINR(o.deliveryCharge)}
                  {' · '}
                  <strong>Discount:</strong> -{formatINR(o.discountAmount)}
                </div>

                <div className="border rounded-lg bg-white divide-y">
                  {(o.items || []).map((item) => (
                    <div
                      key={item.id}
                      className="p-3 flex justify-between gap-4"
                    >
                      <div>
                        <div className="font-semibold">
                          {item.productName}
                        </div>
                        <div className="text-slate-500">
                          {[item.selectedColor, item.selectedSize]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      </div>

                      <div className="text-right">
                        <div>
                          {item.quantity} × {formatINR(item.unitPrice)}
                        </div>
                        <strong>
                          {formatINR(item.quantity * item.unitPrice)}
                        </strong>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </td>
          </tr>
        )}
      </React.Fragment>
    );
  })}

  {data.orders.length === 0 && (
    <tr>
      <td colSpan={6} className="py-8 text-center text-slate-500">
        No orders yet.
      </td>
    </tr>
  )}
</tbody>

          </table>
        </div>
      )}

      {tab === 'catalog_meta' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Categories ({data.categories.length})</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/categories', { method: 'POST', body: JSON.stringify(newCat) });
                setNewCat({ name: '', description: '' });
                await Promise.all([loadAdmin(), refreshMeta()]);
                showToast('Category added', 'success');
              }}
              className="flex gap-2"
            >
              <input
                required
                placeholder="New Category Name"
                value={newCat.name}
                onChange={(e) => setNewCat((c) => ({ ...c, name: e.target.value }))}
                className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold">Add</button>
            </form>
            <div className="divide-y divide-slate-100 text-xs max-h-80 overflow-y-auto">
              {data.categories.map((c) => (
                <div key={c.id} className="py-2.5 flex justify-between items-center">
                  <span className="font-semibold text-slate-900">{c.name}</span>
                  <span className="text-slate-500">{(c.subcategories || []).length} subcategories</span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Brands ({data.brands.length})</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/brands', { method: 'POST', body: JSON.stringify(newBrand) });
                setNewBrand({ name: '', tagline: '' });
                await Promise.all([loadAdmin(), refreshMeta()]);
                showToast('Brand added', 'success');
              }}
              className="flex gap-2"
            >
              <input
                required
                placeholder="Brand Name"
                value={newBrand.name}
                onChange={(e) => setNewBrand((b) => ({ ...b, name: e.target.value }))}
                className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold">Add</button>
            </form>
            <div className="divide-y divide-slate-100 text-xs max-h-80 overflow-y-auto">
              {data.brands.map((b) => (
                <div key={b.id} className="py-2.5 flex justify-between items-center">
                  <span className="font-semibold text-slate-900">{b.name}</span>
                  <span className="text-slate-500">{b.tagline}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'marketing' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Coupons & Promotions</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/coupons', { method: 'POST', body: JSON.stringify(newCoupon) });
                setNewCoupon({ code: '', discountType: 'percent', discountValue: '15', minOrder: '1000' });
                await Promise.all([loadAdmin(), refreshMeta()]);
                showToast('Coupon created', 'success');
              }}
              className="grid grid-cols-2 gap-2"
            >
              <input
                required
                placeholder="CODE (e.g. MEGA20)"
                value={newCoupon.code}
                onChange={(e) => setNewCoupon((c) => ({ ...c, code: e.target.value.toUpperCase() }))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono uppercase"
              />
              <select
                value={newCoupon.discountType}
                onChange={(e) => setNewCoupon((c) => ({ ...c, discountType: e.target.value }))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs"
              >
                <option value="percent">Percent %</option>
                <option value="flat">Flat ₹</option>
              </select>
              <input
                required
                type="number"
                placeholder="Value"
                value={newCoupon.discountValue}
                onChange={(e) => setNewCoupon((c) => ({ ...c, discountValue: e.target.value }))}
                className="h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <button type="submit" className="h-9 rounded-lg bg-teal-700 text-white text-xs font-semibold">Add Coupon</button>
            </form>
            <div className="divide-y divide-slate-100 text-xs">
              {data.coupons.map((c) => (
                <div key={c.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <span className="font-mono font-bold text-slate-900">{c.code}</span>
                    <span className="text-slate-500 ml-2">
                      {c.discount_type === 'percent' ? `${c.discount_value}%` : formatINR(c.discount_value)} off (Min {formatINR(c.min_order)})
                    </span>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/coupons/${c.id}`, { method: 'DELETE' });
                      await Promise.all([loadAdmin(), refreshMeta()]);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Homepage Banners</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/api/admin/banners', { method: 'POST', body: JSON.stringify(newBanner) });
                setNewBanner({ title: '', subtitle: '', ctaText: 'Shop Now', targetCategory: 'cat_mobiles' });
                await Promise.all([loadAdmin(), refreshMeta()]);
                showToast('Banner added', 'success');
              }}
              className="space-y-2"
            >
              <input
                required
                placeholder="Banner Headline"
                value={newBanner.title}
                onChange={(e) => setNewBanner((b) => ({ ...b, title: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <input
                required
                placeholder="Subtitle"
                value={newBanner.subtitle}
                onChange={(e) => setNewBanner((b) => ({ ...b, subtitle: e.target.value }))}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 text-xs"
              />
              <button type="submit" className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold">Publish Banner</button>
            </form>
            <div className="divide-y divide-slate-100 text-xs">
              {data.banners.map((b) => (
                <div key={b.id} className="py-2.5 flex justify-between items-center gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{b.title}</div>
                    <div className="text-slate-500">{b.subtitle}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/admin/banners/${b.id}`, { method: 'DELETE' });
                      await Promise.all([loadAdmin(), refreshMeta()]);
                    }}
                    className="p-1 text-slate-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'reviews' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Review Moderation</h2>
            <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
              {data.reviews.map((rv) => (
                <div key={rv.id} className="py-3 flex justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-900">{rv.productName} · {rv.rating}★</div>
                    <div className="text-slate-700 font-medium">{rv.title}</div>
                    <div className="text-slate-500">{rv.comment}</div>
                  </div>
                  <button
                    onClick={async () => {
                      const next = rv.status === 'approved' ? 'hidden' : 'approved';
                      await apiFetch(`/api/admin/reviews/${rv.id}/status`, {
                        method: 'PATCH',
                        body: JSON.stringify({ status: next }),
                      });
                      await loadAdmin();
                    }}
                    className={`px-2.5 py-1 h-7 rounded font-semibold shrink-0 ${
                      rv.status === 'approved' ? 'bg-slate-100 text-slate-700' : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {rv.status === 'approved' ? 'Hide' : 'Approve'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg">Registered Accounts ({data.customers.length})</h2>
            <div className="divide-y divide-slate-100 text-xs max-h-96 overflow-y-auto">
              {data.customers.map((u) => (
                <div key={u.id} className="py-2.5 flex justify-between items-center">
                  <div>
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-slate-500">{u.email}</div>
                  </div>
                  <div className="text-right">
                    <div className="capitalize font-semibold text-teal-700">{u.role}</div>
                    <div className="text-slate-400 font-mono">{formatDate(u.created_at)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
