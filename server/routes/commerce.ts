import crypto from 'node:crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, generateId, rateLimit, requireAuth } from '../auth.ts';
import { db } from '../db.ts';
import { mapProductRow } from './catalog.ts';

export const commerceRouter = Router();

const TEST_PAYMENT_SECRET = crypto.randomBytes(32).toString('hex');

function getProductWithSeller(productId: string) {
  return db
    .prepare(
      `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating, s.commission_rate,
              s.user_id AS seller_user_id, c.name AS category_name, b.name AS brand_name
       FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE p.id = ? AND p.status = 'active' AND s.status = 'approved'`
    )
    .get(productId) as any;
}

function evaluateCoupon(code: string | undefined, subtotal: number) {
  if (!code || !code.trim()) {
    return { valid: false, discountAmount: 0, coupon: null as any, message: '' };
  }
  const clean = code.trim().toUpperCase();
  const c = db.prepare('SELECT * FROM coupons WHERE code = ? AND active = 1').get(clean) as any;
  if (!c) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'Invalid or inactive coupon code.' };
  }
  if (c.expires_at && Date.now() > c.expires_at) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'This coupon has expired.' };
  }
  if (subtotal < c.min_order) {
    return {
      valid: false,
      discountAmount: 0,
      coupon: null,
      message: `Minimum order of ₹${c.min_order.toLocaleString('en-IN')} required for ${c.code}.`,
    };
  }
  let discount = c.discount_type === 'percent' ? Math.round((subtotal * c.discount_value) / 100) : c.discount_value;
  if (c.max_discount && discount > c.max_discount) {
    discount = c.max_discount;
  }
  discount = Math.min(discount, subtotal);
  return { valid: true, discountAmount: discount, coupon: c, message: `Saved ₹${discount.toLocaleString('en-IN')} with ${c.code}` };
}

// Cart routes
commerceRouter.get('/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT ci.id AS cart_id, ci.quantity, ci.selected_color, ci.selected_size,
              p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE ci.user_id = ? AND p.status = 'active'
       ORDER BY ci.updated_at DESC`
    )
    .all(req.authUser!.id) as any[];

  res.json({
    items: rows.map((r) => ({
      id: r.cart_id,
      productId: r.id,
      quantity: r.quantity,
      selectedColor: r.selected_color,
      selectedSize: r.selected_size,
      product: mapProductRow(r),
    })),
  });
});

commerceRouter.post('/cart', requireAuth, (req: AuthenticatedRequest, res) => {
  const { productId, quantity = 1, selectedColor = '', selectedSize = '' } = req.body as {
    productId?: string;
    quantity?: number;
    selectedColor?: string;
    selectedSize?: string;
  };
  if (!productId) {
    res.status(400).json({ error: 'Product ID is required.' });
    return;
  }
  const prod = getProductWithSeller(productId);
  if (!prod) {
    res.status(404).json({ error: 'Product unavailable.' });
    return;
  }
  const qty = Math.max(1, Math.min(10, Math.floor(Number(quantity) || 1)));
  if (prod.stock < qty) {
    res.status(400).json({ error: `Only ${prod.stock} units left in stock.` });
    return;
  }

  const color = String(selectedColor || JSON.parse(prod.colors_json || '[]')[0] || '').slice(0, 60);
  const size = String(selectedSize || JSON.parse(prod.sizes_json || '[]')[0] || '').slice(0, 60);

  const existing = db
    .prepare(
      'SELECT id, quantity FROM cart_items WHERE user_id = ? AND product_id = ? AND selected_color = ? AND selected_size = ?'
    )
    .get(req.authUser!.id, productId, color, size) as { id: string; quantity: number } | undefined;

  if (existing) {
    const nextQty = Math.min(prod.stock, Math.min(10, existing.quantity + qty));
    db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, Date.now(), existing.id);
  } else {
    db.prepare(
      'INSERT INTO cart_items (id, user_id, product_id, quantity, selected_color, selected_size, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(generateId('cart'), req.authUser!.id, productId, qty, color, size, Date.now());
  }
  res.json({ ok: true });
});

commerceRouter.patch('/cart/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const qty = Math.floor(Number(req.body?.quantity));
  if (!Number.isFinite(qty) || qty < 1 || qty > 10) {
    res.status(400).json({ error: 'Quantity must be between 1 and 10.' });
    return;
  }
  const row = db
    .prepare('SELECT ci.id, p.stock FROM cart_items ci JOIN products p ON p.id = ci.product_id WHERE ci.id = ? AND ci.user_id = ?')
    .get(req.params.id, req.authUser!.id) as { id: string; stock: number } | undefined;
  if (!row) {
    res.status(404).json({ error: 'Cart item not found.' });
    return;
  }
  if (qty > row.stock) {
    res.status(400).json({ error: `Only ${row.stock} units available in stock.` });
    return;
  }
  db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?').run(qty, Date.now(), row.id);
  res.json({ ok: true });
});

commerceRouter.delete('/cart/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM cart_items WHERE id = ? AND user_id = ?').run(req.params.id, req.authUser!.id);
  res.json({ ok: true });
});

// Wishlist routes
commerceRouter.get('/wishlist', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT wi.id AS wish_id, wi.created_at AS wish_created,
              p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
       FROM wishlist_items wi
       JOIN products p ON p.id = wi.product_id
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE wi.user_id = ? AND p.status = 'active'
       ORDER BY wi.created_at DESC`
    )
    .all(req.authUser!.id) as any[];

  res.json({
    items: rows.map((r) => ({
      id: r.wish_id,
      productId: r.id,
      createdAt: r.wish_created,
      product: mapProductRow(r),
    })),
  });
});

