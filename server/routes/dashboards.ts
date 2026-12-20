import crypto from 'node:crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, asyncHandler, generateId, requireAuth, requireRole } from '../auth.ts';
import { execute, query, queryOne, withTransaction } from '../db.ts';
import { mapProductRow } from './catalog.ts';
import { formatOrderRows } from './commerce.ts';

export const dashboardsRouter = Router();

// ======================== SELLER PORTAL ========================
dashboardsRouter.get(
  '/seller/overview',
  requireAuth,
  requireRole('seller', 'admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    let seller = await queryOne<any>('SELECT * FROM sellers WHERE user_id = $1', [req.authUser!.id]);
    if (!seller && req.authUser!.role === 'admin') {
      const selId = generateId('sel');
      await execute(
        `INSERT INTO sellers (id, user_id, store_name, slug, description, gstin, status, commission_rate, rating, total_sales, created_at)
         VALUES ($1, $2, 'ClickKart Direct', 'clickkart-direct', 'Official ClickKart Flagship Fulfillment', '27AABCC0001A1Z1', 'approved', 0, 4.9, 0, $3)
         ON CONFLICT (user_id) DO NOTHING`,
        [selId, req.authUser!.id, Date.now()]
      );
      seller = await queryOne<any>('SELECT * FROM sellers WHERE user_id = $1', [req.authUser!.id]);
    }
    if (!seller) {
      res.status(404).json({ error: 'Seller profile not found.' });
      return;
    }

    const [products, orderItems, notifications] = await Promise.all([
      query<any>(
        `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
         FROM products p
         JOIN sellers s ON s.id = p.seller_id
         JOIN categories c ON c.id = p.category_id
         JOIN brands b ON b.id = p.brand_id
         WHERE p.seller_id = $1
         ORDER BY p.created_at DESC`,
        [seller.id]
      ),
      query<any>(
        `SELECT oi.*, o.order_number, o.status AS order_status, o.created_at AS order_created, o.payment_method,
                u.name AS customer_name
         FROM order_items oi
         JOIN orders o ON o.id = oi.order_id
         JOIN users u ON u.id = o.user_id
         WHERE oi.seller_id = $1
         ORDER BY o.created_at DESC LIMIT 100`,
        [seller.id]
      ),
      query<any>('SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [
        req.authUser!.id,
      ]),
    ]);

    const grossRevenue = orderItems.reduce((s, item) => s + Number(item.unit_price) * Number(item.quantity), 0);
    const totalCommission = orderItems.reduce((s, item) => s + Number(item.commission_amount), 0);
    const netPayout = Math.max(0, grossRevenue - totalCommission);
    const lowStockProducts = products.filter((p) => Number(p.stock) <= 5);

    res.json({
      seller: {
        id: seller.id,
        userId: seller.user_id,
        storeName: seller.store_name,
        slug: seller.slug,
        description: seller.description,
        gstin: seller.gstin,
        status: seller.status,
        commissionRate: Number(seller.commission_rate),
        rating: Number(seller.rating),
        totalSales: Number(seller.total_sales),
        createdAt: Number(seller.created_at),
      },
      metrics: {
        grossRevenue,
        totalCommission,
        netPayout,
        totalOrders: new Set(orderItems.map((i) => i.order_id)).size,
        totalProducts: products.length,
        lowStockCount: lowStockProducts.length,
      },
      products: products.map(mapProductRow),
      orderItems: orderItems.map((oi) => ({
        ...oi,
        quantity: Number(oi.quantity),
        unit_price: Number(oi.unit_price),
        commission_amount: Number(oi.commission_amount),
        order_created: Number(oi.order_created),
      })),
      notifications: notifications.map((n) => ({
        id: n.id,
        title: n.title,
        message: n.message,
        type: n.type,
        isRead: Number(n.is_read) === 1,
        createdAt: Number(n.created_at),
      })),
    });
  })
);

