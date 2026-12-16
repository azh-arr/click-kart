import crypto from 'node:crypto';
import { Router } from 'express';
import { type AuthenticatedRequest, generateId, requireAuth, requireRole } from '../auth.ts';
import { db } from '../db.ts';
import { mapProductRow } from './catalog.ts';
import { formatOrderRow } from './commerce.ts';

export const dashboardsRouter = Router();

// ======================== SELLER PORTAL ========================
dashboardsRouter.get('/seller/overview', requireAuth, requireRole('seller', 'admin'), (req: AuthenticatedRequest, res) => {
  let seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.authUser!.id) as any;
  if (!seller && req.authUser!.role === 'admin') {
    const selId = generateId('sel');
    db.prepare(
      `INSERT INTO sellers (id, user_id, store_name, slug, description, gstin, status, commission_rate, rating, total_sales, created_at)
       VALUES (?, ?, 'ClickKart Direct', 'clickkart-direct', 'Official ClickKart Flagship Fulfillment', '27AABCC0001A1Z1', 'approved', 0, 4.9, 0, ?)`
    ).run(selId, req.authUser!.id, Date.now());
    seller = db.prepare('SELECT * FROM sellers WHERE id = ?').get(selId);
  }
  if (!seller) {
    res.status(404).json({ error: 'Seller profile not found.' });
    return;
  }

  const products = db
    .prepare(
      `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
       FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE p.seller_id = ?
       ORDER BY p.created_at DESC`
    )
    .all(seller.id) as any[];

  const orderItems = db
    .prepare(
      `SELECT oi.*, o.order_number, o.status AS order_status, o.created_at AS order_created, o.payment_method,
              u.name AS customer_name
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       JOIN users u ON u.id = o.user_id
       WHERE oi.seller_id = ?
       ORDER BY o.created_at DESC LIMIT 100`
    )
    .all(seller.id) as any[];

  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20')
    .all(req.authUser!.id) as any[];

  const grossRevenue = orderItems.reduce((s, item) => s + item.unit_price * item.quantity, 0);
  const totalCommission = orderItems.reduce((s, item) => s + item.commission_amount, 0);
  const netPayout = Math.max(0, grossRevenue - totalCommission);
  const lowStockProducts = products.filter((p) => p.stock <= 5);

  res.json({
    seller: {
      id: seller.id,
      userId: seller.user_id,
      storeName: seller.store_name,
      slug: seller.slug,
      description: seller.description,
      gstin: seller.gstin,
      status: seller.status,
      commissionRate: seller.commission_rate,
      rating: seller.rating,
      totalSales: seller.total_sales,
      createdAt: seller.created_at,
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
    orderItems,
    notifications: notifications.map((n) => ({
      id: n.id,
      title: n.title,
      message: n.message,
      type: n.type,
      isRead: n.is_read === 1,
      createdAt: n.created_at,
    })),
  });
});

dashboardsRouter.post('/seller/products', requireAuth, requireRole('seller', 'admin'), (req: AuthenticatedRequest, res) => {
  const seller = db.prepare('SELECT * FROM sellers WHERE user_id = ?').get(req.authUser!.id) as any;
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

  // Validate image URLs/data URIs safely (block javascript:)
  const safeImages = (Array.isArray(images) ? images : [])
    .filter((img): img is string => typeof img === 'string' && !img.trim().toLowerCase().startsWith('javascript:'))
    .slice(0, 5);
  if (safeImages.length === 0) {
    safeImages.push('svg:phone-display');
  }

  const id = generateId('prod');
  const slug = `${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-${crypto.randomBytes(2).toString('hex')}`;
  const discountPercent = Math.round(((orig - disc) / orig) * 100);

  db.prepare(
    `INSERT INTO products (
      id, seller_id, category_id, subcategory, brand_id, name, slug, description,
      original_price, discounted_price, discount_percent, stock, rating, review_count,
      images_json, specs_json, colors_json, sizes_json, delivery_info, return_policy,
      tags_json, is_deal, is_trending, is_new, is_demo, sales_count, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.8, 0, ?, ?, ?, ?, ?, ?, '["Live Seller"]', ?, 0, 1, 0, 0, 'active', ?)`
  ).run(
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
    Date.now()
  );

  res.status(201).json({ id });
});