commerceRouter.post('/wishlist', requireAuth, (req: AuthenticatedRequest, res) => {
  const { productId } = req.body as { productId?: string };
  if (!productId || !getProductWithSeller(productId)) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  db.prepare('INSERT OR IGNORE INTO wishlist_items (id, user_id, product_id, created_at) VALUES (?, ?, ?, ?)').run(
    generateId('wish'),
    req.authUser!.id,
    productId,
    Date.now()
  );
  res.json({ ok: true });
});

commerceRouter.delete('/wishlist/:productId', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM wishlist_items WHERE user_id = ? AND product_id = ?').run(req.authUser!.id, req.params.productId);
  res.json({ ok: true });
});

// Coupon validation
commerceRouter.post('/coupons/validate', requireAuth, (req: AuthenticatedRequest, res) => {
  const { code, subtotal } = req.body as { code?: string; subtotal?: number };
  const result = evaluateCoupon(code, Number(subtotal) || 0);
  if (!result.valid) {
    res.status(400).json({ error: result.message });
    return;
  }
  res.json({
    code: result.coupon.code,
    discountAmount: result.discountAmount,
    message: result.message,
  });
});

// Payment order creation (Razorpay Live if keys configured, else Test Payment Mode)
commerceRouter.post('/payments/create-order', requireAuth, rateLimit(20, 60_000), async (req: AuthenticatedRequest, res) => {
  const { addressId, deliveryOption = 'standard', couponCode, paymentMethod = 'UPI', buyNowItem } = req.body as {
    addressId?: string;
    deliveryOption?: 'standard' | 'express';
    couponCode?: string;
    paymentMethod?: 'COD' | 'UPI' | 'CARD' | 'NETBANKING' | 'RAZORPAY';
    buyNowItem?: { productId: string; quantity: number; selectedColor?: string; selectedSize?: string } | null;
  };

  if (!addressId) {
    res.status(400).json({ error: 'Delivery address is required.' });
    return;
  }
  const addressRow = db
    .prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?')
    .get(addressId, req.authUser!.id) as any;
  if (!addressRow) {
    res.status(404).json({ error: 'Selected delivery address not found.' });
    return;
  }

  let itemsToBuy: Array<{ prod: any; quantity: number; selectedColor: string; selectedSize: string }> = [];
  if (buyNowItem && buyNowItem.productId) {
    const prod = getProductWithSeller(buyNowItem.productId);
    if (!prod) {
      res.status(404).json({ error: 'Selected product is no longer available.' });
      return;
    }
    const qty = Math.max(1, Math.min(10, Math.floor(Number(buyNowItem.quantity) || 1)));
    itemsToBuy.push({
      prod,
      quantity: qty,
      selectedColor: String(buyNowItem.selectedColor || JSON.parse(prod.colors_json || '[]')[0] || ''),
      selectedSize: String(buyNowItem.selectedSize || JSON.parse(prod.sizes_json || '[]')[0] || ''),
    });
  } else {
    const cartRows = db
      .prepare('SELECT * FROM cart_items WHERE user_id = ?')
      .all(req.authUser!.id) as any[];
    for (const c of cartRows) {
      const prod = getProductWithSeller(c.product_id);
      if (prod) {
        itemsToBuy.push({
          prod,
          quantity: c.quantity,
          selectedColor: c.selected_color,
          selectedSize: c.selected_size,
        });
      }
    }
  }

  if (itemsToBuy.length === 0) {
    res.status(400).json({ error: 'Your cart is empty.' });
    return;
  }

  for (const item of itemsToBuy) {
    if (item.prod.stock < item.quantity) {
      res.status(400).json({ error: `Insufficient stock for ${item.prod.name} (${item.prod.stock} left).` });
      return;
    }
  }

  const subtotal = itemsToBuy.reduce((sum, i) => sum + i.prod.discounted_price * i.quantity, 0);
  const couponResult = evaluateCoupon(couponCode, subtotal);
  const discountAmount = couponResult.valid ? couponResult.discountAmount : 0;
  const deliveryCharge = deliveryOption === 'express' ? 149 : subtotal >= 999 ? 0 : 79;
  const totalAmount = Math.max(1, subtotal - discountAmount + deliveryCharge);

  const rzpKey = process.env.RAZORPAY_KEY_ID?.trim();
  const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  let gatewayOrderId = `order_test_${crypto.randomBytes(8).toString('hex')}`;
  let testMode = true;

  if (paymentMethod !== 'COD' && rzpKey && rzpSecret) {
    try {
      const authHeader = Buffer.from(`${rzpKey}:${rzpSecret}`).toString('base64');
      const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: Math.round(totalAmount * 100),
          currency: 'INR',
          receipt: `ck_${Date.now()}`,
        }),
      });
      if (rzpRes.ok) {
        const rzpData = (await rzpRes.json()) as { id: string };
        gatewayOrderId = rzpData.id;
        testMode = false;
      }
    } catch {
      // Fall back to clearly labelled Test Mode if gateway is unreachable
      testMode = true;
    }
  }

  // Create short-lived checkout intent token signed on server so client cannot tamper with totals or prices
  const intentPayload = {
    uid: req.authUser!.id,
    addressId,
    deliveryOption,
    couponCode: couponResult.valid ? couponResult.coupon.code : null,
    paymentMethod,
    gatewayOrderId,
    totalAmount,
    testMode,
    buyNowItem: buyNowItem || null,
    exp: Date.now() + 15 * 60_000,
  };
  const encodedIntent = Buffer.from(JSON.stringify(intentPayload)).toString('base64url');
  const intentSig = crypto.createHmac('sha256', TEST_PAYMENT_SECRET).update(encodedIntent).digest('base64url');

  res.json({
    gatewayOrderId,
    amount: totalAmount,
    currency: 'INR',
    subtotal,
    discountAmount,
    deliveryCharge,
    testMode,
    razorpayKeyId: testMode ? null : rzpKey,
    checkoutToken: `${encodedIntent}.${intentSig}`,
  });
});

