import { Router } from 'express';
import { type AuthenticatedRequest, asyncHandler, generateId, requireAuth } from '../auth.ts';
import { query, queryOne, withTransaction } from '../db.ts';

export const catalogRouter = Router();

export function mapProductRow(r: any) {
  return {
    id: r.id,
    sellerId: r.seller_id,
    sellerName: r.seller_name || 'Verified Seller',
    sellerRating: typeof r.seller_rating === 'number' ? r.seller_rating : Number(r.seller_rating ?? 4.6),
    categoryId: r.category_id,
    categoryName: r.category_name || '',
    subcategory: r.subcategory,
    brandId: r.brand_id,
    brandName: r.brand_name || '',
    name: r.name,
    slug: r.slug,
    description: r.description,
    originalPrice: Number(r.original_price),
    discountedPrice: Number(r.discounted_price),
    discountPercent: Number(r.discount_percent),
    stock: Number(r.stock),
    rating: Number(r.rating),
    reviewCount: Number(r.review_count),
    images: JSON.parse(r.images_json || '[]'),
    specs: JSON.parse(r.specs_json || '{}'),
    colors: JSON.parse(r.colors_json || '[]'),
    sizes: JSON.parse(r.sizes_json || '[]'),
    deliveryInfo: r.delivery_info,
    returnPolicy: r.return_policy,
    tags: JSON.parse(r.tags_json || '[]'),
    isDeal: Number(r.is_deal) === 1,
    isTrending: Number(r.is_trending) === 1,
    isNew: Number(r.is_new) === 1,
    isDemo: Number(r.is_demo) === 1,
    salesCount: Number(r.sales_count),
    status: r.status,
    createdAt: Number(r.created_at),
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

catalogRouter.get(
  '/meta',
  asyncHandler(async (_req, res) => {
    const [categories, brands, banners, coupons] = await Promise.all([
      query<any>('SELECT * FROM categories ORDER BY sort_order ASC'),
      query<any>('SELECT * FROM brands ORDER BY featured DESC, name ASC'),
      query<any>('SELECT * FROM banners WHERE active = 1 ORDER BY sort_order ASC'),
      query<any>('SELECT * FROM coupons WHERE active = 1'),
    ]);

    res.json({
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        description: c.description,
        subcategories: JSON.parse(c.subcategories_json || '[]'),
        attributes: JSON.parse(c.attributes_json || '[]'),
        sortOrder: Number(c.sort_order),
      })),
      brands: brands.map((b) => ({
        id: b.id,
        name: b.name,
        slug: b.slug,
        tagline: b.tagline,
        featured: Number(b.featured) === 1,
      })),
      banners: banners.map((b) => ({
        id: b.id,
        title: b.title,
        subtitle: b.subtitle,
        ctaText: b.cta_text,
        targetCategory: b.target_category,
        imageUrl: b.image_url,
        active: Number(b.active) === 1,
        sortOrder: Number(b.sort_order),
      })),
      coupons: coupons.map((c) => ({
        id: c.id,
        code: c.code,
        discountType: c.discount_type,
        discountValue: Number(c.discount_value),
        minOrder: Number(c.min_order),
        maxDiscount: c.max_discount !== null ? Number(c.max_discount) : null,
        active: Number(c.active) === 1,
        expiresAt: c.expires_at !== null ? Number(c.expires_at) : null,
      })),
    });
  })
);