dashboardsRouter.post(
  '/seller/products',
  requireAuth,
  requireRole('seller', 'admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const seller = await queryOne<any>('SELECT * FROM sellers WHERE user_id = $1', [req.authUser!.id]);
    if (!seller) {
      res.status(404).json({ error: 'Seller profile not found.' });
      return;
    }
    if (seller.status !== 'approved') {
      res.status(403).json({ error: 'Your seller account requires admin approval before publishing products.' });
      return;
    }

    const {
      name,
      categoryId,
      subcategory,
      brandId,
      description,
      originalPrice,
      discountedPrice,
      stock,
      images,
      specs,
      colors,
      sizes,
      deliveryInfo,
      returnPolicy,
    } = req.body as Record<string, any>;

    if (!name || !categoryId || !brandId || !description) {
      res.status(400).json({ error: 'Product name, category, brand, and description are required.' });
      return;
    }
    const orig = Number(originalPrice);
    const disc = Number(discountedPrice);
    const stk = Math.floor(Number(stock));
    if (!Number.isFinite(orig) || !Number.isFinite(disc) || orig <= 0 || disc <= 0 || disc > orig) {
      res.status(400).json({ error: 'Invalid original or discounted pricing.' });
      return;
    }
    if (!Number.isFinite(stk) || stk < 0) {
      res.status(400).json({ error: 'Stock must be zero or positive.' });
      return;
    }

    const safeImages = (Array.isArray(images) ? images : [])
      .filter((img): img is string => typeof img === 'string' && !img.trim().toLowerCase().startsWith('javascript:'))
      .slice(0, 5);
    if (safeImages.length === 0) {
      safeImages.push('svg:phone-display');
    }

    const id = generateId('prod');
    const slug = `${String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 48)}-${crypto.randomBytes(2).toString('hex')}`;
    const discountPercent = Math.round(((orig - disc) / orig) * 100);

    await execute(
      `INSERT INTO products (
        id, seller_id, category_id, subcategory, brand_id, name, slug, description,
        original_price, discounted_price, discount_percent, stock, rating, review_count,
        images_json, specs_json, colors_json, sizes_json, delivery_info, return_policy,
        tags_json, is_deal, is_trending, is_new, is_demo, sales_count, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 4.8, 0, $13, $14, $15, $16, $17, $18, '["Live Seller"]', $19, 0, 1, 0, 0, 'active', $20)`,
      [
        id,
        seller.id,
        categoryId,
        String(subcategory || 'General').slice(0, 60),
        brandId,
        String(name).trim().slice(0, 140),
        slug,
        String(description).trim().slice(0, 2000),
        orig,
        disc,
        discountPercent,
        stk,
        JSON.stringify(safeImages),
        JSON.stringify(specs && typeof specs === 'object' ? specs : {}),
        JSON.stringify(Array.isArray(colors) && colors.length ? colors : ['Standard']),
        JSON.stringify(Array.isArray(sizes) && sizes.length ? sizes : ['Standard']),
        String(deliveryInfo || 'Free Delivery in 2–4 Days').slice(0, 120),
        String(returnPolicy || '7-Day Replacement Policy').slice(0, 120),
        discountPercent >= 15 ? 1 : 0,
        Date.now(),
      ]
    );

    res.status(201).json({ id });
  })
);

dashboardsRouter.patch(
  '/seller/products/:id',
  requireAuth,
  requireRole('seller', 'admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const [seller, prod] = await Promise.all([
      queryOne<{ id: string }>('SELECT id FROM sellers WHERE user_id = $1', [req.authUser!.id]),
      queryOne<any>('SELECT * FROM products WHERE id = $1', [req.params.id]),
    ]);
    if (
      !prod ||
      (!seller && req.authUser!.role !== 'admin') ||
      (seller && prod.seller_id !== seller.id && req.authUser!.role !== 'admin')
    ) {
      res.status(404).json({ error: 'Product not found or access denied.' });
      return;
    }

    const orig = req.body.originalPrice !== undefined ? Number(req.body.originalPrice) : Number(prod.original_price);
    const disc =
      req.body.discountedPrice !== undefined ? Number(req.body.discountedPrice) : Number(prod.discounted_price);
    const stk = req.body.stock !== undefined ? Math.max(0, Math.floor(Number(req.body.stock))) : Number(prod.stock);
    const status = ['active', 'inactive', 'draft'].includes(req.body.status) ? req.body.status : prod.status;
    const discountPercent = Math.round(((orig - disc) / orig) * 100);

    await execute(
      'UPDATE products SET original_price = $1, discounted_price = $2, discount_percent = $3, stock = $4, status = $5 WHERE id = $6',
      [orig, disc, Math.max(0, discountPercent), stk, status, prod.id]
    );

    res.json({ ok: true });
  })
);

