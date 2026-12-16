import { Router } from 'express';
import { type AuthenticatedRequest, generateId, requireAuth } from '../auth.ts';
import { db } from '../db.ts';

export const catalogRouter = Router();

export function mapProductRow(r: any) {
  return {
    id: r.id,
    sellerId: r.seller_id,
    sellerName: r.seller_name || 'Verified Seller',
    sellerRating: typeof r.seller_rating === 'number' ? r.seller_rating : 4.6,
    categoryId: r.category_id,
    categoryName: r.category_name || '',
    subcategory: r.subcategory,
    brandId: r.brand_id,
    brandName: r.brand_name || '',
    name: r.name,
    slug: r.slug,
    description: r.description,
    originalPrice: r.original_price,
    discountedPrice: r.discounted_price,
    discountPercent: r.discount_percent,
    stock: r.stock,
    rating: r.rating,
    reviewCount: r.review_count,
    images: JSON.parse(r.images_json || '[]'),
    specs: JSON.parse(r.specs_json || '{}'),
    colors: JSON.parse(r.colors_json || '[]'),
    sizes: JSON.parse(r.sizes_json || '[]'),
    deliveryInfo: r.delivery_info,
    returnPolicy: r.return_policy,
    tags: JSON.parse(r.tags_json || '[]'),
    isDeal: r.is_deal === 1,
    isTrending: r.is_trending === 1,
    isNew: r.is_new === 1,
    isDemo: r.is_demo === 1,
    salesCount: r.sales_count,
    status: r.status,
    createdAt: r.created_at,
  };
}

const PRODUCT_JOIN_SQL = `
  SELECT p.*, s.store_name AS seller_name, s.rating AS seller_rating,
         c.name AS category_name, b.name AS brand_name
  FROM products p
  JOIN sellers s ON s.id = p.seller_id
  JOIN categories c ON c.id = p.category_id
  JOIN brands b ON b.id = p.brand_id
`;

catalogRouter.get('/meta', (_req, res) => {
  const categories = db.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all() as any[];
  const brands = db.prepare('SELECT * FROM brands ORDER BY featured DESC, name ASC').all() as any[];
  const banners = db.prepare('SELECT * FROM banners WHERE active = 1 ORDER BY sort_order ASC').all() as any[];
  const coupons = db.prepare('SELECT * FROM coupons WHERE active = 1').all() as any[];

  res.json({
    categories: categories.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      description: c.description,
      subcategories: JSON.parse(c.subcategories_json || '[]'),
      attributes: JSON.parse(c.attributes_json || '[]'),
      sortOrder: c.sort_order,
    })),
    brands: brands.map((b) => ({
      id: b.id,
      name: b.name,
      slug: b.slug,
      tagline: b.tagline,
      featured: b.featured === 1,
    })),
    banners: banners.map((b) => ({
      id: b.id,
      title: b.title,
      subtitle: b.subtitle,
      ctaText: b.cta_text,
      targetCategory: b.target_category,
      imageUrl: b.image_url,
      active: b.active === 1,
      sortOrder: b.sort_order,
    })),
    coupons: coupons.map((c) => ({
      id: c.id,
      code: c.code,
      discountType: c.discount_type,
      discountValue: c.discount_value,
      minOrder: c.min_order,
      maxDiscount: c.max_discount,
      active: c.active === 1,
      expiresAt: c.expires_at,
    })),
  });
});