dashboardsRouter.patch('/seller/products/:id', requireAuth, requireRole('seller', 'admin'), (req: AuthenticatedRequest, res) => {
  const seller = db.prepare('SELECT id FROM sellers WHERE user_id = ?').get(req.authUser!.id) as { id: string } | undefined;
  const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) as any;
  if (!prod || (!seller && req.authUser!.role !== 'admin') || (seller && prod.seller_id !== seller.id && req.authUser!.role !== 'admin')) {
    res.status(404).json({ error: 'Product not found or access denied.' });
    return;
  }

  const orig = req.body.originalPrice !== undefined ? Number(req.body.originalPrice) : prod.original_price;
  const disc = req.body.discountedPrice !== undefined ? Number(req.body.discountedPrice) : prod.discounted_price;
  const stk = req.body.stock !== undefined ? Math.max(0, Math.floor(Number(req.body.stock))) : prod.stock;
  const status = ['active', 'inactive', 'draft'].includes(req.body.status) ? req.body.status : prod.status;
  const discountPercent = Math.round(((orig - disc) / orig) * 100);

  db.prepare(
    'UPDATE products SET original_price = ?, discounted_price = ?, discount_percent = ?, stock = ?, status = ? WHERE id = ?'
  ).run(orig, disc, Math.max(0, discountPercent), stk, status, prod.id);

  res.json({ ok: true });
});

