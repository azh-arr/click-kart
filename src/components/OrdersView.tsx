import { useEffect, useState } from 'react';
import { Check, FileText, Package, RotateCcw, X, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatDateTime, formatINR } from '../lib/api';
import type { Order, OrderStatus } from '../types';
import { ProductVisual } from './ProductVisual';

const TRACKING_PIPELINE: OrderStatus[] = [
  'Order Placed',
  'Confirmed',
  'Processing',
  'Packed',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

export function OrdersView() {
  const { user, openAuthModal, navigate, showToast } = useApp();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);

  const loadOrders = async () => {
    if (!user) return;
    setLoading(true);
    setFetchError(null);
    try {
      const res = await apiFetch<{ orders: Order[] }>('/api/orders');
      setOrders(Array.isArray(res?.orders) ? res.orders : []);
    } catch (err: any) {
      setOrders([]);
      setFetchError(err?.message || 'Unable to load orders right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) loadOrders();
    else setLoading(false);
  }, [user]);

  const handleCancel = async (orderId: string) => {
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${orderId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Customer requested cancellation before dispatch' }),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      showToast('Order cancelled and stock restored', 'info');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleReturn = async (orderId: string) => {
    try {
      const res = await apiFetch<{ order: Order }>(`/api/orders/${orderId}/return`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Customer requested return / exchange' }),
      });
      setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
      showToast('Return request submitted', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <Package className="w-12 h-12 text-teal-700 mx-auto" />
        <h1 className="font-display font-bold text-2xl">Sign in to view your orders</h1>
        <button
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display font-bold text-2xl text-slate-900">Your Orders & Tracking</h1>
          <p className="text-sm text-slate-500">Real-time order statuses, cancellations, returns, and tax invoices</p>
        </div>
        <button
          onClick={() => navigate('catalog', { filters: {} })}
          className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-white"
        >
          Continue Shopping
        </button>
      </div>

      {loading ? (
        <div className="space-y-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 rounded-2xl bg-slate-200 animate-pulse" />
          ))}
        </div>
      ) : fetchError ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <h2 className="font-display font-bold text-lg text-slate-900">Unable to load orders</h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">{fetchError}</p>
          <button
            type="button"
            onClick={loadOrders}
            className="px-4 py-2 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-3">
          <h2 className="font-display font-bold text-lg">No orders placed yet</h2>
          <p className="text-sm text-slate-500">Once you place an order, live shipment tracking and invoices appear here.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const currentIdx = TRACKING_PIPELINE.indexOf(order.status);
            const canCancel = ['Order Placed', 'Confirmed', 'Processing', 'Packed'].includes(order.status);
            const canReturn = order.status === 'Delivered';
            const trackingHistory = Array.isArray(order.trackingHistory) ? order.trackingHistory : [];
            const orderItems = Array.isArray(order.items) ? order.items : [];

            return (
              <article key={order.id} className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
                {/* Order Header */}
                <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
                  <div className="flex flex-wrap items-center gap-6">
                    <div>
                      <span className="text-slate-500 block">Order ID</span>
                      <span className="font-mono font-bold text-slate-900">{order.orderNumber}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Placed On</span>
                      <span className="font-medium text-slate-800">{formatDateTime(order.createdAt)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Total</span>
                      <span className="font-mono font-bold text-slate-900">{formatINR(order.totalAmount)}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Payment</span>
                      <span className="font-medium text-slate-800">
                        {order.paymentMethod} · {order.paymentStatus}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setInvoiceOrder(order)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1.5"
                    >
                      <FileText className="w-3.5 h-3.5" /> Invoice
                    </button>
                    {canCancel && (
                      <button
                        onClick={() => handleCancel(order.id)}
                        className="px-3 py-1.5 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 font-semibold text-red-700 inline-flex items-center gap-1.5"
                      >
                        <XCircle className="w-3.5 h-3.5" /> Cancel
                      </button>
                    )}
                    {canReturn && (
                      <button
                        onClick={() => handleReturn(order.id)}
                        className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 font-semibold text-amber-800 inline-flex items-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Request Return
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  {/* Status Banner + Visual Timeline */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-slate-900">
                        Status: <span className="text-teal-700">{order.status}</span>
                      </span>
                      <span className="text-xs text-slate-500">
                        Delivering to {order.address.city}, {order.address.postalCode}
                      </span>
                    </div>

                    {currentIdx >= 0 ? (
                      <div className="grid grid-cols-7 gap-1 pt-2">
                        {TRACKING_PIPELINE.map((step, idx) => {
                          const completed = idx <= currentIdx;
                          return (
                            <div key={step} className="space-y-1.5">
                              <div className="flex items-center">
                                <div
                                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${
                                    completed ? 'bg-teal-700 text-white' : 'bg-slate-200 text-slate-500'
                                  }`}
                                >
                                  {completed ? <Check className="w-3 h-3" /> : idx + 1}
                                </div>
                                {idx < TRACKING_PIPELINE.length - 1 && (
                                  <div
                                    className={`h-0.5 flex-1 ${
                                      idx < currentIdx ? 'bg-teal-700' : 'bg-slate-200'
                                    }`}
                                  />
                                )}
                              </div>
                              <div className="text-[10px] leading-tight text-slate-600 hidden sm:block">{step}</div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg bg-slate-100 text-xs text-slate-700">
                        {trackingHistory[trackingHistory.length - 1]?.note || order.status}
                      </div>
                    )}
                  </div>

                  {/* Order Items */}
                  <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                    {orderItems.map((item) => (
                      <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-14 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                            <ProductVisual src={item.productImage} alt={item.productName} />
                          </div>
                          <div className="min-w-0">
                            <button
                              onClick={() => navigate('product', { productId: item.productId })}
                              className="text-sm font-semibold text-slate-900 hover:text-teal-700 truncate block"
                            >
                              {item.productName}
                            </button>
                            <div className="text-xs text-slate-500">
                              Qty {item.quantity} · {item.selectedColor} · {item.selectedSize}
                            </div>
                          </div>
                        </div>
                        <div className="text-sm font-mono font-semibold text-slate-900 shrink-0">
                          {formatINR(item.unitPrice * item.quantity)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Printable Invoice Modal */}
      {invoiceOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-2xl w-full p-6 sm:p-8 space-y-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="font-display font-bold text-xl text-teal-700">ClickKart Tax Invoice</div>
                <div className="text-xs font-mono text-slate-500 mt-1">
                  Invoice #{invoiceOrder.orderNumber} · {formatDateTime(invoiceOrder.createdAt)}
                </div>
              </div>
              <button onClick={() => setInvoiceOrder(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <div className="font-semibold text-slate-500 mb-1">Billed & Shipped To</div>
                <div className="font-semibold text-slate-900">{invoiceOrder.address.fullName}</div>
                <div className="text-slate-600">{invoiceOrder.address.line1}</div>
                <div className="text-slate-600">
                  {invoiceOrder.address.city}, {invoiceOrder.address.state} — {invoiceOrder.address.postalCode}
                </div>
                <div className="text-slate-600 font-mono mt-0.5">{invoiceOrder.address.phone}</div>
              </div>
              <div className="sm:text-right">
                <div className="font-semibold text-slate-500 mb-1">Payment Summary</div>
                <div className="text-slate-800">Method: {invoiceOrder.paymentMethod}</div>
                <div className="text-slate-800">Status: {invoiceOrder.paymentStatus}</div>
                <div className="text-slate-800">Delivery: {invoiceOrder.deliveryOption}</div>
              </div>
            </div>

            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-y border-slate-200 bg-slate-50 text-slate-600">
                  <th className="py-2 px-2 text-left">Item</th>
                  <th className="py-2 px-2 text-right">Qty</th>
                  <th className="py-2 px-2 text-right">Unit Price</th>
                  <th className="py-2 px-2 text-right">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(invoiceOrder.items || []).map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 px-2 font-medium text-slate-900">{item.productName}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{item.quantity}</td>
                    <td className="py-2.5 px-2 text-right font-mono">{formatINR(item.unitPrice)}</td>
                    <td className="py-2.5 px-2 text-right font-mono font-semibold">
                      {formatINR(item.unitPrice * item.quantity)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-slate-200 pt-4 space-y-1.5 text-xs max-w-xs ml-auto">
              <div className="flex justify-between">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-mono">{formatINR(invoiceOrder.subtotal)}</span>
              </div>
              {invoiceOrder.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount ({invoiceOrder.couponCode})</span>
                  <span className="font-mono">-{formatINR(invoiceOrder.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">Delivery</span>
                <span className="font-mono">{formatINR(invoiceOrder.deliveryCharge)}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-slate-900 pt-2 border-t border-slate-200">
                <span>Grand Total</span>
                <span className="font-mono">{formatINR(invoiceOrder.totalAmount)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold"
              >
                Print / Save PDF
              </button>
              <button
                onClick={() => setInvoiceOrder(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