catalogRouter.get('/products', (req, res) => {
  const {
    q,
    category,
    subcategory,
    brand,
    minPrice,
    maxPrice,
    minRating,
    minDiscount,
    sort,
    deal,
    trending,
    isNew,
    page = '1',
    limit = '24',
  } = req.query as Record<string, string | undefined>;

  const conditions: string[] = ["p.status = 'active'", "s.status = 'approved'"];
  const params: Array<string | number> = [];

  if (q && q.trim()) {
    const term = `%${q.trim().toLowerCase()}%`;
    conditions.push(
      '(LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ? OR LOWER(b.name) LIKE ? OR LOWER(c.name) LIKE ? OR LOWER(p.subcategory) LIKE ?)'
    );
    params.push(term, term, term, term, term);
  }
  if (category && category !== 'all') {
    conditions.push('(p.category_id = ? OR c.slug = ?)');
    params.push(category, category);
  }
  if (subcategory && subcategory !== 'all') {
    conditions.push('p.subcategory = ?');
    params.push(subcategory);
  }
  if (brand && brand !== 'all') {
    conditions.push('(p.brand_id = ? OR b.slug = ?)');
    params.push(brand, brand);
  }
  if (minPrice && Number.isFinite(Number(minPrice))) {
    conditions.push('p.discounted_price >= ?');
    params.push(Number(minPrice));
  }
  if (maxPrice && Number.isFinite(Number(maxPrice))) {
    conditions.push('p.discounted_price <= ?');
    params.push(Number(maxPrice));
  }
  if (minRating && Number.isFinite(Number(minRating))) {
    conditions.push('p.rating >= ?');
    params.push(Number(minRating));
  }
  if (minDiscount && Number.isFinite(Number(minDiscount))) {
    conditions.push('p.discount_percent >= ?');
    params.push(Number(minDiscount));
  }
  if (deal === 'true') conditions.push('p.is_deal = 1');
  if (trending === 'true') conditions.push('p.is_trending = 1');
  if (isNew === 'true') conditions.push('p.is_new = 1');

  let orderBy = 'p.sales_count DESC, p.created_at DESC';
  switch (sort) {
    case 'price_asc':
      orderBy = 'p.discounted_price ASC';
      break;
    case 'price_desc':
      orderBy = 'p.discounted_price DESC';
      break;
    case 'newest':
      orderBy = 'p.created_at DESC';
      break;
    case 'rating':
      orderBy = 'p.rating DESC, p.review_count DESC';
      break;
    case 'discount':
      orderBy = 'p.discount_percent DESC';
      break;
    default:
      orderBy = 'p.sales_count DESC, p.rating DESC';
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(48, Math.max(1, parseInt(limit, 10) || 24));
  const offset = (pageNum - 1) * limitNum;

  const whereClause = `WHERE ${conditions.join(' AND ')}`;
  const countRow = db
    .prepare(
      `SELECT COUNT(*) as total FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       ${whereClause}`
    )
    .get(...params) as { total: number };

  const rows = db
    .prepare(`${PRODUCT_JOIN_SQL} ${whereClause} ORDER BY ${orderBy} LIMIT ? OFFSET ?`)
    .all(...params, limitNum, offset) as any[];

  res.json({
    products: rows.map(mapProductRow),
    total: countRow.total,
    page: pageNum,
    totalPages: Math.max(1, Math.ceil(countRow.total / limitNum)),
  });
});

catalogRouter.get('/products/:id', (req, res) => {
  const row = db
    .prepare(`${PRODUCT_JOIN_SQL} WHERE (p.id = ? OR p.slug = ?) AND p.status = 'active'`)
    .get(req.params.id, req.params.id) as any;

  if (!row) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }

  const reviews = db
    .prepare("SELECT * FROM reviews WHERE product_id = ? AND status = 'approved' ORDER BY created_at DESC LIMIT 30")
    .all(row.id) as any[];

  const related = db
    .prepare(
      `${PRODUCT_JOIN_SQL} WHERE p.category_id = ? AND p.id != ? AND p.status = 'active' AND s.status = 'approved' ORDER BY p.sales_count DESC LIMIT 4`
    )
    .all(row.category_id, row.id) as any[];

  res.json({
    product: mapProductRow(row),
    reviews: reviews.map((rv) => ({
      id: rv.id,
      productId: rv.product_id,
      userId: rv.user_id,
      userName: rv.user_name,
      rating: rv.rating,
      title: rv.title,
      comment: rv.comment,
      verifiedPurchase: rv.verified_purchase === 1,
      status: rv.status,
      createdAt: rv.created_at,
    })),
    related: related.map(mapProductRow),
  });
});