dashboardsRouter.delete('/seller/products/:id', requireAuth, requireRole('seller', 'admin'), (req: AuthenticatedRequest, res) => {
  const seller = db.prepare('SELECT id FROM sellers WHERE user_id = ?').get(req.authUser!.id) as { id: string } | undefined;
  const prod = db.prepare('SELECT seller_id FROM products WHERE id = ?').get(req.params.id) as { seller_id: string } | undefined;
  if (!prod || (req.authUser!.role !== 'admin' && prod.seller_id !== seller?.id)) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  db.prepare("UPDATE products SET status = 'inactive' WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

dashboardsRouter.patch('/seller/orders/:orderId/status', requireAuth, requireRole('seller', 'admin'), (req: AuthenticatedRequest, res) => {
  const { status } = req.body as { status?: string };
  const allowed = ['Confirmed', 'Processing', 'Packed', 'Shipped'];
  if (!status || !allowed.includes(status)) {
    res.status(400).json({ error: 'Sellers can update status to Confirmed, Processing, Packed, or Shipped.' });
    return;
  }
  const seller = db.prepare('SELECT id FROM sellers WHERE user_id = ?').get(req.authUser!.id) as { id: string } | undefined;
  const ownsItem = db
    .prepare('SELECT id FROM order_items WHERE order_id = ? AND seller_id = ? LIMIT 1')
    .get(req.params.orderId, seller?.id || '');
  if (!ownsItem && req.authUser!.role !== 'admin') {
    res.status(403).json({ error: 'Access denied for this order.' });
    return;
  }
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.orderId) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const now = Date.now();
  const history = JSON.parse(order.tracking_history_json || '[]');
  history.push({ status, timestamp: now, note: `Updated by seller to ${status}.` });

  db.prepare('UPDATE orders SET status = ?, tracking_history_json = ?, updated_at = ? WHERE id = ?').run(
    status,
    JSON.stringify(history),
    now,
    order.id
  );
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, ?, ?, 'order', 0, ?)`
  ).run(
    generateId('notif'),
    order.user_id,
    `Order ${order.order_number} · ${status}`,
    `Your package is now ${status}.`,
    now
  );
  res.json({ ok: true });
});

// ======================== ADMIN CONSOLE ========================
dashboardsRouter.get('/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
  const orders = db
    .prepare(
      `SELECT o.*, u.name AS customer_name, u.email AS customer_email
       FROM orders o
       JOIN users u ON u.id = o.user_id
       ORDER BY o.created_at DESC LIMIT 100`
    )
    .all() as any[];

  const products = db
    .prepare(
      `SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating, c.name AS category_name, b.name AS brand_name
       FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       ORDER BY p.created_at DESC`
    )
    .all() as any[];

  const customers = db
    .prepare("SELECT id, name, email, role, email_verified, phone, created_at FROM users ORDER BY created_at DESC")
    .all() as any[];

  const sellers = db
    .prepare(
      `SELECT s.*, u.email AS owner_email, u.name AS owner_name
       FROM sellers s JOIN users u ON u.id = s.user_id ORDER BY s.created_at DESC`
    )
    .all() as any[];

  const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all() as any[];
  const brands = db.prepare('SELECT * FROM brands ORDER BY name ASC').all() as any[];
  const coupons = db.prepare('SELECT * FROM coupons ORDER BY code ASC').all() as any[];
  const banners = db.prepare('SELECT * FROM banners ORDER BY sort_order ASC').all() as any[];
  const reviews = db
    .prepare(
      `SELECT r.*, p.name AS product_name FROM reviews r JOIN products p ON p.id = r.product_id ORDER BY r.created_at DESC LIMIT 60`
    )
    .all() as any[];

  const totalRevenue = orders
    .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded')
    .reduce((sum, o) => sum + o.total_amount, 0);

  const categorySales = db
    .prepare(
      `SELECT c.name AS category, COALESCE(SUM(oi.unit_price * oi.quantity), 0) AS revenue,
              COALESCE(SUM(oi.quantity), 0) AS units
       FROM categories c
       LEFT JOIN products p ON p.category_id = c.id
       LEFT JOIN order_items oi ON oi.product_id = p.id
       GROUP BY c.id ORDER BY revenue DESC LIMIT 8`
    )
    .all() as any[];

  res.json({
    kpis: {
      totalRevenue,
      totalOrders: orders.length,
      totalCustomers: customers.filter((u) => u.role === 'customer').length,
      totalProducts: products.filter((p) => p.status === 'active').length,
      pendingSellers: sellers.filter((s) => s.status === 'pending').length,
    },
    categorySales,
    orders: orders.map(formatOrderRow),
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
      sortOrder: c.sort_order,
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
      rating: rv.rating,
      title: rv.title,
      comment: rv.comment,
      verifiedPurchase: rv.verified_purchase === 1,
      status: rv.status,
      createdAt: rv.created_at,
    })),
  });
});

dashboardsRouter.patch('/admin/sellers/:id/status', requireAuth, requireRole('admin'), (req, res) => {
  const { status, commissionRate } = req.body as { status?: 'approved' | 'pending' | 'suspended'; commissionRate?: number };
  if (!status || !['approved', 'pending', 'suspended'].includes(status)) {
    res.status(400).json({ error: 'Invalid seller status.' });
    return;
  }
  const seller = db.prepare('SELECT * FROM sellers WHERE id = ?').get(req.params.id) as any;
  if (!seller) {
    res.status(404).json({ error: 'Seller not found.' });
    return;
  }
  const nextRate = Number.isFinite(Number(commissionRate))
    ? Math.min(35, Math.max(1, Number(commissionRate)))
    : seller.commission_rate;
  db.prepare('UPDATE sellers SET status = ?, commission_rate = ? WHERE id = ?').run(status, nextRate, seller.id);
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, ?, ?, 'promo', 0, ?)`
  ).run(
    generateId('notif'),
    seller.user_id,
    `Seller Store ${status === 'approved' ? 'Approved' : status === 'suspended' ? 'Suspended' : 'Updated'}`,
    status === 'approved'
      ? 'Your ClickKart seller account is approved. You can now publish products.'
      : `Your seller account status is now: ${status}.`,
    Date.now()
  );
  res.json({ ok: true });
});