dashboardsRouter.delete(
  '/seller/products/:id',
  requireAuth,
  requireRole('seller', 'admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const [seller, prod] = await Promise.all([
      queryOne<{ id: string }>('SELECT id FROM sellers WHERE user_id = $1', [req.authUser!.id]),
      queryOne<{ seller_id: string }>('SELECT seller_id FROM products WHERE id = $1', [req.params.id]),
    ]);
    if (!prod || (req.authUser!.role !== 'admin' && prod.seller_id !== seller?.id)) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    await execute("UPDATE products SET status = 'inactive' WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  })
);

dashboardsRouter.patch(
  '/seller/orders/:orderId/status',
  requireAuth,
  requireRole('seller', 'admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { status } = req.body as { status?: string };
    const allowed = ['Confirmed', 'Processing', 'Packed', 'Shipped'];
    if (!status || !allowed.includes(status)) {
      res.status(400).json({ error: 'Sellers can update status to Confirmed, Processing, Packed, or Shipped.' });
      return;
    }
    const seller = await queryOne<{ id: string }>('SELECT id FROM sellers WHERE user_id = $1', [req.authUser!.id]);
    const ownsItem = await queryOne<{ id: string }>(
      'SELECT id FROM order_items WHERE order_id = $1 AND seller_id = $2 LIMIT 1',
      [req.params.orderId, seller?.id || '']
    );
    if (!ownsItem && req.authUser!.role !== 'admin') {
      res.status(403).json({ error: 'Access denied for this order.' });
      return;
    }

    const result = await withTransaction(async (tx) => {
      const order = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.orderId]);
      if (!order) {
        return { notFound: true as const };
      }
      const now = Date.now();
      const history = JSON.parse(order.tracking_history_json || '[]');
      history.push({ status, timestamp: now, note: `Updated by seller to ${status}.` });

      await tx.execute('UPDATE orders SET status = $1, tracking_history_json = $2, updated_at = $3 WHERE id = $4', [
        status,
        JSON.stringify(history),
        now,
        order.id,
      ]);
      await tx.execute(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'order', 0, $5)`,
        [
          generateId('notif'),
          order.user_id,
          `Order ${order.order_number} · ${status}`,
          `Your package is now ${status}.`,
          now,
        ]
      );
      return { notFound: false as const };
    });

    if (result.notFound) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

// ======================== ADMIN CONSOLE ========================
dashboardsRouter.get(
  '/admin/overview',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (_req, res) => {
    const [orders, products, customers, sellers, categories, brands, coupons, banners, reviews, categorySales] =
      await Promise.all([
        query<any>(
          `SELECT o.*, u.name AS customer_name, u.email AS customer_email
           FROM orders o
           JOIN users u ON u.id = o.user_id
           ORDER BY o.created_at DESC LIMIT 100`
        ),
        query<any>(
          `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
           FROM products p
           JOIN sellers s ON s.id = p.seller_id
           JOIN categories c ON c.id = p.category_id
           JOIN brands b ON b.id = p.brand_id
           ORDER BY p.created_at DESC`
        ),
        query<any>('SELECT id, name, email, role, email_verified, phone, created_at FROM users ORDER BY created_at DESC'),
        query<any>(
          `SELECT s.*, u.email AS owner_email, u.name AS owner_name
           FROM sellers s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC`
        ),
        query<any>('SELECT * FROM categories ORDER BY sort_order ASC'),
        query<any>('SELECT * FROM brands ORDER BY name ASC'),
        query<any>('SELECT * FROM coupons ORDER BY code ASC'),
        query<any>('SELECT * FROM banners ORDER BY sort_order ASC'),
        query<any>(
          `SELECT r.*, p.name AS product_name FROM reviews r JOIN products p ON p.id = r.product_id ORDER BY r.created_at DESC LIMIT 60`
        ),
        query<any>(
          `SELECT c.name AS category,
                  COALESCE(SUM(oi.unit_price * oi.quantity), 0)::double precision AS revenue,
                  COALESCE(SUM(oi.quantity), 0)::int AS units
           FROM categories c
           LEFT JOIN products p ON p.category_id = c.id
           LEFT JOIN order_items oi ON oi.product_id = p.id
           GROUP BY c.id, c.name ORDER BY revenue DESC LIMIT 8`
        ),
      ]);

    const totalRevenue = orders
      .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded')
      .reduce((sum, o) => sum + Number(o.total_amount), 0);

    res.json({
      kpis: {
        totalRevenue,
        totalOrders: orders.length,
        totalCustomers: customers.filter((u) => u.role === 'customer').length,
        totalProducts: products.filter((p) => p.status === 'active').length,
        pendingSellers: sellers.filter((s) => s.status === 'pending').length,
      },
      categorySales,
      orders: await formatOrderRows(orders),
      products: products.map(mapProductRow),
      customers,
      sellers,
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        subcategories: JSON.parse(c.subcategories_json || '[]'),
        attributes: JSON.parse(c.attributes_json || '[]'),
        sortOrder: Number(c.sort_order),
      })),
      brands,
      coupons,
      banners,
      reviews: reviews.map((rv) => ({
        id: rv.id,
        productId: rv.product_id,
        productName: rv.product_name,
        userId: rv.user_id,
        userName: rv.user_name,
        rating: Number(rv.rating),
        title: rv.title,
        comment: rv.comment,
        verifiedPurchase: Number(rv.verified_purchase) === 1,
        status: rv.status,
        createdAt: Number(rv.created_at),
      })),
    });
  })
);

dashboardsRouter.patch(
  '/admin/sellers/:id/status',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { status, commissionRate } = req.body as {
      status?: 'approved' | 'pending' | 'suspended';
      commissionRate?: number;
    };
    if (!status || !['approved', 'pending', 'suspended'].includes(status)) {
      res.status(400).json({ error: 'Invalid seller status.' });
      return;
    }

    const updated = await withTransaction(async (tx) => {
      const seller = await tx.queryOne<any>('SELECT * FROM sellers WHERE id = $1', [req.params.id]);
      if (!seller) return false;

      const nextRate = Number.isFinite(Number(commissionRate))
        ? Math.min(35, Math.max(1, Number(commissionRate)))
        : Number(seller.commission_rate);
      await tx.execute('UPDATE sellers SET status = $1, commission_rate = $2 WHERE id = $3', [
        status,
        nextRate,
        seller.id,
      ]);
      await tx.execute(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'promo', 0, $5)`,
        [
          generateId('notif'),
          seller.user_id,
          `Seller Store ${status === 'approved' ? 'Approved' : status === 'suspended' ? 'Suspended' : 'Updated'}`,
          status === 'approved'
            ? 'Your ClickKart seller account is approved. You can now publish products.'
            : `Your seller account status is now: ${status}.`,
          Date.now(),
        ]
      );
      return true;
    });

    if (!updated) {
      res.status(404).json({ error: 'Seller not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

dashboardsRouter.patch(
  '/admin/orders/:id/status',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { status } = req.body as { status?: string };
    const validStatuses = [
      'Order Placed',
      'Confirmed',
      'Processing',
      'Packed',
      'Shipped',
      'Out for Delivery',
      'Delivered',
      'Cancelled',
      'Returned',
      'Refunded',
    ];
    if (!status || !validStatuses.includes(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const found = await withTransaction(async (tx) => {
      const order = await tx.queryOne<any>('SELECT * FROM orders WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!order) return false;

      const now = Date.now();
      const history = JSON.parse(order.tracking_history_json || '[]');
      history.push({ status, timestamp: now, note: `Updated by ClickKart Operations to ${status}.` });

      const nextPayStatus =
        status === 'Refunded' ? 'refunded' : status === 'Delivered' ? 'paid' : order.payment_status;
      await tx.execute(
        'UPDATE orders SET status = $1, payment_status = $2, tracking_history_json = $3, updated_at = $4 WHERE id = $5',
        [status, nextPayStatus, JSON.stringify(history), now, order.id]
      );
      await tx.execute(
        `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
         VALUES ($1, $2, $3, $4, 'order', 0, $5)`,
        [generateId('notif'), order.user_id, `Order ${order.order_number} · ${status}`, `Order status updated to ${status}.`, now]
      );
      return true;
    });

    if (!found) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true });
  })
);

dashboardsRouter.post(
  '/admin/categories',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { name, description, subcategories } = req.body as {
      name?: string;
      description?: string;
      subcategories?: string[];
    };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Category name required.' });
      return;
    }
    const id = generateId('cat');
    const slug = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
    await execute(
      `INSERT INTO categories (id, name, slug, description, subcategories_json, attributes_json, sort_order)
       VALUES ($1, $2, $3, $4, $5, '["Brand", "Warranty"]', 99)`,
      [
        id,
        name.trim().slice(0, 60),
        slug,
        (description || '').trim().slice(0, 200),
        JSON.stringify(Array.isArray(subcategories) && subcategories.length ? subcategories : ['General']),
      ]
    );
    res.status(201).json({ id });
  })
);