// Verify payment & atomically place order
commerceRouter.post('/payments/verify', requireAuth, rateLimit(20, 60_000), (req: AuthenticatedRequest, res) => {
  const { checkoutToken, gatewayPaymentId, gatewaySignature, simulateTestPayment } = req.body as {
    checkoutToken?: string;
    gatewayPaymentId?: string;
    gatewaySignature?: string;
    simulateTestPayment?: boolean;
  };

  if (!checkoutToken || !checkoutToken.includes('.')) {
    res.status(400).json({ error: 'Invalid checkout session.' });
    return;
  }

  const [encodedIntent, providedIntentSig] = checkoutToken.split('.');
  const expectedIntentSig = crypto.createHmac('sha256', TEST_PAYMENT_SECRET).update(encodedIntent).digest('base64url');
  const a = Buffer.from(providedIntentSig);
  const b = Buffer.from(expectedIntentSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(400).json({ error: 'Checkout token signature mismatch.' });
    return;
  }

  const intent = JSON.parse(Buffer.from(encodedIntent, 'base64url').toString('utf8')) as {
    uid: string;
    addressId: string;
    deliveryOption: 'standard' | 'express';
    couponCode: string | null;
    paymentMethod: 'COD' | 'UPI' | 'CARD' | 'NETBANKING' | 'RAZORPAY';
    gatewayOrderId: string;
    totalAmount: number;
    testMode: boolean;
    buyNowItem: { productId: string; quantity: number; selectedColor?: string; selectedSize?: string } | null;
    exp: number;
  };

  if (intent.uid !== req.authUser!.id || Date.now() > intent.exp) {
    res.status(400).json({ error: 'Checkout session expired. Please retry.' });
    return;
  }

  let verifiedPaymentId = gatewayPaymentId || '';
  let verifiedSignature = gatewaySignature || '';

  if (intent.paymentMethod !== 'COD') {
    if (!intent.testMode) {
      const rzpSecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';
      const expectedRzpSig = crypto
        .createHmac('sha256', rzpSecret)
        .update(`${intent.gatewayOrderId}|${verifiedPaymentId}`)
        .digest('hex');
      const sigA = Buffer.from(verifiedSignature);
      const sigB = Buffer.from(expectedRzpSig);
      if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
        res.status(400).json({ error: 'Razorpay payment signature verification failed.' });
        return;
      }
    } else {
      if (!simulateTestPayment) {
        res.status(400).json({ error: 'Test payment confirmation required.' });
        return;
      }
      verifiedPaymentId = `pay_test_${crypto.randomBytes(6).toString('hex')}`;
      verifiedSignature = crypto
        .createHmac('sha256', TEST_PAYMENT_SECRET)
        .update(`${intent.gatewayOrderId}|${verifiedPaymentId}`)
        .digest('hex');
    }
  }

  const addressRow = db
    .prepare('SELECT * FROM addresses WHERE id = ? AND user_id = ?')
    .get(intent.addressId, req.authUser!.id) as any;
  if (!addressRow) {
    res.status(404).json({ error: 'Delivery address missing.' });
    return;
  }

  const orderId = generateId('ord');
  const orderNumber = `CK-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE');
  try {
    let itemsToBuy: Array<{ prod: any; quantity: number; selectedColor: string; selectedSize: string }> = [];
    if (intent.buyNowItem?.productId) {
      const prod = getProductWithSeller(intent.buyNowItem.productId);
      if (!prod) throw new Error('Product unavailable');
      itemsToBuy.push({
        prod,
        quantity: Math.max(1, Math.min(10, Math.floor(intent.buyNowItem.quantity || 1))),
        selectedColor: String(intent.buyNowItem.selectedColor || JSON.parse(prod.colors_json || '[]')[0] || ''),
        selectedSize: String(intent.buyNowItem.selectedSize || JSON.parse(prod.sizes_json || '[]')[0] || ''),
      });
    } else {
      const cartRows = db.prepare('SELECT * FROM cart_items WHERE user_id = ?').all(req.authUser!.id) as any[];
      for (const c of cartRows) {
        const prod = getProductWithSeller(c.product_id);
        if (prod) {
          itemsToBuy.push({
            prod,
            quantity: c.quantity,
            selectedColor: c.selected_color,
            selectedSize: c.selected_size,
          });
        }
      }
    }

    if (itemsToBuy.length === 0) {
      throw new Error('No items available to place order.');
    }

    for (const item of itemsToBuy) {
      if (item.prod.stock < item.quantity) {
        throw new Error(`Insufficient stock for ${item.prod.name}.`);
      }
    }

    const subtotal = itemsToBuy.reduce((sum, i) => sum + i.prod.discounted_price * i.quantity, 0);
    const couponResult = evaluateCoupon(intent.couponCode || undefined, subtotal);
    const discountAmount = couponResult.valid ? couponResult.discountAmount : 0;
    const deliveryCharge = intent.deliveryOption === 'express' ? 149 : subtotal >= 999 ? 0 : 79;
    const totalAmount = Math.max(1, subtotal - discountAmount + deliveryCharge);

    const paymentStatus = intent.paymentMethod === 'COD' ? 'cod_due' : 'paid';
    const initialStatus = intent.paymentMethod === 'COD' ? 'Order Placed' : 'Confirmed';
    const trackingHistory = [
      { status: 'Order Placed', timestamp: now, note: 'Order received by ClickKart.' },
      ...(initialStatus === 'Confirmed'
        ? [{ status: 'Confirmed', timestamp: now + 1000, note: 'Payment verified and seller notified.' }]
        : []),
    ];

    const addressSnapshot = {
      id: addressRow.id,
      userId: addressRow.user_id,
      fullName: addressRow.full_name,
      phone: addressRow.phone,
      line1: addressRow.line1,
      line2: addressRow.line2,
      city: addressRow.city,
      state: addressRow.state,
      postalCode: addressRow.postal_code,
      label: addressRow.label,
      isDefault: addressRow.is_default === 1,
      createdAt: addressRow.created_at,
    };

    db.prepare(
      `INSERT INTO orders (
        id, order_number, user_id, address_json, delivery_option, delivery_charge,
        subtotal, discount_amount, coupon_code, total_amount, payment_method, payment_status,
        status, tracking_history_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      orderId,
      orderNumber,
      req.authUser!.id,
      JSON.stringify(addressSnapshot),
      intent.deliveryOption,
      deliveryCharge,
      subtotal,
      discountAmount,
      couponResult.valid ? couponResult.coupon.code : null,
      totalAmount,
      intent.paymentMethod,
      paymentStatus,
      initialStatus,
      JSON.stringify(trackingHistory),
      now,
      now
    );

    for (const item of itemsToBuy) {
      const images = JSON.parse(item.prod.images_json || '[]') as string[];
      const lineTotal = item.prod.discounted_price * item.quantity;
      const commission = Math.round((lineTotal * (item.prod.commission_rate || 10)) / 100);

      db.prepare(
        `INSERT INTO order_items (
          id, order_id, product_id, seller_id, product_name, product_image,
          selected_color, selected_size, quantity, unit_price, commission_amount
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        generateId('oi'),
        orderId,
        item.prod.id,
        item.prod.seller_id,
        item.prod.name,
        images[0] || '',
        item.selectedColor,
        item.selectedSize,
        item.quantity,
        item.prod.discounted_price,
        commission
      );

      const newStock = item.prod.stock - item.quantity;
      db.prepare('UPDATE products SET stock = ?, sales_count = sales_count + ? WHERE id = ?').run(
        newStock,
        item.quantity,
        item.prod.id
      );

      db.prepare('UPDATE sellers SET total_sales = total_sales + ? WHERE id = ?').run(lineTotal, item.prod.seller_id);

      // Seller notifications
      db.prepare(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES (?, ?, ?, ?, 'order', 0, ?)`
      ).run(
        generateId('notif'),
        item.prod.seller_user_id,
        `New Order ${orderNumber}`,
        `${item.quantity}x ${item.prod.name} ordered (₹${lineTotal.toLocaleString('en-IN')}).`,
        now
      );

      if (newStock <= 5) {
        db.prepare(
          `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
           VALUES (?, ?, ?, ?, 'stock', 0, ?)`
        ).run(
          generateId('notif'),
          item.prod.seller_user_id,
          'Low Stock Alert',
          `${item.prod.name} has only ${newStock} unit(s) remaining.`,
          now
        );
      }
    }

    db.prepare(
      `INSERT INTO payments (id, order_id, user_id, gateway, gateway_order_id, gateway_payment_id, gateway_signature, amount, currency, method, status, is_test_mode, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?)`
    ).run(
      generateId('pay'),
      orderId,
      req.authUser!.id,
      intent.paymentMethod === 'COD' ? 'cod' : 'razorpay',
      intent.gatewayOrderId,
      verifiedPaymentId || null,
      verifiedSignature || null,
      totalAmount,
      intent.paymentMethod,
      paymentStatus,
      intent.testMode ? 1 : 0,
      now
    );

    if (!intent.buyNowItem) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(req.authUser!.id);
    }

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
       VALUES (?, ?, ?, ?, 'order', 0, ?)`
    ).run(
      generateId('notif'),
      req.authUser!.id,
      `Order ${orderNumber} Confirmed`,
      `Total ₹${totalAmount.toLocaleString('en-IN')} · ${intent.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Payment Verified'}.`,
      now
    );

    db.exec('COMMIT');
  } catch (err: any) {
    db.exec('ROLLBACK');
    res.status(400).json({ error: err?.message || 'Unable to complete order.' });
    return;
  }

  res.status(201).json({ orderId, orderNumber });
});