catalogRouter.get(
  '/products',
  asyncHandler(async (req, res) => {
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
    const addParam = (val: string | number): string => {
      params.push(val);
      return `$${params.length}`;
    };

    if (q && q.trim()) {
      const pRef = addParam(`%${q.trim().toLowerCase()}%`);
      conditions.push(
        `(LOWER(p.name) LIKE ${pRef} OR LOWER(p.description) LIKE ${pRef} OR LOWER(b.name) LIKE ${pRef} OR LOWER(c.name) LIKE ${pRef} OR LOWER(p.subcategory) LIKE ${pRef})`
      );
    }
    if (category && category !== 'all') {
      const pRef = addParam(category);
      conditions.push(`(p.category_id = ${pRef} OR c.slug = ${pRef})`);
    }
    if (subcategory && subcategory !== 'all') {
      const pRef = addParam(subcategory);
      conditions.push(`p.subcategory = ${pRef}`);
    }
    if (brand && brand !== 'all') {
      const pRef = addParam(brand);
      conditions.push(`(p.brand_id = ${pRef} OR b.slug = ${pRef})`);
    }
    if (minPrice && Number.isFinite(Number(minPrice))) {
      const pRef = addParam(Number(minPrice));
      conditions.push(`p.discounted_price >= ${pRef}`);
    }
    if (maxPrice && Number.isFinite(Number(maxPrice))) {
      const pRef = addParam(Number(maxPrice));
      conditions.push(`p.discounted_price <= ${pRef}`);
    }
    if (minRating && Number.isFinite(Number(minRating))) {
      const pRef = addParam(Number(minRating));
      conditions.push(`p.rating >= ${pRef}`);
    }
    if (minDiscount && Number.isFinite(Number(minDiscount))) {
      const pRef = addParam(Number(minDiscount));
      conditions.push(`p.discount_percent >= ${pRef}`);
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
    const countRow = await queryOne<{ total: number }>(
      `SELECT COUNT(*) AS total FROM products p
       JOIN sellers s ON s.id = p.seller_id
       JOIN categories c ON c.id = p.category_id
       JOIN brands b ON b.id = p.brand_id
       ${whereClause}`,
      params
    );

    const limitPlaceholder = `$${params.length + 1}`;
    const offsetPlaceholder = `$${params.length + 2}`;
    const rows = await query<any>(
      `${PRODUCT_JOIN_SQL} ${whereClause} ORDER BY ${orderBy} LIMIT ${limitPlaceholder} OFFSET ${offsetPlaceholder}`,
      [...params, limitNum, offset]
    );

    const total = countRow?.total ?? 0;
    res.json({
      products: rows.map(mapProductRow),
      total,
      page: pageNum,
      totalPages: Math.max(1, Math.ceil(total / limitNum)),
    });
  })
);

catalogRouter.get(
  '/products/:id',
  asyncHandler(async (req, res) => {
    const row = await queryOne<any>(
      `${PRODUCT_JOIN_SQL} WHERE (p.id = $1 OR p.slug = $1) AND p.status = 'active'`,
      [req.params.id]
    );

    if (!row) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const [reviews, related] = await Promise.all([
      query<any>(
        "SELECT * FROM reviews WHERE product_id = $1 AND status = 'approved' ORDER BY created_at DESC LIMIT 30",
        [row.id]
      ),
      query<any>(
        `${PRODUCT_JOIN_SQL} WHERE p.category_id = $1 AND p.id != $2 AND p.status = 'active' AND s.status = 'approved' ORDER BY p.sales_count DESC LIMIT 4`,
        [row.category_id, row.id]
      ),
    ]);

    res.json({
      product: mapProductRow(row),
      reviews: reviews.map((rv) => ({
        id: rv.id,
        productId: rv.product_id,
        userId: rv.user_id,
        userName: rv.user_name,
        rating: Number(rv.rating),
        title: rv.title,
        comment: rv.comment,
        verifiedPurchase: Number(rv.verified_purchase) === 1,
        status: rv.status,
        createdAt: Number(rv.created_at),
      })),
      related: related.map(mapProductRow),
    });
  })
);

catalogRouter.get(
  '/search-suggestions',
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const popular = [
      'Aether Titan X1',
      'Lumina Headphones',
      'Ultrabook',
      'Running Sneakers',
      'Espresso Brewer',
      'Oak Armchair',
    ];

    let history: string[] = [];
    if (req.authUser) {
      const hRows = await query<{ query: string }>(
        'SELECT query FROM search_history WHERE user_id = $1 ORDER BY created_at DESC LIMIT 6',
        [req.authUser.id]
      );
      history = hRows.map((h) => h.query);
    }

    if (!q) {
      res.json({ products: [], categories: [], brands: [], popular, history });
      return;
    }

    const term = `%${q}%`;
    const [products, categories, brands] = await Promise.all([
      query<any>(
        `SELECT p.id, p.name, p.discounted_price, p.images_json, c.name AS category_name, b.name AS brand_name
         FROM products p
         JOIN sellers s ON s.id = p.seller_id
         JOIN categories c ON c.id = p.category_id
         JOIN brands b ON b.id = p.brand_id
         WHERE p.status = 'active' AND s.status = 'approved'
           AND (LOWER(p.name) LIKE $1 OR LOWER(b.name) LIKE $1 OR LOWER(c.name) LIKE $1)
         ORDER BY p.sales_count DESC LIMIT 6`,
        [term]
      ),
      query<any>('SELECT id, name, slug FROM categories WHERE LOWER(name) LIKE $1 LIMIT 4', [term]),
      query<any>('SELECT id, name, slug FROM brands WHERE LOWER(name) LIKE $1 LIMIT 4', [term]),
    ]);

    res.json({
      products: products.map((p) => ({
        id: p.id,
        name: p.name,
        price: Number(p.discounted_price),
        image: JSON.parse(p.images_json || '[]')[0] || '',
        categoryName: p.category_name,
        brandName: p.brand_name,
      })),
      categories,
      brands,
      popular,
      history,
    });
  })
);