catalogRouter.get('/search-suggestions', (req: AuthenticatedRequest, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const popular = ['Aether Titan X1', 'Lumina Headphones', 'Ultrabook', 'Running Sneakers', 'Espresso Brewer', 'Oak Armchair'];

  let history: string[] = [];
  if (req.authUser) {
    const hRows = db
      .prepare('SELECT query FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 6')
      .all(req.authUser.id) as Array<{ query: string }>;
    history = hRows.map((h) => h.query);
  }

  if (!q) {
    res.json({ products: [], categories: [], brands: [], popular, history });
    return;
  }

  const term = `%${q}%`;
  const products = db
    .prepare(
      `SELECT p.id, p.name, p.discounted_price, p.images_json, c.name AS category_name, b.name AS brand_name
       FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       WHERE p.status = 'active' AND s.status = 'approved'
         AND (LOWER(p.name) LIKE ? OR LOWER(b.name) LIKE ? OR LOWER(c.name) LIKE ?)
       ORDER BY p.sales_count DESC LIMIT 6`
    )
    .all(term, term, term) as any[];

  const categories = db
    .prepare('SELECT id, name, slug FROM categories WHERE LOWER(name) LIKE ? LIMIT 4')
    .all(term) as any[];

  const brands = db
    .prepare('SELECT id, name, slug FROM brands WHERE LOWER(name) LIKE ? LIMIT 4')
    .all(term) as any[];

  res.json({
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      price: p.discounted_price,
      image: JSON.parse(p.images_json || '[]')[0] || '',
      categoryName: p.category_name,
      brandName: p.brand_name,
    })),
    categories,
    brands,
    popular,
    history,
  });
});

catalogRouter.post('/search-history', requireAuth, (req: AuthenticatedRequest, res) => {
  const { query } = req.body as { query?: string };
  if (!query || typeof query !== 'string' || !query.trim()) {
    res.status(400).json({ error: 'Search query required.' });
    return;
  }
  const clean = query.trim().slice(0, 80);
  db.prepare('DELETE FROM search_history WHERE user_id = ? AND LOWER(query) = LOWER(?)').run(req.authUser!.id, clean);
  db.prepare('INSERT INTO search_history (id, user_id, query, created_at) VALUES (?, ?, ?, ?)').run(
    generateId('sh'),
    req.authUser!.id,
    clean,
    Date.now()
  );
  res.json({ ok: true });
});

catalogRouter.post('/products/:id/reviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const { rating, title, comment } = req.body as { rating?: number; title?: string; comment?: string };
  const product = db.prepare('SELECT id FROM products WHERE id = ?').get(req.params.id);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  const numRating = Number(rating);
  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
    return;
  }
  if (!title || !comment || title.trim().length < 3 || comment.trim().length < 5) {
    res.status(400).json({ error: 'Please include both a review headline and detailed feedback.' });
    return;
  }

  const purchased = db
    .prepare(
      `SELECT oi.id FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = ? AND oi.product_id = ? AND o.status != 'Cancelled' LIMIT 1`
    )
    .get(req.authUser!.id, req.params.id);

  const reviewId = generateId('rev');
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(
      `INSERT INTO reviews (id, product_id, user_id, user_name, rating, title, comment, verified_purchase, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'approved', ?)`
    ).run(
      reviewId,
      req.params.id,
      req.authUser!.id,
      req.authUser!.name,
      numRating,
      title.trim().slice(0, 120),
      comment.trim().slice(0, 1000),
      purchased ? 1 : 0,
      now
    );

    const stats = db
      .prepare("SELECT AVG(rating) as avg_rating, COUNT(*) as cnt FROM reviews WHERE product_id = ? AND status = 'approved'")
      .get(req.params.id) as { avg_rating: number; cnt: number };

    db.prepare('UPDATE products SET rating = ?, review_count = ? WHERE id = ?').run(
      Math.round((stats.avg_rating || 4.5) * 10) / 10,
      stats.cnt,
      req.params.id
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const created = db.prepare('SELECT * FROM reviews WHERE id = ?').get(reviewId) as any;
  res.status(201).json({
    review: {
      id: created.id,
      productId: created.product_id,
      userId: created.user_id,
      userName: created.user_name,
      rating: created.rating,
      title: created.title,
      comment: created.comment,
      verifiedPurchase: created.verified_purchase === 1,
      status: created.status,
      createdAt: created.created_at,
    },
  });
});