dashboardsRouter.post(
  '/admin/brands',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { name, tagline } = req.body as { name?: string; tagline?: string };
    if (!name || name.trim().length < 2) {
      res.status(400).json({ error: 'Brand name required.' });
      return;
    }
    const id = generateId('br');
    const slug = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
    await execute('INSERT INTO brands (id, name, slug, tagline, featured) VALUES ($1, $2, $3, $4, 1)', [
      id,
      name.trim().slice(0, 60),
      slug,
      (tagline || '').trim().slice(0, 120),
    ]);
    res.status(201).json({ id });
  })
);

dashboardsRouter.post(
  '/admin/coupons',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { code, discountType, discountValue, minOrder, maxDiscount } = req.body as Record<string, any>;
    if (!code || !['percent', 'flat'].includes(discountType) || Number(discountValue) <= 0) {
      res.status(400).json({ error: 'Valid coupon code, type, and discount value required.' });
      return;
    }
    const id = generateId('cpn');
    await execute(
      `INSERT INTO coupons (id, code, discount_type, discount_value, min_order, max_discount, active, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, 1, $7)`,
      [
        id,
        String(code).trim().toUpperCase().slice(0, 20),
        discountType,
        Number(discountValue),
        Number(minOrder) || 0,
        maxDiscount ? Number(maxDiscount) : null,
        Date.now() + 86400000 * 90,
      ]
    );
    res.status(201).json({ id });
  })
);