// Order listing & details
export function formatOrderRow(o: any) {
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id) as any[];
  return {
    id: o.id,
    orderNumber: o.order_number,
    userId: o.user_id,
    customerName: o.customer_name || undefined,
    customerEmail: o.customer_email || undefined,
    address: JSON.parse(o.address_json),
    deliveryOption: o.delivery_option,
    deliveryCharge: o.delivery_charge,
    subtotal: o.subtotal,
    discountAmount: o.discount_amount,
    couponCode: o.coupon_code,
    totalAmount: o.total_amount,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    status: o.status,
    trackingHistory: JSON.parse(o.tracking_history_json || '[]'),
    cancellationReason: o.cancellation_reason,
    returnReason: o.return_reason,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
    items: items.map((i) => ({
      id: i.id,
      orderId: i.order_id,
      productId: i.product_id,
      sellerId: i.seller_id,
      productName: i.product_name,
      productImage: i.product_image,
      selectedColor: i.selected_color,
      selectedSize: i.selected_size,
      quantity: i.quantity,
      unitPrice: i.unit_price,
      commissionAmount: i.commission_amount,
    })),
  };
}

commerceRouter.get('/orders', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(req.authUser!.id) as any[];
  res.json({ orders: rows.map(formatOrderRow) });
});

commerceRouter.get('/orders/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare('SELECT * FROM orders WHERE id = ? AND (user_id = ? OR ? = \'admin\')')
    .get(req.params.id, req.authUser!.id, req.authUser!.role) as any;
  if (!row) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  res.json({ order: formatOrderRow(row) });
});

