import crypto from 'node:crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, asyncHandler, generateId, rateLimit, requireAuth } from '../auth.ts';
import { type QueryRunner, execute, query, queryOne, withTransaction } from '../db.ts';
import { mapProductRow } from './catalog.ts';

export const commerceRouter = Router();

const TEST_PAYMENT_SECRET = crypto.randomBytes(32).toString('hex');

class CheckoutError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

async function getProductWithSeller(productId: string, runner?: QueryRunner, lockForUpdate = false) {
  const sql = `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating, s.commission_rate,
              s.user_id AS seller_user_id, c.name AS category_name, b.name AS brand_name
       FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE p.id = $1 AND p.status = 'active' AND s.status = 'approved'${lockForUpdate ? ' FOR UPDATE OF p' : ''}`;
  return runner ? await runner.queryOne<any>(sql, [productId]) : await queryOne<any>(sql, [productId]);
}

async function evaluateCoupon(code: string | undefined, subtotal: number, runner?: QueryRunner) {
  if (!code || !code.trim()) {
    return { valid: false, discountAmount: 0, coupon: null as any, message: '' };
  }
  const clean = code.trim().toUpperCase();
  const sql = 'SELECT * FROM coupons WHERE code = $1 AND active = 1';
  const c = runner ? await runner.queryOne<any>(sql, [clean]) : await queryOne<any>(sql, [clean]);
  if (!c) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'Invalid or inactive coupon code.' };
  }
  if (c.expires_at && Date.now() > Number(c.expires_at)) {
    return { valid: false, discountAmount: 0, coupon: null, message: 'This coupon has expired.' };
  }
  const minOrder = Number(c.min_order);
  if (subtotal < minOrder) {
    return {
      valid: false,
      discountAmount: 0,
      coupon: null,
      message: `Minimum order of ₹${minOrder.toLocaleString('en-IN')} required for ${c.code}.`,
    };
  }
  const discountValue = Number(c.discount_value);
  let discount = c.discount_type === 'percent' ? Math.round((subtotal * discountValue) / 100) : discountValue;
  if (c.max_discount !== null && c.max_discount !== undefined && discount > Number(c.max_discount)) {
    discount = Number(c.max_discount);
  }
  discount = Math.min(discount, subtotal);
  return {
    valid: true,
    discountAmount: discount,
    coupon: c,
    message: `Saved ₹${discount.toLocaleString('en-IN')} with ${c.code}`,
  };
}

// Cart routes
commerceRouter.get(
  '/cart',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const rows = await query<any>(
      `SELECT ci.id AS cart_id, ci.quantity, ci.selected_color, ci.selected_size,
              p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
       FROM cart_items ci
       JOIN products p ON p.id = ci.product_id
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE ci.user_id = $1 AND p.status = 'active'
       ORDER BY ci.updated_at DESC`,
      [req.authUser!.id]
    );

    res.json({
      items: rows.map((r) => ({
        id: r.cart_id,
        productId: r.id,
        quantity: Number(r.quantity),
        selectedColor: r.selected_color,
        selectedSize: r.selected_size,
        product: mapProductRow(r),
      })),
    });
  })
);

commerceRouter.post(
  '/cart',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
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
    const prod = await getProductWithSeller(productId);
    if (!prod) {
      res.status(404).json({ error: 'Product unavailable.' });
      return;
    }
    const qty = Math.max(1, Math.min(10, Math.floor(Number(quantity) || 1)));
    const prodStock = Number(prod.stock);
    if (prodStock < qty) {
      res.status(400).json({ error: `Only ${prodStock} units left in stock.` });
      return;
    }

    const color = String(selectedColor || JSON.parse(prod.colors_json || '[]')[0] || '').slice(0, 60);
    const size = String(selectedSize || JSON.parse(prod.sizes_json || '[]')[0] || '').slice(0, 60);

    const existing = await queryOne<{ id: string; quantity: number }>(
      'SELECT id, quantity FROM cart_items WHERE user_id = $1 AND product_id = $2 AND selected_color = $3 AND selected_size = $4',
      [req.authUser!.id, productId, color, size]
    );

    if (existing) {
      const nextQty = Math.min(prodStock, Math.min(10, Number(existing.quantity) + qty));
      await execute('UPDATE cart_items SET quantity = $1, updated_at = $2 WHERE id = $3', [
        nextQty,
        Date.now(),
        existing.id,
      ]);
    } else {
      await execute(
        'INSERT INTO cart_items (id, user_id, product_id, quantity, selected_color, selected_size, updated_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        [generateId('cart'), req.authUser!.id, productId, qty, color, size, Date.now()]
      );
    }
    res.json({ ok: true });
  })
);