catalogRouter.post(
  '/search-history',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { query: rawQuery } = req.body as { query?: string };
    if (!rawQuery || typeof rawQuery !== 'string' || !rawQuery.trim()) {
      res.status(400).json({ error: 'Search query required.' });
      return;
    }
    const clean = rawQuery.trim().slice(0, 80);
    await withTransaction(async (tx) => {
      await tx.execute('DELETE FROM search_history WHERE user_id = $1 AND LOWER(query) = LOWER($2)', [
        req.authUser!.id,
        clean,
      ]);
      await tx.execute('INSERT INTO search_history (id, user_id, query, created_at) VALUES ($1, $2, $3, $4)', [
        generateId('sh'),
        req.authUser!.id,
        clean,
        Date.now(),
      ]);
    });
    res.json({ ok: true });
  })
);

catalogRouter.post(
  '/products/:id/reviews',
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const { rating, title, comment } = req.body as { rating?: number; title?: string; comment?: string };
    const product = await queryOne<{ id: string }>('SELECT id FROM products WHERE id = $1', [req.params.id]);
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

    const purchased = await queryOne<{ id: string }>(
      `SELECT oi.id FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
       WHERE o.user_id = $1 AND oi.product_id = $2 AND o.status != 'Cancelled' LIMIT 1`,
      [req.authUser!.id, req.params.id]
    );

    const reviewId = generateId('rev');
    const now = Date.now();
    const created = await withTransaction(async (tx) => {
      await tx.execute(
        `INSERT INTO reviews (id, product_id, user_id, user_name, rating, title, comment, verified_purchase, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'approved', $9)`,
        [
          reviewId,
          req.params.id,
          req.authUser!.id,
          req.authUser!.name,
          numRating,
          title.trim().slice(0, 120),
          comment.trim().slice(0, 1000),
          purchased ? 1 : 0,
          now,
        ]
      );

      const stats = await tx.queryOne<{ avg_rating: number | null; cnt: number }>(
        "SELECT AVG(rating)::double precision AS avg_rating, COUNT(*)::int AS cnt FROM reviews WHERE product_id = $1 AND status = 'approved'",
        [req.params.id]
      );

      await tx.execute('UPDATE products SET rating = $1, review_count = $2 WHERE id = $3', [
        Math.round(((stats?.avg_rating ?? 4.5) || 4.5) * 10) / 10,
        stats?.cnt ?? 1,
        req.params.id,
      ]);

      return await tx.queryOne<any>('SELECT * FROM reviews WHERE id = $1', [reviewId]);
    });

    res.status(201).json({
      review: {
        id: created.id,
        productId: created.product_id,
        userId: created.user_id,
        userName: created.user_name,
        rating: Number(created.rating),
        title: created.title,
        comment: created.comment,
        verifiedPurchase: Number(created.verified_purchase) === 1,
        status: created.status,
        createdAt: Number(created.created_at),
      },
    });
  })
);
