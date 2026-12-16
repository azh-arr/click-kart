import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { closeDb, withTransaction } from '../db.ts';
import { runMigrations } from '../migrate.ts';

interface TableImportSpec {
  table: string;
  conflictColumn: string;
  columns: readonly string[];
}

// Ordered strictly by foreign-key dependency graph
const TABLE_SPECS: readonly TableImportSpec[] = [
  {
    table: 'system_meta',
    conflictColumn: 'key',
    columns: ['key', 'value'],
  },
  {
    table: 'users',
    conflictColumn: 'id',
    columns: [
      'id',
      'name',
      'email',
      'password_hash',
      'role',
      'email_verified',
      'verification_token',
      'reset_token',
      'reset_expires',
      'auth_provider',
      'phone',
      'created_at',
    ],
  },
  {
    table: 'sellers',
    conflictColumn: 'id',
    columns: [
      'id',
      'user_id',
      'store_name',
      'slug',
      'description',
      'gstin',
      'status',
      'commission_rate',
      'rating',
      'total_sales',
      'created_at',
    ],
  },
  {
    table: 'categories',
    conflictColumn: 'id',
    columns: [
      'id',
      'name',
      'slug',
      'description',
      'subcategories_json',
      'attributes_json',
      'sort_order',
    ],
  },
  {
    table: 'brands',
    conflictColumn: 'id',
    columns: ['id', 'name', 'slug', 'tagline', 'featured'],
  },
  {
    table: 'banners',
    conflictColumn: 'id',
    columns: [
      'id',
      'title',
      'subtitle',
      'cta_text',
      'target_category',
      'image_url',
      'active',
      'sort_order',
    ],
  },
  {
    table: 'products',
    conflictColumn: 'id',
    columns: [
      'id',
      'seller_id',
      'category_id',
      'subcategory',
      'brand_id',
      'name',
      'slug',
      'description',
      'original_price',
      'discounted_price',
      'discount_percent',
      'stock',
      'rating',
      'review_count',
      'images_json',
      'specs_json',
      'colors_json',
      'sizes_json',
      'delivery_info',
      'return_policy',
      'tags_json',
      'is_deal',
      'is_trending',
      'is_new',
      'is_demo',
      'sales_count',
      'status',
      'created_at',
    ],
  },
  {
    table: 'addresses',
    conflictColumn: 'id',
    columns: [
      'id',
      'user_id',
      'full_name',
      'phone',
      'line1',
      'line2',
      'city',
      'state',
      'postal_code',
      'label',
      'is_default',
      'created_at',
    ],
  },
  {
    table: 'cart_items',
    conflictColumn: 'id',
    columns: [
      'id',
      'user_id',
      'product_id',
      'quantity',
      'selected_color',
      'selected_size',
      'updated_at',
    ],
  },
  {
    table: 'wishlist_items',
    conflictColumn: 'id',
    columns: ['id', 'user_id', 'product_id', 'created_at'],
  },
  {
    table: 'coupons',
    conflictColumn: 'id',
    columns: [
      'id',
      'code',
      'discount_type',
      'discount_value',
      'min_order',
      'max_discount',
      'active',
      'expires_at',
    ],
  },
  {
    table: 'orders',
    conflictColumn: 'id',
    columns: [
      'id',
      'order_number',
      'user_id',
      'address_json',
      'delivery_option',
      'delivery_charge',
      'subtotal',
      'discount_amount',
      'coupon_code',
      'total_amount',
      'payment_method',
      'payment_status',
      'status',
      'tracking_history_json',
      'cancellation_reason',
      'return_reason',
      'created_at',
      'updated_at',
    ],
  },
  {
    table: 'order_items',
    conflictColumn: 'id',
    columns: [
      'id',
      'order_id',
      'product_id',
      'seller_id',
      'product_name',
      'product_image',
      'selected_color',
      'selected_size',
      'quantity',
      'unit_price',
      'commission_amount',
    ],
  },
  {
    table: 'payments',
    conflictColumn: 'id',
    columns: [
      'id',
      'order_id',
      'user_id',
      'gateway',
      'gateway_order_id',
      'gateway_payment_id',
      'gateway_signature',
      'amount',
      'currency',
      'method',
      'status',
      'is_test_mode',
      'created_at',
    ],
  },
  {
    table: 'reviews',
    conflictColumn: 'id',
    columns: [
      'id',
      'product_id',
      'user_id',
      'user_name',
      'rating',
      'title',
      'comment',
      'verified_purchase',
      'status',
      'created_at',
    ],
  },
  {
    table: 'notifications',
    conflictColumn: 'id',
    columns: ['id', 'user_id', 'title', 'message', 'type', 'is_read', 'link', 'created_at'],
  },
  {
    table: 'search_history',
    conflictColumn: 'id',
    columns: ['id', 'user_id', 'query', 'created_at'],
  },
];