dashboardsRouter.patch('/admin/orders/:id/status', requireAuth, requireRole('admin'), (req, res) => {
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
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id) as any;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  const now = Date.now();
  const history = JSON.parse(order.tracking_history_json || '[]');
  history.push({ status, timestamp: now, note: `Updated by ClickKart Operations to ${status}.` });

  const nextPayStatus = status === 'Refunded' ? 'refunded' : status === 'Delivered' ? 'paid' : order.payment_status;
  db.prepare('UPDATE orders SET status = ?, payment_status = ?, tracking_history_json = ?, updated_at = ? WHERE id = ?').run(
    status,
    nextPayStatus,
    JSON.stringify(history),
    now,
    order.id
  );
  db.prepare(
    `INSERT INTO notifications (id, user_id, title, message, type, is_read, created_at)
     VALUES (?, ?, ?, ?, 'order', 0, ?)`
  ).run(
    generateId('notif'),
    order.user_id,
    `Order ${order.order_number} · ${status}`,
    `Order status updated to ${status}.`,
    now
  );
  res.json({ ok: true });
});

dashboardsRouter.post('/admin/categories', requireAuth, requireRole('admin'), (req, res) => {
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
  db.prepare(
    `INSERT INTO categories (id, name, slug, description, subcategories_json, attributes_json, sort_order)
     VALUES (?, ?, ?, ?, ?, '["Brand", "Warranty"]', 99)`
  ).run(
    id,
    name.trim().slice(0, 60),
    slug,
    (description || '').trim().slice(0, 200),
    JSON.stringify(Array.isArray(subcategories) && subcategories.length ? subcategories : ['General'])
  );
  res.status(201).json({ id });
});

dashboardsRouter.post('/admin/brands', requireAuth, requireRole('admin'), (req, res) => {
  const { name, tagline } = req.body as { name?: string; tagline?: string };
  if (!name || name.trim().length < 2) {
    res.status(400).json({ error: 'Brand name required.' });
    return;
  }
  const id = generateId('br');
  const slug = `${name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${crypto.randomBytes(2).toString('hex')}`;
  db.prepare('INSERT INTO brands (id, name, slug, tagline, featured) VALUES (?, ?, ?, ?, 1)').run(
    id,
    name.trim().slice(0, 60),
    slug,
    (tagline || '').trim().slice(0, 120)
  );
  res.status(201).json({ id });
});

