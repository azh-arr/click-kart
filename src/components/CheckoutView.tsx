import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard, MapPin, Plus, ShieldCheck, Truck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { apiFetch, formatINR } from '../lib/api';
import type { PaymentMethod } from '../types';

export function CheckoutView() {
  const {
    user,
    openAuthModal,
    cart,
    buyNowItem,
    setBuyNowItem,
    addresses,
    refreshAddresses,
    refreshCart,
    refreshNotifications,
    coupons,
    navigate,
    showToast,
  } = useApp();

  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [addingAddress, setAddingAddress] = useState(false);
  const [addrForm, setAddrForm] = useState({
    fullName: user?.name || '',
    phone: user?.phone || '',
    line1: '',
    line2: '',
    city: '',
    state: '',
    postalCode: '',
    label: 'Home',
  });

  const [deliveryOption, setDeliveryOption] = useState<'standard' | 'express'>('standard');
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountAmount: number } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [placingOrder, setPlacingOrder] = useState(false);

  // Test Payment Modal state
  const [testPaymentIntent, setTestPaymentIntent] = useState<{
    gatewayOrderId: string;
    amount: number;
    checkoutToken: string;
  } | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<{ orderId: string; orderNumber: string } | null>(null);

  useEffect(() => {
    if (addresses.length > 0 && !selectedAddressId) {
      const def = addresses.find((a) => a.isDefault) || addresses[0];
      setSelectedAddressId(def.id);
    }
  }, [addresses, selectedAddressId]);

  const checkoutItems = buyNowItem
    ? [
        {
          id: 'buy_now',
          product: buyNowItem.product,
          quantity: buyNowItem.quantity,
          selectedColor: buyNowItem.selectedColor,
          selectedSize: buyNowItem.selectedSize,
        },
      ]
    : cart;

  const subtotal = checkoutItems.reduce((s, i) => s + i.product.discountedPrice * i.quantity, 0);
  const discountAmount = appliedCoupon ? appliedCoupon.discountAmount : 0;
  const deliveryCharge = deliveryOption === 'express' ? 149 : subtotal >= 999 ? 0 : 79;
  const totalAmount = Math.max(1, subtotal - discountAmount + deliveryCharge);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display font-bold text-2xl">Sign in to complete checkout</h1>
        <button
          onClick={() => openAuthModal('login')}
          className="px-6 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
        >
          Sign In / Create Account
        </button>
      </div>
    );
  }

  if (confirmedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-14">
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-5 shadow-sm">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div>
            <div className="text-xs font-semibold text-emerald-700">Order Confirmed</div>
            <h1 className="font-display font-bold text-2xl text-slate-900 mt-1">
              Thank you for shopping with ClickKart
            </h1>
            <p className="text-sm text-slate-600 mt-2">
              Order <span className="font-mono font-bold text-slate-900">{confirmedOrder.orderNumber}</span> has been received and sent to fulfillment.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              onClick={() => navigate('orders')}
              className="px-5 py-2.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
            >
              Track Order & Invoice
            </button>
            <button
              onClick={() => navigate('home')}
              className="px-5 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (checkoutItems.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="font-display font-bold text-2xl">No items in checkout</h1>
        <button
          onClick={() => navigate('catalog', { filters: {} })}
          className="px-5 py-2.5 rounded-lg bg-teal-700 text-white text-sm font-semibold"
        >
          Browse Catalog
        </button>
      </div>
    );
  }

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ address: { id: string } }>('/api/auth/addresses', {
        method: 'POST',
        body: JSON.stringify({ ...addrForm, isDefault: addresses.length === 0 }),
      });
      await refreshAddresses();
      setSelectedAddressId(res.address.id);
      setAddingAddress(false);
      showToast('Delivery address saved', 'success');
    } catch (err: any) {
      showToast(err.message, 'error');
    }
  };

  const handleApplyCoupon = async (codeOverride?: string) => {
    const codeToTry = (codeOverride ?? couponInput).trim();
    if (!codeToTry) return;
    try {
      const res = await apiFetch<{ code: string; discountAmount: number; message: string }>('/api/coupons/validate', {
        method: 'POST',
        body: JSON.stringify({ code: codeToTry, subtotal }),
      });
      setAppliedCoupon({ code: res.code, discountAmount: res.discountAmount });
      setCouponInput(res.code);
      showToast(res.message, 'success');
    } catch (err: any) {
      setAppliedCoupon(null);
      showToast(err.message, 'error');
    }
  };

  const finalizeVerification = async (payload: {
    checkoutToken: string;
    gatewayPaymentId?: string;
    gatewaySignature?: string;
    simulateTestPayment?: boolean;
  }) => {
    const result = await apiFetch<{ orderId: string; orderNumber: string }>('/api/payments/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setTestPaymentIntent(null);
    setBuyNowItem(null);
    await Promise.all([refreshCart(), refreshNotifications()]);
    setConfirmedOrder(result);
    showToast(`Order ${result.orderNumber} placed!`, 'success');
  };

  const handlePlaceOrder = async () => {
    if (!selectedAddressId) {
      showToast('Please select or add a delivery address', 'error');
      return;
    }
    setPlacingOrder(true);
    try {
      const created = await apiFetch<{
        gatewayOrderId: string;
        amount: number;
        testMode: boolean;
        razorpayKeyId: string | null;
        checkoutToken: string;
      }>('/api/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({
          addressId: selectedAddressId,
          deliveryOption,
          couponCode: appliedCoupon?.code || undefined,
          paymentMethod,
          buyNowItem: buyNowItem
            ? {
                productId: buyNowItem.product.id,
                quantity: buyNowItem.quantity,
                selectedColor: buyNowItem.selectedColor,
                selectedSize: buyNowItem.selectedSize,
              }
            : null,
        }),
      });

      if (paymentMethod === 'COD') {
        await finalizeVerification({ checkoutToken: created.checkoutToken });
        return;
      }

      if (!created.testMode && created.razorpayKeyId && (window as any).Razorpay) {
        const rzp = new (window as any).Razorpay({
          key: created.razorpayKeyId,
          amount: Math.round(created.amount * 100),
          currency: 'INR',
          name: 'ClickKart Marketplace',
          description: 'Verified Order Checkout',
          order_id: created.gatewayOrderId,
          handler: async (resp: any) => {
            await finalizeVerification({
              checkoutToken: created.checkoutToken,
              gatewayPaymentId: resp.razorpay_payment_id,
              gatewaySignature: resp.razorpay_signature,
            });
          },
          prefill: { name: user.name, email: user.email, contact: user.phone || '' },
        });
        rzp.open();
        return;
      }

      // Clearly-labelled Test Payment Mode when Razorpay server keys aren't configured
      setTestPaymentIntent({
        gatewayOrderId: created.gatewayOrderId,
        amount: created.amount,
        checkoutToken: created.checkoutToken,
      });
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setPlacingOrder(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="mb-6">
        <h1 className="font-display font-bold text-2xl text-slate-900">Checkout</h1>
        <p className="text-xs text-slate-500">Encrypted order calculation & server-side payment verification</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-6">
          {/* Step 1: Delivery Address */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <MapPin className="w-5 h-5 text-teal-700" /> 1. Delivery Address
              </h2>
              <button
                onClick={() => setAddingAddress((a) => !a)}
                className="text-xs font-semibold text-teal-700 hover:underline flex items-center gap-1"
              >
                <Plus className="w-4 h-4" /> Add New Address
              </button>
            </div>

            {addingAddress && (
              <form onSubmit={handleSaveAddress} className="bg-slate-50 rounded-xl border border-slate-200 p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Full Name"
                  value={addrForm.fullName}
                  onChange={(e) => setAddrForm((f) => ({ ...f, fullName: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="Phone Number"
                  value={addrForm.phone}
                  onChange={(e) => setAddrForm((f) => ({ ...f, phone: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="Street Address / Flat / Building"
                  value={addrForm.line1}
                  onChange={(e) => setAddrForm((f) => ({ ...f, line1: e.target.value }))}
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  placeholder="Landmark (Optional)"
                  value={addrForm.line2}
                  onChange={(e) => setAddrForm((f) => ({ ...f, line2: e.target.value }))}
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="City"
                  value={addrForm.city}
                  onChange={(e) => setAddrForm((f) => ({ ...f, city: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="State"
                  value={addrForm.state}
                  onChange={(e) => setAddrForm((f) => ({ ...f, state: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <input
                  required
                  placeholder="Postal / PIN Code"
                  value={addrForm.postalCode}
                  onChange={(e) => setAddrForm((f) => ({ ...f, postalCode: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                />
                <select
                  value={addrForm.label}
                  onChange={(e) => setAddrForm((f) => ({ ...f, label: e.target.value }))}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="Home">Home</option>
                  <option value="Work">Work</option>
                  <option value="Other">Other</option>
                </select>
                <div className="sm:col-span-2 flex gap-2">
                  <button type="submit" className="px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold">
                    Save Address
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingAddress(false)}
                    className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {addresses.map((addr) => (
                <button
                  key={addr.id}
                  type="button"
                  onClick={() => setSelectedAddressId(addr.id)}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    selectedAddressId === addr.id
                      ? 'border-teal-700 bg-teal-50/50'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                    <span>{addr.fullName}</span>
                    <span className="text-teal-700">{addr.label}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1">
                    {addr.line1}
                    {addr.line2 ? `, ${addr.line2}` : ''}, {addr.city}, {addr.state} — {addr.postalCode}
                  </p>
                  <div className="text-xs font-mono text-slate-500 mt-1.5">{addr.phone}</div>
                </button>
              ))}
              {addresses.length === 0 && !addingAddress && (
                <p className="text-sm text-slate-500 sm:col-span-2">
                  No saved addresses yet. Click &ldquo;Add New Address&rdquo; above to continue.
                </p>
              )}
            </div>
          </section>

          {/* Step 2: Delivery Speed */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              <Truck className="w-5 h-5 text-teal-700" /> 2. Delivery Options
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setDeliveryOption('standard')}
                className={`p-4 rounded-xl border text-left ${
                  deliveryOption === 'standard' ? 'border-teal-700 bg-teal-50/50' : 'border-slate-200'
                }`}
              >
                <div className="flex justify-between text-sm font-semibold text-slate-900">
                  <span>Standard Delivery</span>
                  <span className="font-mono">{subtotal >= 999 ? 'Free' : '₹79'}</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">2–4 business days · Free on orders ₹999+</p>
              </button>
              <button
                type="button"
                onClick={() => setDeliveryOption('express')}
                className={`p-4 rounded-xl border text-left ${
                  deliveryOption === 'express' ? 'border-teal-700 bg-teal-50/50' : 'border-slate-200'
                }`}
              >
                <div className="flex justify-between text-sm font-semibold text-slate-900">
                  <span>Express Priority Air</span>
                  <span className="font-mono">₹149</span>
                </div>
                <p className="text-xs text-slate-500 mt-1">Guaranteed next-day dispatch</p>
              </button>
            </div>
          </section>

          {/* Step 3: Payment Method */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-teal-700" /> 3. Payment Method
              </h2>
              <span className="text-xs font-medium text-slate-500">
                Test Payment Mode active unless Razorpay keys configured
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  { id: 'UPI', title: 'UPI (GPay / PhonePe / BHIM)', desc: 'Instant server-verified UPI checkout' },
                  { id: 'CARD', title: 'Credit / Debit Card', desc: 'Visa, Mastercard, RuPay via gateway' },
                  { id: 'NETBANKING', title: 'Net Banking', desc: 'All major Indian retail banks' },
                  { id: 'RAZORPAY', title: 'Razorpay Checkout', desc: 'Unified Razorpay payment modal' },
                  { id: 'COD', title: 'Cash on Delivery (COD)', desc: 'Pay by cash or UPI upon doorstep arrival' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setPaymentMethod(m.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors ${
                    paymentMethod === m.id ? 'border-teal-700 bg-teal-50/50' : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900">{m.title}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{m.desc}</div>
                </button>
              ))}
            </div>
          </section>
        </div>

        {/* Summary & Coupon Sidebar */}
        <aside className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-6 space-y-5 sticky top-20">
          <h2 className="font-display font-bold text-lg text-slate-900">Order Summary</h2>

          <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
            {checkoutItems.map((i) => (
              <div key={i.id} className="py-2.5 flex justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 truncate">{i.product.name}</div>
                  <div className="text-slate-500">
                    Qty {i.quantity} · {i.selectedColor}
                  </div>
                </div>
                <div className="font-mono font-semibold text-slate-900 shrink-0">
                  {formatINR(i.product.discountedPrice * i.quantity)}
                </div>
              </div>
            ))}
          </div>

          {/* Coupon Application */}
          <div className="pt-2 border-t border-slate-100 space-y-2">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Coupon code (e.g. WELCOME10)"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-xs font-mono uppercase"
              />
              <button
                type="button"
                onClick={() => handleApplyCoupon()}
                className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                Apply
              </button>
            </div>
            {coupons.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {coupons.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleApplyCoupon(c.code)}
                    className="px-2 py-0.5 text-[11px] font-mono bg-slate-100 hover:bg-teal-50 text-slate-700 rounded border border-slate-200"
                  >
                    {c.code}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="font-mono">{formatINR(subtotal)}</span>
            </div>
            {discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700 font-medium">
                <span>Coupon ({appliedCoupon?.code})</span>
                <span className="font-mono">-{formatINR(discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600">Delivery</span>
              <span className="font-mono">{deliveryCharge === 0 ? 'Free' : formatINR(deliveryCharge)}</span>
            </div>
            <div className="flex justify-between pt-3 border-t border-slate-200 text-base font-bold text-slate-900">
              <span>Total Payable</span>
              <span className="font-mono">{formatINR(totalAmount)}</span>
            </div>
          </div>

          <button
            type="button"
            disabled={placingOrder || !selectedAddressId}
            onClick={handlePlaceOrder}
            className="w-full py-3 rounded-xl bg-yellow-400 hover:bg-yellow-300 disabled:bg-slate-200 text-teal-950 font-bold text-sm transition-colors"
          >
            {placingOrder
              ? 'Preparing Secure Order...'
              : paymentMethod === 'COD'
              ? `Place COD Order · ${formatINR(totalAmount)}`
              : `Pay ${formatINR(totalAmount)}`}
          </button>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Prices and stock are re-verified on the server before payment capture.</span>
          </div>
        </aside>
      </div>

      {/* Clearly Labelled Development Test Payment Gateway Modal */}
      {testPaymentIntent && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-xs font-bold text-amber-700">TEST PAYMENT MODE (SANDBOX)</span>
                <h3 className="font-display font-bold text-lg text-slate-900">Simulated Gateway Checkout</h3>
              </div>
              <span className="font-mono font-bold text-lg text-teal-700">
                {formatINR(testPaymentIntent.amount)}
              </span>
            </div>

            <div className="text-xs text-slate-600 space-y-2 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <p>
                Gateway Order: <span className="font-mono font-semibold text-slate-900">{testPaymentIntent.gatewayOrderId}</span>
              </p>
              <p>
                Method: <span className="font-semibold text-slate-900">{paymentMethod}</span>
              </p>
              <p className="text-slate-500">
                Configure <code>RAZORPAY_KEY_ID</code> and <code>RAZORPAY_KEY_SECRET</code> in server secrets to process live Razorpay transactions.
              </p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={() =>
                  finalizeVerification({
                    checkoutToken: testPaymentIntent.checkoutToken,
                    simulateTestPayment: true,
                  })
                }
                className="flex-1 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
              >
                Authorize Test Payment
              </button>
              <button
                onClick={() => setTestPaymentIntent(null)}
                className="px-4 py-2.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