commerceRouter.patch(
  '/cart/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const qty = Math.floor(Number(req.body?.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 10) {
      res.status(400).json({ error: 'Quantity must be between 1 and 10.' });
      return;
    }
    const row = await queryOne<{ id: string; stock: number }>(
      'SELECT ci.id, p.stock FROM cart_items ci JOIN products p ON p.id = ci.product_id WHERE ci.id = $1 AND ci.user_id = $2',
      [req.params.id, req.authUser!.id]
    );
    if (!row) {
      res.status(404).json({ error: 'Cart item not found.' });
      return;
    }
    if (qty > Number(row.stock)) {
      res.status(400).json({ error: `Only ${row.stock} units available in stock.` });
      return;
    }
    await execute('UPDATE cart_items SET quantity = $1, updated_at = $2 WHERE id = $3', [qty, Date.now(), row.id]);
    res.json({ ok: true });
  })
);

commerceRouter.delete(
  '/cart/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await execute('DELETE FROM cart_items WHERE id = $1 AND user_id = $2', [req.params.id, req.authUser!.id]);
    res.json({ ok: true });
  })
);

// Wishlist routes
commerceRouter.get(
  '/wishlist',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const rows = await query<any>(
      `SELECT wi.id AS wish_id, wi.created_at AS wish_created,
              p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
       FROM wishlist_items wi
       JOIN products p ON p.id = wi.product_id
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE wi.user_id = $1 AND p.status = 'active'
       ORDER BY wi.created_at DESC`,
      [req.authUser!.id]
    );

    res.json({
      items: rows.map((r) => ({
        id: r.wish_id,
        productId: r.id,
        createdAt: Number(r.wish_created),
        product: mapProductRow(r),
      })),
    });
  })
);

commerceRouter.post(
  '/wishlist',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { productId } = req.body as { productId?: string };
    if (!productId || !(await getProductWithSeller(productId))) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    await execute(
      'INSERT INTO wishlist_items (id, user_id, product_id, created_at) VALUES ($1, $2, $3, $4) ON CONFLICT (user_id, product_id) DO NOTHING',
      [generateId('wish'), req.authUser!.id, productId, Date.now()]
    );
    res.json({ ok: true });
  })
);

commerceRouter.delete(
  '/wishlist/:productId',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    await execute('DELETE FROM wishlist_items WHERE user_id = $1 AND product_id = $2', [
      req.authUser!.id,
      req.params.productId,
    ]);
    res.json({ ok: true });
  })
);

// Coupon validation
commerceRouter.post(
  '/coupons/validate',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { code, subtotal } = req.body as { code?: string; subtotal?: number };
    const result = await evaluateCoupon(code, Number(subtotal) || 0);
    if (!result.valid) {
      res.status(400).json({ error: result.message });
      return;
    }
    res.json({
      code: result.coupon.code,
      discountAmount: result.discountAmount,
      message: result.message,
    });
  })
);

// Payment order creation (Razorpay Live if keys configured, else Test Payment Mode)
commerceRouter.post(
  '/payments/create-order',
  requireAuth,
  rateLimit(20, 60_000),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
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
    const addressRow = await queryOne<any>('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [
      addressId,
      req.authUser!.id,
    ]);
    if (!addressRow) {
      res.status(404).json({ error: 'Selected delivery address not found.' });
      return;
    }

    const itemsToBuy: Array<{ prod: any; quantity: number; selectedColor: string; selectedSize: string }> = [];
    if (buyNowItem && buyNowItem.productId) {
      const prod = await getProductWithSeller(buyNowItem.productId);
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
      const cartRows = await query<any>('SELECT * FROM cart_items WHERE user_id = $1', [req.authUser!.id]);
      for (const c of cartRows) {
        const prod = await getProductWithSeller(c.product_id);
        if (prod) {
          itemsToBuy.push({
            prod,
            quantity: Number(c.quantity),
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
      if (Number(item.prod.stock) < item.quantity) {
        res.status(400).json({ error: `Insufficient stock for ${item.prod.name} (${item.prod.stock} left).` });
        return;
      }
    }

    const subtotal = itemsToBuy.reduce((sum, i) => sum + Number(i.prod.discounted_price) * i.quantity, 0);
    const couponResult = await evaluateCoupon(couponCode, subtotal);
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
        testMode = true;
      }
    }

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
  })
);