dashboardsRouter.delete(
  '/admin/coupons/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await execute('DELETE FROM coupons WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  })
);

dashboardsRouter.post(
  '/admin/banners',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { title, subtitle, ctaText, targetCategory, imageUrl } = req.body as Record<string, string>;
    if (!title || !subtitle) {
      res.status(400).json({ error: 'Banner title and subtitle required.' });
      return;
    }
    const safeImg =
      imageUrl && !imageUrl.trim().toLowerCase().startsWith('javascript:')
        ? imageUrl.trim()
        : '/src/assets/images/hero_marketplace_showcase_1797254089863.jpg';
    const id = generateId('ban');
    await execute(
      `INSERT INTO banners (id, title, subtitle, cta_text, target_category, image_url, active, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, 1, 10)`,
      [id, title.trim().slice(0, 100), subtitle.trim().slice(0, 200), (ctaText || 'Shop Now').slice(0, 30), targetCategory || '', safeImg]
    );
    res.status(201).json({ id });
  })
);

dashboardsRouter.delete(
  '/admin/banners/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await execute('DELETE FROM banners WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  })
);

dashboardsRouter.patch(
  '/admin/reviews/:id/status',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const { status } = req.body as { status?: 'approved' | 'hidden' };
    if (!status || !['approved', 'hidden'].includes(status)) {
      res.status(400).json({ error: 'Invalid review status.' });
      return;
    }
    await execute('UPDATE reviews SET status = $1 WHERE id = $2', [status, req.params.id]);
    res.json({ ok: true });
  })
);

