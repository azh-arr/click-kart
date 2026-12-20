import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { createApp } from '../../server.ts';
import {
  type DbConnection,
  type DbExecutor,
  type DbQueryResult,
  checkDbConnection,
  closeDb,
  execute,
  query,
  queryOne,
  setCustomDbExecutor,
  withTransaction,
} from '../db.ts';
import { runMigrations } from '../migrate.ts';
import { importSqliteToPostgres } from '../scripts/import-sqlite-to-postgres.ts';
import { seedDatabaseIfEmpty } from '../seed.ts';

function normalizeRowValues(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === 'bigint' ? Number(v) : v;
  }
  return out;
}

function createPgliteExecutor(pgInstance: PGlite): DbExecutor {
  // Serialize connections so BEGIN/COMMIT transactions on a single PGlite instance never interleave
  let lockPromise = Promise.resolve();

  const runQuery = async <T = Record<string, any>>(
    sql: string,
    params: unknown[] = []
  ): Promise<DbQueryResult<T>> => {
    const res = await pgInstance.query<Record<string, unknown>>(sql, params);
    return {
      rows: res.rows.map((r) => normalizeRowValues(r) as T),
      rowCount: res.affectedRows ?? res.rows.length,
    };
  };

  return {
    async connect(): Promise<DbConnection> {
      let releaseLock!: () => void;
      const prev = lockPromise;
      lockPromise = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      await prev;

      return {
        query: runQuery,
        async execRaw(sql: string) {
          await pgInstance.exec(sql);
        },
        release() {
          releaseLock();
        },
      };
    },
    query: runQuery,
    async execRaw(sql: string) {
      await pgInstance.exec(sql);
    },
    async end() {
      await pgInstance.close();
    },
  };
}

let server: http.Server;
let baseUrl = '';
let pglite: PGlite | null = null;

async function api<T = any>(
  method: string,
  urlPath: string,
  options?: { token?: string; body?: unknown }
): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

before(async () => {
  // Use real DATABASE_URL if explicitly provided; otherwise run against in-memory PostgreSQL (PGlite)
  if (!process.env.DATABASE_URL?.trim()) {
    pglite = new PGlite();
    setCustomDbExecutor(createPgliteExecutor(pglite));
  }

  // Run migrations & non-destructive SQLite import if data/clickkart.db exists
  const migrationRes = await runMigrations();
  assert.ok(migrationRes.applied.length + migrationRes.skipped.length >= 1);

  const sqlitePath = path.resolve(process.cwd(), 'data', 'clickkart.db');
  if (fs.existsSync(sqlitePath)) {
    const beforeStat = fs.statSync(sqlitePath);
    const summary = await importSqliteToPostgres({ sqlitePath });
    assert.ok(fs.existsSync(sqlitePath), 'Original SQLite database must not be deleted');
    const afterStat = fs.statSync(sqlitePath);
    assert.equal(afterStat.size, beforeStat.size, 'Original SQLite database must remain unmodified');
    assert.equal(summary.tables.categories.targetRows, 13);
    assert.equal(summary.tables.products.targetRows, 16);
  }

  const app = await createApp({ serveFrontend: false });
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
  await closeDb();
});