export interface ImportSummary {
  sqlitePath: string;
  tables: Record<string, { sourceRows: number; insertedRows: number; targetRows: number }>;
  totalSourceRows: number;
  totalInsertedRows: number;
}

export async function importSqliteToPostgres(options?: { sqlitePath?: string }): Promise<ImportSummary> {
  const sqlitePath = path.resolve(
    options?.sqlitePath || process.env.SQLITE_DB_PATH || path.join(process.cwd(), 'data', 'clickkart.db')
  );

  if (!fs.existsSync(sqlitePath)) {
    throw new Error(`SQLite database file not found at ${sqlitePath}`);
  }

  // Open strictly read-only so the original SQLite database is never modified or deleted
  const sqliteDb = new DatabaseSync(sqlitePath, { readOnly: true });

  try {
    await runMigrations();

    const summary: ImportSummary = {
      sqlitePath,
      tables: {},
      totalSourceRows: 0,
      totalInsertedRows: 0,
    };

    await withTransaction(async (tx) => {
      const existingTablesRows = sqliteDb
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>;
      const existingSqliteTables = new Set(existingTablesRows.map((r) => r.name));

      for (const spec of TABLE_SPECS) {
        if (!existingSqliteTables.has(spec.table)) {
          const targetRow = await tx.queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM ${spec.table}`);
          summary.tables[spec.table] = {
            sourceRows: 0,
            insertedRows: 0,
            targetRows: targetRow?.c ?? 0,
          };
          continue;
        }

        const selectSql = `SELECT ${spec.columns.join(', ')} FROM ${spec.table}`;
        const rows = sqliteDb.prepare(selectSql).all() as Array<Record<string, unknown>>;

        const placeholders = spec.columns.map((_, idx) => `$${idx + 1}`).join(', ');
        const insertSql = `
          INSERT INTO ${spec.table} (${spec.columns.join(', ')})
          VALUES (${placeholders})
          ON CONFLICT (${spec.conflictColumn}) DO NOTHING
        `;

        let insertedRows = 0;
        for (const row of rows) {
          const values = spec.columns.map((col) => (row[col] === undefined ? null : row[col]));
          const res = await tx.execute(insertSql, values);
          insertedRows += res.rowCount;
        }

        const targetRow = await tx.queryOne<{ c: number }>(`SELECT COUNT(*) AS c FROM ${spec.table}`);
        summary.tables[spec.table] = {
          sourceRows: rows.length,
          insertedRows,
          targetRows: targetRow?.c ?? 0,
        };
        summary.totalSourceRows += rows.length;
        summary.totalInsertedRows += insertedRows;
      }
    });

    return summary;
  } finally {
    sqliteDb.close();
  }
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  import('dotenv/config')
    .then(() => importSqliteToPostgres())
    .then((summary) => {
      console.log('SQLite -> PostgreSQL import completed (original SQLite file preserved).');
      console.log(`Total source rows read: ${summary.totalSourceRows}`);
      console.log(`Total new rows inserted: ${summary.totalInsertedRows}`);
      for (const [table, counts] of Object.entries(summary.tables)) {
        console.log(`  - ${table}: source=${counts.sourceRows}, inserted=${counts.insertedRows}, target=${counts.targetRows}`);
      }
    })
    .catch((err) => {
      console.error('SQLite -> PostgreSQL import failed:', err instanceof Error ? err.message : err);
      process.exitCode = 1;
    })
    .finally(async () => {
      await closeDb();
    });
}