dashboardsRouter.post(
  '/admin/products',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    let directSeller = await queryOne<{ id: string }>("SELECT id FROM sellers WHERE slug = 'clickkart-direct'");
    if (!directSeller) {
      const selId = generateId('sel');
      await execute(
        `INSERT INTO sellers (id, user_id, store_name, slug, description, gstin, status, commission_rate, rating, total_sales, created_at)
         VALUES ($1, $2, 'ClickKart Direct', 'clickkart-direct', 'Official ClickKart Flagship Fulfillment', '27AABCC0001A1Z1', 'approved', 0, 4.9, 0, $3)
         ON CONFLICT (slug) DO NOTHING`,
        [selId, req.authUser!.id, Date.now()]
      );
      directSeller = await queryOne<{ id: string }>("SELECT id FROM sellers WHERE slug = 'clickkart-direct'");
    }

    const { name, categoryId, subcategory, brandId, description, originalPrice, discountedPrice, stock, images } =
      req.body as Record<string, any>;
    if (!name || !categoryId || !brandId || !description) {
      res.status(400).json({ error: 'Name, category, brand, and description are required.' });
      return;
    }
    const orig = Number(originalPrice);
    const disc = Number(discountedPrice);
    const stk = Math.max(0, Math.floor(Number(stock) || 0));
    if (!Number.isFinite(orig) || !Number.isFinite(disc) || orig <= 0 || disc <= 0 || disc > orig) {
      res.status(400).json({ error: 'Invalid prices.' });
      return;
    }
    const discountPercent = Math.round(((orig - disc) / orig) * 100);
    const id = generateId('prod');
    const slug = `${String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 48)}-${crypto.randomBytes(2).toString('hex')}`;
    const safeImages =
      Array.isArray(images) && images.length ? images : ['/src/assets/images/product_flagship_phone_1797254089911.jpg'];

    await execute(
      `INSERT INTO products (
        id, seller_id, category_id, subcategory, brand_id, name, slug, description,
        original_price, discounted_price, discount_percent, stock, rating, review_count,
        images_json, specs_json, colors_json, sizes_json, delivery_info, return_policy,
        tags_json, is_deal, is_trending, is_new, is_demo, sales_count, status, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 4.9, 0, $13, '{}', '["Standard"]', '["Standard"]', 'Free Priority Delivery', '10-Day Returnable', '["ClickKart Direct"]', $14, 1, 1, 0, 0, 'active', $15)`,
      [
        id,
        directSeller!.id,
        categoryId,
        String(subcategory || 'General'),
        brandId,
        String(name).trim().slice(0, 140),
        slug,
        String(description).trim().slice(0, 2000),
        orig,
        disc,
        discountPercent,
        stk,
        JSON.stringify(safeImages),
        discountPercent >= 15 ? 1 : 0,
        Date.now(),
      ]
    );
    res.status(201).json({ id });
  })
);

dashboardsRouter.patch(
  '/admin/products/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const prod = await queryOne<any>('SELECT * FROM products WHERE id = $1', [req.params.id]);
    if (!prod) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const orig = req.body.originalPrice !== undefined ? Number(req.body.originalPrice) : Number(prod.original_price);
    const disc =
      req.body.discountedPrice !== undefined ? Number(req.body.discountedPrice) : Number(prod.discounted_price);
    const stk = req.body.stock !== undefined ? Math.max(0, Math.floor(Number(req.body.stock))) : Number(prod.stock);
    const status = ['active', 'inactive', 'draft'].includes(req.body.status) ? req.body.status : prod.status;
    const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 140) : prod.name;
    const discountPercent = Math.max(0, Math.round(((orig - disc) / orig) * 100));

    await execute(
      'UPDATE products SET name = $1, original_price = $2, discounted_price = $3, discount_percent = $4, stock = $5, status = $6 WHERE id = $7',
      [name, orig, disc, discountPercent, stk, status, prod.id]
    );
    res.json({ ok: true });
  })
);

dashboardsRouter.delete(
  '/admin/products/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    await execute("UPDATE products SET status = 'inactive' WHERE id = $1", [req.params.id]);
    res.json({ ok: true });
  })
);

dashboardsRouter.delete(
  '/admin/categories/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const used = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM products WHERE category_id = $1', [
      req.params.id,
    ]);
    if ((used?.c ?? 0) > 0) {
      res.status(400).json({ error: 'Cannot delete a category that still contains products.' });
      return;
    }
    await execute('DELETE FROM categories WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  })
);

dashboardsRouter.delete(
  '/admin/brands/:id',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const used = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM products WHERE brand_id = $1', [
      req.params.id,
    ]);
    if ((used?.c ?? 0) > 0) {
      res.status(400).json({ error: 'Cannot delete a brand that still has products.' });
      return;
    }
    await execute('DELETE FROM brands WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  })
);