dashboardsRouter.post('/admin/coupons', requireAuth, requireRole('admin'), (req, res) => {
  const { code, discountType, discountValue, minOrder, maxDiscount } = req.body as Record<string, any>;
  if (!code || !['percent', 'flat'].includes(discountType) || Number(discountValue) <= 0) {
    res.status(400).json({ error: 'Valid coupon code, type, and discount value required.' });
    return;
  }
  const id = generateId('cpn');
  db.prepare(
    `INSERT INTO coupons (id, code, discount_type, discount_value, min_order, max_discount, active, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    String(code).trim().toUpperCase().slice(0, 20),
    discountType,
    Number(discountValue),
    Number(minOrder) || 0,
    maxDiscount ? Number(maxDiscount) : null,
    Date.now() + 86400000 * 90
  );
  res.status(201).json({ id });
});

dashboardsRouter.delete('/admin/coupons/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare('DELETE FROM coupons WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

dashboardsRouter.post('/admin/banners', requireAuth, requireRole('admin'), (req, res) => {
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
  db.prepare(
    `INSERT INTO banners (id, title, subtitle, cta_text, target_category, image_url, active, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, 1, 10)`
  ).run(id, title.trim().slice(0, 100), subtitle.trim().slice(0, 200), (ctaText || 'Shop Now').slice(0, 30), targetCategory || '', safeImg);
  res.status(201).json({ id });
});

dashboardsRouter.delete('/admin/banners/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare('DELETE FROM banners WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

dashboardsRouter.patch('/admin/reviews/:id/status', requireAuth, requireRole('admin'), (req, res) => {
  const { status } = req.body as { status?: 'approved' | 'hidden' };
  if (!status || !['approved', 'hidden'].includes(status)) {
    res.status(400).json({ error: 'Invalid review status.' });
    return;
  }
  db.prepare('UPDATE reviews SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ ok: true });
});

dashboardsRouter.post('/admin/products', requireAuth, requireRole('admin'), (req: AuthenticatedRequest, res) => {
  // Ensure an official ClickKart Direct seller record exists for admin-created products
  let directSeller = db.prepare("SELECT id FROM sellers WHERE slug = 'clickkart-direct'").get() as { id: string } | undefined;
  if (!directSeller) {
    const selId = generateId('sel');
    db.prepare(
      `INSERT INTO sellers (id, user_id, store_name, slug, description, gstin, status, commission_rate, rating, total_sales, created_at)
       VALUES (?, ?, 'ClickKart Direct', 'clickkart-direct', 'Official ClickKart Flagship Fulfillment', '27AABCC0001A1Z1', 'approved', 0, 4.9, 0, ?)`
    ).run(selId, req.authUser!.id, Date.now());
    directSeller = { id: selId };
  }

  const { name, categoryId, subcategory, brandId, description, originalPrice, discountedPrice, stock, images } = req.body as Record<string, any>;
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
  const slug = `${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48)}-${crypto.randomBytes(2).toString('hex')}`;
  const safeImages = Array.isArray(images) && images.length ? images : ['/src/assets/images/product_flagship_phone_1797254089911.jpg'];

  db.prepare(
    `INSERT INTO products (
      id, seller_id, category_id, subcategory, brand_id, name, slug, description,
      original_price, discounted_price, discount_percent, stock, rating, review_count,
      images_json, specs_json, colors_json, sizes_json, delivery_info, return_policy,
      tags_json, is_deal, is_trending, is_new, is_demo, sales_count, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 4.9, 0, ?, '{}', '["Standard"]', '["Standard"]', 'Free Priority Delivery', '10-Day Returnable', '["ClickKart Direct"]', ?, 1, 1, 0, 0, 'active', ?)`
  ).run(
    id,
    directSeller.id,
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
    Date.now()
  );
  res.status(201).json({ id });
});

dashboardsRouter.patch('/admin/products/:id', requireAuth, requireRole('admin'), (req, res) => {
  const prod = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id) as any;
  if (!prod) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const orig = req.body.originalPrice !== undefined ? Number(req.body.originalPrice) : prod.original_price;
  const disc = req.body.discountedPrice !== undefined ? Number(req.body.discountedPrice) : prod.discounted_price;
  const stk = req.body.stock !== undefined ? Math.max(0, Math.floor(Number(req.body.stock))) : prod.stock;
  const status = ['active', 'inactive', 'draft'].includes(req.body.status) ? req.body.status : prod.status;
  const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim().slice(0, 140) : prod.name;
  const discountPercent = Math.max(0, Math.round(((orig - disc) / orig) * 100));

  db.prepare(
    'UPDATE products SET name = ?, original_price = ?, discounted_price = ?, discount_percent = ?, stock = ?, status = ? WHERE id = ?'
  ).run(name, orig, disc, discountPercent, stk, status, prod.id);
  res.json({ ok: true });
});

dashboardsRouter.delete('/admin/products/:id', requireAuth, requireRole('admin'), (req, res) => {
  db.prepare("UPDATE products SET status = 'inactive' WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

dashboardsRouter.delete('/admin/categories/:id', requireAuth, requireRole('admin'), (req, res) => {
  const used = db.prepare('SELECT COUNT(*) as c FROM products WHERE category_id = ?').get(req.params.id) as { c: number };
  if (used.c > 0) {
    res.status(400).json({ error: 'Cannot delete a category that still contains products.' });
    return;
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

dashboardsRouter.delete('/admin/brands/:id', requireAuth, requireRole('admin'), (req, res) => {
  const used = db.prepare('SELECT COUNT(*) as c FROM products WHERE brand_id = ?').get(req.params.id) as { c: number };
  if (used.c > 0) {
    res.status(400).json({ error: 'Cannot delete a brand that still has products.' });
    return;
  }
  db.prepare('DELETE FROM brands WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