test('1. Database connectivity, migration idempotency, and seed idempotency', async () => {
  assert.equal(await checkDbConnection(), true);

  const health = await api('GET', '/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.ok, true);
  assert.equal(health.data.database, 'postgresql');

  // Re-running migrations must be a no-op
  const secondRun = await runMigrations();
  assert.equal(secondRun.applied.length, 0);
  assert.ok(secondRun.skipped.includes('001_initial_schema.sql'));

  // Re-running seed must never overwrite or fail on existing data
  const countBefore = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM products');
  await seedDatabaseIfEmpty();
  const countAfter = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM products');
  assert.equal(countAfter?.c, countBefore?.c);
});

test('2. Transaction rollback and constraint integrity', async () => {
  const beforeCoupons = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM coupons');
  await assert.rejects(async () => {
    await withTransaction(async (tx) => {
      await tx.execute(
        "INSERT INTO coupons (id, code, discount_type, discount_value, min_order, active) VALUES ('cpn_tx_test', 'TXTEST', 'flat', 100, 500, 1)"
      );
      throw new Error('Simulated failure after insert');
    });
  }, /Simulated failure/);
  const afterCoupons = await queryOne<{ c: number }>('SELECT COUNT(*) AS c FROM coupons');
  assert.equal(afterCoupons?.c, beforeCoupons?.c, 'Rolled-back transaction must not persist partial writes');

  // Verify CHECK constraint blocks negative stock
  await assert.rejects(async () => {
    await execute("UPDATE products SET stock = -5 WHERE id = 'prod_titan_pro'");
  });
});

test('3. Registration, authentication, email verification, and first-run admin claim', async () => {
  const uniqueSuffix = Date.now();
  const customerEmail = `buyer.${uniqueSuffix}@example.com`;

  // Even if client passes accountType: 'admin', admin self-registration is blocked
  const regRes = await api('POST', '/api/auth/register', {
    body: {
      name: 'Priya Sharma',
      email: customerEmail,
      password: 'StrongPassword#2026',
      phone: '+91 99001 22334',
      accountType: 'admin',
    },
  });
  assert.equal(regRes.status, 201);
  assert.equal(regRes.data.user.role, 'customer');
  assert.equal(regRes.data.user.emailVerified, false);
  const customerToken = regRes.data.token as string;
  const code = regRes.data.devVerificationCode as string;

  // Duplicate email fails with 409
  const dupRes = await api('POST', '/api/auth/register', {
    body: { name: 'Dup User', email: customerEmail, password: 'StrongPassword#2026' },
  });
  assert.equal(dupRes.status, 409);

  // Verify email
  const verifyRes = await api('POST', '/api/auth/verify-email', {
    token: customerToken,
    body: { code },
  });
  assert.equal(verifyRes.status, 200);
  assert.equal(verifyRes.data.user.emailVerified, true);

  // Sign in with credentials & inspect /me
  const loginRes = await api('POST', '/api/auth/login', {
    body: { email: customerEmail, password: 'StrongPassword#2026' },
  });
  assert.equal(loginRes.status, 200);
  assert.ok(loginRes.data.token);

  const meRes = await api('GET', '/api/auth/me', { token: loginRes.data.token });
  assert.equal(meRes.status, 200);
  assert.equal(meRes.data.user.email, customerEmail);

  // First-run admin claim succeeds once, then rejects subsequent attempts
  const adminEmail = `admin.${uniqueSuffix}@clickkart.local`;
  const adminClaim = await api('POST', '/api/auth/admin-claim', {
    body: { name: 'Root Admin', email: adminEmail, password: 'AdminSecretPassword#2026' },
  });
  assert.equal(adminClaim.status, 201);
  assert.equal(adminClaim.data.user.role, 'admin');

  const secondClaim = await api('POST', '/api/auth/admin-claim', {
    body: { name: 'Attacker', email: `bad.${uniqueSuffix}@clickkart.local`, password: 'AdminSecretPassword#2026' },
  });
  assert.equal(secondClaim.status, 409);
});

test('4. Product catalog search, filtering, wishlist, and reviews', async () => {
  const metaRes = await api('GET', '/api/catalog/meta');
  assert.equal(metaRes.status, 200);
  assert.equal(metaRes.data.categories.length, 13);
  assert.equal(metaRes.data.brands.length, 9);

  const searchRes = await api('GET', '/api/catalog/products?q=titan&sort=price_asc');
  assert.equal(searchRes.status, 200);
  assert.ok(searchRes.data.total >= 2);
  assert.ok(searchRes.data.products.some((p: any) => p.id === 'prod_titan_pro'));
  assert.ok(searchRes.data.products[0].discountedPrice <= searchRes.data.products[1].discountedPrice);

  const suggestRes = await api('GET', '/api/catalog/search-suggestions?q=titan');
  assert.equal(suggestRes.status, 200);
  assert.ok(suggestRes.data.products.length >= 1);

  const detailRes = await api('GET', '/api/catalog/products/prod_titan_pro');
  assert.equal(detailRes.status, 200);
  assert.equal(detailRes.data.product.id, 'prod_titan_pro');
  assert.ok(Array.isArray(detailRes.data.reviews));
  assert.ok(Array.isArray(detailRes.data.related));

  const login = await api('POST', '/api/auth/demo-login', { body: { demoType: 'customer' } });
  const token = login.data.token as string;

  // Wishlist add is idempotent (ON CONFLICT DO NOTHING)
  const w1 = await api('POST', '/api/wishlist', { token, body: { productId: 'prod_titan_pro' } });
  const w2 = await api('POST', '/api/wishlist', { token, body: { productId: 'prod_titan_pro' } });
  assert.equal(w1.status, 200);
  assert.equal(w2.status, 200);

  const listWish = await api('GET', '/api/wishlist', { token });
  assert.equal(listWish.status, 200);
  assert.ok(listWish.data.items.some((i: any) => i.productId === 'prod_titan_pro'));

  const delWish = await api('DELETE', '/api/wishlist/prod_titan_pro', { token });
  assert.equal(delWish.status, 200);

  // Review posting transactionally updates product review_count & rating
  const revRes = await api('POST', '/api/catalog/products/prod_lumina_anc/reviews', {
    token,
    body: {
      rating: 4,
      title: 'Great acoustic separation',
      comment: 'Solid build quality and comfortable ear cushions for long coding sessions.',
    },
  });
  assert.equal(revRes.status, 201);
  const updatedProd = await queryOne<{ review_count: number }>('SELECT review_count FROM products WHERE id = $1', [
    'prod_lumina_anc',
  ]);
  assert.ok((updatedProd?.review_count ?? 0) >= 2);
});

test('5. Cart, checkout payment verification, stock deduction, cancellation, and return', async () => {
  const login = await api('POST', '/api/auth/demo-login', { body: { demoType: 'customer' } });
  const token = login.data.token as string;

  // Fetch demo customer address
  const addrList = await api('GET', '/api/auth/addresses', { token });
  assert.equal(addrList.status, 200);
  assert.ok(addrList.data.addresses.length >= 1);
  const addressId = addrList.data.addresses[0].id as string;

  const prodBefore = await queryOne<{ stock: number }>('SELECT stock FROM products WHERE id = $1', ['prod_titan_pro']);
  const stockBefore = prodBefore!.stock;

  // Add 2 units to cart
  const addCart = await api('POST', '/api/cart', {
    token,
    body: { productId: 'prod_titan_pro', quantity: 2, selectedColor: 'Natural Titanium', selectedSize: '256 GB' },
  });
  assert.equal(addCart.status, 200);

  const cartRes = await api('GET', '/api/cart', { token });
  assert.equal(cartRes.status, 200);
  assert.equal(cartRes.data.items.length, 1);
  assert.equal(cartRes.data.items[0].quantity, 2);

  // Coupon validation
  const couponRes = await api('POST', '/api/coupons/validate', {
    token,
    body: { code: 'WELCOME10', subtotal: 149998 },
  });
  assert.equal(couponRes.status, 200);
  assert.equal(couponRes.data.discountAmount, 2500);

  // Create payment order (Test Mode)
  const createPay = await api('POST', '/api/payments/create-order', {
    token,
    body: { addressId, deliveryOption: 'standard', couponCode: 'WELCOME10', paymentMethod: 'UPI' },
  });
  assert.equal(createPay.status, 200);
  assert.equal(createPay.data.testMode, true);
  assert.ok(createPay.data.checkoutToken);

  // Verify payment & place order
  const verifyPay = await api('POST', '/api/payments/verify', {
    token,
    body: { checkoutToken: createPay.data.checkoutToken, simulateTestPayment: true },
  });
  assert.equal(verifyPay.status, 201);
  const orderId = verifyPay.data.orderId as string;

  // Stock decremented & cart cleared
  const prodAfterOrder = await queryOne<{ stock: number }>('SELECT stock FROM products WHERE id = $1', [
    'prod_titan_pro',
  ]);
  assert.equal(prodAfterOrder!.stock, stockBefore - 2);

  const emptyCart = await api('GET', '/api/cart', { token });
  assert.equal(emptyCart.data.items.length, 0);

  // Cancel order and verify stock restoration + refund status
  const cancelRes = await api('POST', `/api/orders/${orderId}/cancel`, {
    token,
    body: { reason: 'Testing cancellation stock restore' },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.data.order.status, 'Cancelled');
  assert.equal(cancelRes.data.order.paymentStatus, 'refunded');

  const prodAfterCancel = await queryOne<{ stock: number }>('SELECT stock FROM products WHERE id = $1', [
    'prod_titan_pro',
  ]);
  assert.equal(prodAfterCancel!.stock, stockBefore);

  // Verify atomic failure when stock drops between create-order and verify
  const createLowStock = await api('POST', '/api/payments/create-order', {
    token,
    body: {
      addressId,
      deliveryOption: 'standard',
      paymentMethod: 'COD',
      buyNowItem: { productId: 'prod_nordic_chair', quantity: 2 },
    },
  });
  assert.equal(createLowStock.status, 200);
  await execute("UPDATE products SET stock = 1 WHERE id = 'prod_nordic_chair'");
  const failedVerify = await api('POST', '/api/payments/verify', {
    token,
    body: { checkoutToken: createLowStock.data.checkoutToken },
  });
  assert.equal(failedVerify.status, 400);
  assert.match(failedVerify.data.error, /Insufficient stock/i);
  // Restore stock
  await execute("UPDATE products SET stock = 11 WHERE id = 'prod_nordic_chair'");
});

test('6. Seller onboarding, product publishing, order fulfillment, and Admin overview', async () => {
  const uniqueSuffix = Date.now();
  const sellerEmail = `merchant.${uniqueSuffix}@example.com`;
  const sellerReg = await api('POST', '/api/auth/register', {
    body: {
      name: 'Vikram Desai',
      email: sellerEmail,
      password: 'SellerPassword#2026',
      accountType: 'seller',
      storeName: 'Desai Precision Audio',
    },
  });
  assert.equal(sellerReg.status, 201);
  const sellerToken = sellerReg.data.token as string;
  const sellerId = sellerReg.data.user.seller.id as string;

  // Pending seller cannot publish products
  const blockedPublish = await api('POST', '/api/seller/products', {
    token: sellerToken,
    body: {
      name: 'Studio Monitor Speaker Pair',
      categoryId: 'cat_mobiles',
      brandId: 'br_lumina',
      description: 'Active studio monitors with ribbon tweeters.',
      originalPrice: 19999,
      discountedPrice: 15999,
      stock: 15,
    },
  });
  assert.equal(blockedPublish.status, 403);

  // Admin logs in and approves seller
  const adminUsers = await query<{ email: string }>("SELECT email FROM users WHERE role = 'admin' LIMIT 1");
  assert.ok(adminUsers.length === 1);
  const adminLogin = await api('POST', '/api/auth/login', {
    body: { email: adminUsers[0].email, password: 'AdminSecretPassword#2026' },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token as string;

  const approveRes = await api('PATCH', `/api/admin/sellers/${sellerId}/status`, {
    token: adminToken,
    body: { status: 'approved', commissionRate: 9 },
  });
  assert.equal(approveRes.status, 200);

  // Approved seller publishes product
  const publishRes = await api('POST', '/api/seller/products', {
    token: sellerToken,
    body: {
      name: 'Studio Monitor Speaker Pair',
      categoryId: 'cat_mobiles',
      subcategory: 'Audio & Headphones',
      brandId: 'br_lumina',
      description: 'Active studio monitors with ribbon tweeters.',
      originalPrice: 19999,
      discountedPrice: 15999,
      stock: 15,
    },
  });
  assert.equal(publishRes.status, 201);
  const createdProductId = publishRes.data.id as string;

  // Published product appears in public catalog
  const catalogCheck = await api('GET', `/api/catalog/products/${createdProductId}`);
  assert.equal(catalogCheck.status, 200);
  assert.equal(catalogCheck.data.product.sellerName, 'Desai Precision Audio');

  // Seller overview returns accurate metrics
  const sellerOverview = await api('GET', '/api/seller/overview', { token: sellerToken });
  assert.equal(sellerOverview.status, 200);
  assert.equal(sellerOverview.data.metrics.totalProducts, 1);

  // Admin overview works (including PostgreSQL GROUP BY c.id, c.name)
  const adminOverview = await api('GET', '/api/admin/overview', { token: adminToken });
  assert.equal(adminOverview.status, 200);
  assert.ok(Array.isArray(adminOverview.data.categorySales));
  assert.ok(adminOverview.data.kpis.totalProducts >= 17);

  // Customer places buy-now COD order on new seller product -> seller packs -> admin delivers -> customer returns
  const custLogin = await api('POST', '/api/auth/demo-login', { body: { demoType: 'customer' } });
  const custToken = custLogin.data.token as string;
  const custAddrRes = await api('GET', '/api/auth/addresses', { token: custToken });
  const custAddrId = custAddrRes.data.addresses[0].id as string;

  const buyOrderCreate = await api('POST', '/api/payments/create-order', {
    token: custToken,
    body: {
      addressId: custAddrId,
      deliveryOption: 'standard',
      paymentMethod: 'COD',
      buyNowItem: { productId: createdProductId, quantity: 1 },
    },
  });
  assert.equal(buyOrderCreate.status, 200);

  const buyOrderVerify = await api('POST', '/api/payments/verify', {
    token: custToken,
    body: { checkoutToken: buyOrderCreate.data.checkoutToken },
  });
  assert.equal(buyOrderVerify.status, 201);
  const newOrderId = buyOrderVerify.data.orderId as string;

  const sellerPack = await api('PATCH', `/api/seller/orders/${newOrderId}/status`, {
    token: sellerToken,
    body: { status: 'Packed' },
  });
  assert.equal(sellerPack.status, 200);

  const adminDeliver = await api('PATCH', `/api/admin/orders/${newOrderId}/status`, {
    token: adminToken,
    body: { status: 'Delivered' },
  });
  assert.equal(adminDeliver.status, 200);

  const returnRes = await api('POST', `/api/orders/${newOrderId}/return`, {
    token: custToken,
    body: { reason: 'Testing return flow' },
  });
  assert.equal(returnRes.status, 200);
  assert.equal(returnRes.data.order.status, 'Returned');
});