commerceRouter.post('/orders/:id/cancel', requireAuth, (req: AuthenticatedRequest, res) => {
  const { reason } = req.body as { reason?: string };
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.authUser!.id) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (!['Order Placed', 'Confirmed', 'Processing', 'Packed'].includes(order.status)) {
    res.status(400).json({ error: 'Orders that have already shipped cannot be cancelled.' });
    return;
  }
  const now = Date.now();
  const history = JSON.parse(order.tracking_history_json || '[]');
  history.push({ status: 'Cancelled', timestamp: now, note: reason || 'Cancelled by customer.' });

  db.exec('BEGIN IMMEDIATE');
  try {
    const items = db.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').all(order.id) as Array<{
      product_id: string;
      quantity: number;
    }>;
    for (const item of items) {
      db.prepare('UPDATE products SET stock = stock + ? WHERE id = ?').run(item.quantity, item.product_id);
    }
    const nextPayStatus = order.payment_status === 'paid' ? 'refunded' : order.payment_status;
    db.prepare(
      "UPDATE orders SET status = 'Cancelled', payment_status = ?, cancellation_reason = ?, tracking_history_json = ?, updated_at = ? WHERE id = ?"
    ).run(nextPayStatus, (reason || 'Cancelled by customer').slice(0, 300), JSON.stringify(history), now, order.id);

    db.prepare(
      `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
       VALUES (?, ?, ?, ?, 'order', 0, ?)`
    ).run(
      generateId('notif'),
      req.authUser!.id,
      `Order ${order.order_number} Cancelled`,
      order.payment_status === 'paid' ? 'Refund has been initiated to your original payment method.' : 'Order cancelled.',
      now
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as any;
  res.json({ order: formatOrderRow(updated) });
});

commerceRouter.post('/orders/:id/return', requireAuth, (req: AuthenticatedRequest, res) => {
  const { reason } = req.body as { reason?: string };
  const order = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.authUser!.id) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'Delivered') {
    res.status(400).json({ error: 'Only delivered orders are eligible for return requests.' });
    return;
  }
  const now = Date.now();
  const history = JSON.parse(order.tracking_history_json || '[]');
  history.push({ status: 'Returned', timestamp: now, note: reason || 'Return requested by customer.' });

  db.prepare(
    "UPDATE orders SET status = 'Returned', return_reason = ?, tracking_history_json = ?, updated_at = ? WHERE id = ?"
  ).run((reason || 'Customer requested return').slice(0, 300), JSON.stringify(history), now, order.id);

  const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id) as any;
  res.json({ order: formatOrderRow(updated) });
});