// Verify payment & atomically place order
commerceRouter.post(
  '/payments/verify',
  requireAuth,
  rateLimit(20, 60_000),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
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
    const expectedIntentSig = crypto
      .createHmac('sha256', TEST_PAYMENT_SECRET)
      .update(encodedIntent)
      .digest('base64url');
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

    const addressRow = await queryOne<any>('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [
      intent.addressId,
      req.authUser!.id,
    ]);
    if (!addressRow) {
      res.status(404).json({ error: 'Delivery address missing.' });
      return;
    }

    const orderId = generateId('ord');
    const orderNumber = `CK-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const now = Date.now();

    try {
      await withTransaction(async (tx) => {
        const itemsToBuy: Array<{ prod: any; quantity: number; selectedColor: string; selectedSize: string }> = [];
        if (intent.buyNowItem?.productId) {
          const prod = await getProductWithSeller(intent.buyNowItem.productId, tx, true);
          if (!prod) throw new CheckoutError('Product unavailable');
          itemsToBuy.push({
            prod,
            quantity: Math.max(1, Math.min(10, Math.floor(intent.buyNowItem.quantity || 1))),
            selectedColor: String(intent.buyNowItem.selectedColor || JSON.parse(prod.colors_json || '[]')[0] || ''),
            selectedSize: String(intent.buyNowItem.selectedSize || JSON.parse(prod.sizes_json || '[]')[0] || ''),
          });
        } else {
          const cartRows = await tx.query<any>(
            'SELECT * FROM cart_items WHERE user_id = $1 ORDER BY product_id ASC',
            [req.authUser!.id]
          );
          for (const c of cartRows) {
            const prod = await getProductWithSeller(c.product_id, tx, true);
            if (prod) {
              itemsToBuy.push({
                prod,
                quantity: Number(c.quantity),
                selectedColor: c.selected_color,
                selectedSize: c.selected_size,
              });
            }
          }
        }

        if (itemsToBuy.length === 0) {
          throw new CheckoutError('No items available to place order.');
        }

        for (const item of itemsToBuy) {
          if (Number(item.prod.stock) < item.quantity) {
            throw new CheckoutError(`Insufficient stock for ${item.prod.name}.`);
          }
        }

        const subtotal = itemsToBuy.reduce((sum, i) => sum + Number(i.prod.discounted_price) * i.quantity, 0);
        const couponResult = await evaluateCoupon(intent.couponCode || undefined, subtotal, tx);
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
          isDefault: Number(addressRow.is_default) === 1,
          createdAt: Number(addressRow.created_at),
        };

        await tx.execute(
          `INSERT INTO orders (
            id, order_number, user_id, address_json, delivery_option, delivery_charge,
            subtotal, discount_amount, coupon_code, total_amount, payment_method, payment_status,
            status, tracking_history_json, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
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
            now,
          ]
        );

        for (const item of itemsToBuy) {
          const images = JSON.parse(item.prod.images_json || '[]') as string[];
          const unitPrice = Number(item.prod.discounted_price);
          const lineTotal = unitPrice * item.quantity;
          const commission = Math.round((lineTotal * (Number(item.prod.commission_rate) || 10)) / 100);

          await tx.execute(
            `INSERT INTO order_items (
              id, order_id, product_id, seller_id, product_name, product_image,
              selected_color, selected_size, quantity, unit_price, commission_amount
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              generateId('oi'),
              orderId,
              item.prod.id,
              item.prod.seller_id,
              item.prod.name,
              images[0] || '',
              item.selectedColor,
              item.selectedSize,
              item.quantity,
              unitPrice,
              commission,
            ]
          );

          const stockRes = await tx.execute(
            'UPDATE products SET stock = stock - $1, sales_count = sales_count + $1 WHERE id = $2 AND stock >= $1',
            [item.quantity, item.prod.id]
          );
          if (stockRes.rowCount === 0) {
            throw new CheckoutError(`Insufficient stock for ${item.prod.name}.`);
          }

          const newStock = Number(item.prod.stock) - item.quantity;
          await tx.execute('UPDATE sellers SET total_sales = total_sales + $1 WHERE id = $2', [
            lineTotal,
            item.prod.seller_id,
          ]);

          await tx.execute(
            `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
             VALUES ($1, $2, $3, $4, 'order', 0, $5)`,
            [
              generateId('notif'),
              item.prod.seller_user_id,
              `New Order ${orderNumber}`,
              `${item.quantity}x ${item.prod.name} ordered (₹${lineTotal.toLocaleString('en-IN')}).`,
              now,
            ]
          );

          if (newStock <= 5) {
            await tx.execute(
              `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
               VALUES ($1, $2, $3, $4, 'stock', 0, $5)`,
              [
                generateId('notif'),
                item.prod.seller_user_id,
                'Low Stock Alert',
                `${item.prod.name} has only ${newStock} unit(s) remaining.`,
                now,
              ]
            );
          }
        }

        await tx.execute(
          `INSERT INTO payments (id, order_id, user_id, gateway, gateway_order_id, gateway_payment_id, gateway_signature, amount, currency, method, status, is_test_mode, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'INR', $9, $10, $11, $12)`,
          [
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
            now,
          ]
        );

        if (!intent.buyNowItem) {
          await tx.execute('DELETE FROM cart_items WHERE user_id = $1', [req.authUser!.id]);
        }

        await tx.execute(
          `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
           VALUES ($1, $2, $3, $4, 'order', 0, $5)`,
          [
            generateId('notif'),
            req.authUser!.id,
            `Order ${orderNumber} Confirmed`,
            `Total ₹${totalAmount.toLocaleString('en-IN')} · ${
              intent.paymentMethod === 'COD' ? 'Cash on Delivery' : 'Payment Verified'
            }.`,
            now,
          ]
        );
      });
    } catch (err) {
      if (err instanceof CheckoutError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }

    res.status(201).json({ orderId, orderNumber });
  })
);

function mapFormattedOrder(o: any, items: any[]) {
  return {
    id: o.id,
    orderNumber: o.order_number,
    userId: o.user_id,
    customerName: o.customer_name || undefined,
    customerEmail: o.customer_email || undefined,
    address: JSON.parse(o.address_json),
    deliveryOption: o.delivery_option,
    deliveryCharge: Number(o.delivery_charge),
    subtotal: Number(o.subtotal),
    discountAmount: Number(o.discount_amount),
    couponCode: o.coupon_code,
    totalAmount: Number(o.total_amount),
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    status: o.status,
    trackingHistory: JSON.parse(o.tracking_history_json || '[]'),
    cancellationReason: o.cancellation_reason,
    returnReason: o.return_reason,
    createdAt: Number(o.created_at),
    updatedAt: Number(o.updated_at),
    items: items.map((i) => ({
      id: i.id,
      orderId: i.order_id,
      productId: i.product_id,
      sellerId: i.seller_id,
      productName: i.product_name,
      productImage: i.product_image,
      selectedColor: i.selected_color,
      selectedSize: i.selected_size,
      quantity: Number(i.quantity),
      unitPrice: Number(i.unit_price),
      commissionAmount: Number(i.commission_amount),
    })),
  };
}

export async function formatOrderRow(o: any, runner?: QueryRunner) {
  const items = runner
    ? await runner.query<any>('SELECT * FROM order_items WHERE order_id = $1', [o.id])
    : await query<any>('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
  return mapFormattedOrder(o, items);
}

export async function formatOrderRows(orders: any[]) {
  if (orders.length === 0) return [];
  const orderIds = orders.map((o) => String(o.id));
  const allItems = await query<any>('SELECT * FROM order_items WHERE order_id = ANY($1::text[])', [orderIds]);
  const itemsByOrder = new Map<string, any[]>();
  for (const item of allItems) {
    const bucket = itemsByOrder.get(item.order_id);
    if (bucket) {
      bucket.push(item);
    } else {
      itemsByOrder.set(item.order_id, [item]);
    }
  }
  return orders.map((o) => mapFormattedOrder(o, itemsByOrder.get(o.id) || []));
}

commerceRouter.get(
  '/orders',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const rows = await query<any>('SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [
      req.authUser!.id,
    ]);
    res.json({ orders: await formatOrderRows(rows) });
  })
);

commerceRouter.get(
  '/orders/:id',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const row = await queryOne<any>("SELECT * FROM orders WHERE id = $1 AND (user_id = $2 OR $3 = 'admin')", [
      req.params.id,
      req.authUser!.id,
      req.authUser!.role,
    ]);
    if (!row) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order: await formatOrderRow(row) });
  })
);

commerceRouter.post(
  '/orders/:id/cancel',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { reason } = req.body as { reason?: string };

    const result = await withTransaction(async (tx) => {
      const order = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE', [
        req.params.id,
        req.authUser!.id,
      ]);
      if (!order) {
        return { ok: false as const, errorStatus: 404 as const, error: 'Order not found.' };
      }
      if (!['Order Placed', 'Confirmed', 'Processing', 'Packed'].includes(order.status)) {
        return {
          ok: false as const,
          errorStatus: 400 as const,
          error: 'Orders that have already shipped cannot be cancelled.',
        };
      }

      const now = Date.now();
      const history = JSON.parse(order.tracking_history_json || '[]');
      history.push({ status: 'Cancelled', timestamp: now, note: reason || 'Cancelled by customer.' });

      const items = await tx.query<{ product_id: string; quantity: number }>(
        'SELECT product_id, quantity FROM order_items WHERE order_id = $1',
        [order.id]
      );
      for (const item of items) {
        await tx.execute('UPDATE products SET stock = stock + $1 WHERE id = $2', [
          Number(item.quantity),
          item.product_id,
        ]);
      }

      const nextPayStatus = order.payment_status === 'paid' ? 'refunded' : order.payment_status;
      await tx.execute(
        "UPDATE orders SET status = 'Cancelled', payment_status = $1, cancellation_reason = $2, tracking_history_json = $3, updated_at = $4 WHERE id = $5",
        [nextPayStatus, (reason || 'Cancelled by customer').slice(0, 300), JSON.stringify(history), now, order.id]
      );

      await tx.execute(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'order', 0, $5)`,
        [
          generateId('notif'),
          req.authUser!.id,
          `Order ${order.order_number} Cancelled`,
          order.payment_status === 'paid'
            ? 'Refund has been initiated to your original payment method.'
            : 'Order cancelled.',
          now,
        ]
      );

      const updated = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1', [order.id]);
      return { ok: true as const, order: await formatOrderRow(updated, tx) };
    });

    if (!result.ok) {
      res.status(result.errorStatus).json({ error: result.error });
      return;
    }

    res.json({ order: result.order });
  })
);

commerceRouter.post(
  '/orders/:id/return',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { reason } = req.body as { reason?: string };

    const result = await withTransaction(async (tx) => {
      const order = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE', [
        req.params.id,
        req.authUser!.id,
      ]);
      if (!order) {
        return { ok: false as const, errorStatus: 404 as const, error: 'Order not found.' };
      }
      if (order.status !== 'Delivered') {
        return {
          ok: false as const,
          errorStatus: 400 as const,
          error: 'Only delivered orders are eligible for return requests.',
        };
      }

      const now = Date.now();
      const history = JSON.parse(order.tracking_history_json || '[]');
      history.push({ status: 'Returned', timestamp: now, note: reason || 'Return requested by customer.' });

      await tx.execute(
        "UPDATE orders SET status = 'Returned', return_reason = $1, tracking_history_json = $2, updated_at = $3 WHERE id = $4",
        [(reason || 'Customer requested return').slice(0, 300), JSON.stringify(history), now, order.id]
      );

      const updated = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1', [order.id]);
      return { ok: true as const, order: await formatOrderRow(updated, tx) };
    });

    if (!result.ok) {
      res.status(result.errorStatus).json({ error: result.error });
      return;
    }

    res.json({ order: result.order });
  })
);
