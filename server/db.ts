import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const { Pool, types } = pg;

// Parse PostgreSQL BIGINT (OID 20) and NUMERIC (OID 1700) as JavaScript numbers
// so COUNT(*), SUM(...), and epoch millisecond timestamps match JSON API contracts.
types.setTypeParser(20, (val: string) => Number(val));
types.setTypeParser(1700, (val: string) => Number(val));

export interface DbQueryResult<T = Record<string, any>> {
  rows: T[];
  rowCount: number | null;
}

export interface DbConnection {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  execRaw?(sql: string): Promise<void>;
  release(): void | Promise<void>;
}

export interface DbExecutor {
  connect(): Promise<DbConnection>;
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  execRaw?(sql: string): Promise<void>;
  end(): Promise<void>;
}

export interface QueryRunner {
  query<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T[]>;
  queryOne<T = Record<string, any>>(sql: string, params?: unknown[]): Promise<T | null>;
  execute(sql: string, params?: unknown[]): Promise<{ rowCount: number }>;
  execRaw(sql: string): Promise<void>;
}

let poolInstance: DbExecutor | null = null;
let devPgliteExecutor: DbExecutor | null = null;
let devPgliteInitPromise: Promise<DbExecutor> | null = null;
let customExecutor: DbExecutor | null = null;

function resolveSslConfig(databaseUrl: string): boolean | { rejectUnauthorized: boolean } {
  const sslEnv = process.env.DATABASE_SSL?.trim().toLowerCase();
  if (sslEnv === 'false' || sslEnv === '0' || sslEnv === 'disable') {
    return false;
  }

  const rejectUnauthorized =
    process.env.DATABASE_SSL_REJECT_UNAUTHORIZED?.trim().toLowerCase() === 'true';

  if (sslEnv === 'true' || sslEnv === '1' || sslEnv === 'require') {
    return { rejectUnauthorized };
  }

  try {
    const parsed = new URL(databaseUrl);
    const sslMode = parsed.searchParams.get('sslmode')?.toLowerCase();
    if (sslMode === 'disable') {
      return false;
    }
    if (
      sslMode === 'require' ||
      sslMode === 'verify-ca' ||
      sslMode === 'verify-full' ||
      sslMode === 'no-verify'
    ) {
      return { rejectUnauthorized };
    }
    const host = parsed.hostname.toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1';
    if (!isLocalHost || process.env.NODE_ENV === 'production') {
      return { rejectUnauthorized };
    }
  } catch {
    if (process.env.NODE_ENV === 'production') {
      return { rejectUnauthorized };
    }
  }

  return false;
}

function normalizeRowValues(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    out[k] = typeof v === 'bigint' ? Number(v) : v;
  }
  return out;
}

async function createLocalDevPostgresExecutor(): Promise<DbExecutor> {
  const { PGlite } = await import('@electric-sql/pglite');
  const pgDataDir = path.resolve(process.cwd(), 'data', 'pgdata');
  fs.mkdirSync(path.dirname(pgDataDir), { recursive: true });

  const pgInstance = new PGlite(pgDataDir);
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

  console.warn(
    'DATABASE_URL is not set; using local embedded PostgreSQL (data/pgdata) for development.'
  );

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

export function setCustomDbExecutor(executor: DbExecutor | null): void {
  customExecutor = executor;
}

export async function getExecutor(): Promise<DbExecutor> {
  if (customExecutor) {
    return customExecutor;
  }
  if (poolInstance) {
    return poolInstance;
  }

  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'DATABASE_URL environment variable is not set. Configure a PostgreSQL connection string before starting the production server.'
      );
    }
    if (!devPgliteExecutor) {
      if (!devPgliteInitPromise) {
        devPgliteInitPromise = createLocalDevPostgresExecutor()
          .then((exec) => {
            devPgliteExecutor = exec;
            return exec;
          })
          .finally(() => {
            devPgliteInitPromise = null;
          });
      }
      return await devPgliteInitPromise;
    }
    return devPgliteExecutor;
  }

  const pool = new Pool({
    connectionString,
    ssl: resolveSslConfig(connectionString),
    max: Math.max(1, Number(process.env.PG_POOL_MAX) || 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });

  const exec: DbExecutor = {
    connect: () => pool.connect() as unknown as Promise<DbConnection>,
    query: <T = Record<string, any>>(sql: string, params?: unknown[]) =>
      pool.query(sql, params) as unknown as Promise<DbQueryResult<T>>,
    execRaw: async (sql) => {
      await pool.query(sql);
    },
    end: () => pool.end(),
  };
  poolInstance = exec;
  return exec;
}

export async function query<T = Record<string, any>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  const exec = await getExecutor();
  const result = await exec.query<T>(sql, params);
  return result.rows;
}

export async function queryOne<T = Record<string, any>>(
  sql: string,
  params: unknown[] = []
): Promise<T | null> {
  const rows = await query<T>(sql, params);
  return rows[0] ?? null;
}

export async function execute(
  sql: string,
  params: unknown[] = []
): Promise<{ rowCount: number }> {
  const exec = await getExecutor();
  const result = await exec.query(sql, params);
  return { rowCount: result.rowCount ?? 0 };
}

export async function withTransaction<T>(fn: (tx: QueryRunner) => Promise<T>): Promise<T> {
  const exec = await getExecutor();
  const conn = await exec.connect();
  try {
    await conn.query('BEGIN');
    const tx: QueryRunner = {
      async query<R = Record<string, any>>(sql: string, params: unknown[] = []): Promise<R[]> {
        const res = await conn.query<R>(sql, params);
        return res.rows;
      },
      async queryOne<R = Record<string, any>>(sql: string, params: unknown[] = []): Promise<R | null> {
        const res = await conn.query<R>(sql, params);
        return res.rows[0] ?? null;
      },
      async execute(sql: string, params: unknown[] = []): Promise<{ rowCount: number }> {
        const res = await conn.query(sql, params);
        return { rowCount: res.rowCount ?? 0 };
      },
      async execRaw(sql: string): Promise<void> {
        if (conn.execRaw) {
          await conn.execRaw(sql);
        } else {
          await conn.query(sql);
        }
      },
    };

    const result = await fn(tx);
    await conn.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await conn.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error(
        'PostgreSQL rollback failed:',
        rollbackErr instanceof Error ? rollbackErr.message : rollbackErr
      );
    }
    throw err;
  } finally {
    await conn.release();
  }
}

export async function checkDbConnection(): Promise<boolean> {
  try {
    await query('SELECT 1 AS ok');
    return true;
  } catch {
    return false;
  }
}

export async function initSchema(): Promise<void> {
  const { runMigrations } = await import('./migrate.ts');
  await runMigrations();
}

export async function closeDb(): Promise<void> {
  if (customExecutor) {
    await customExecutor.end();
    customExecutor = null;
  }
  if (devPgliteExecutor) {
    await devPgliteExecutor.end();
    devPgliteExecutor = null;
  }
  if (poolInstance) {
    await poolInstance.end();
    poolInstance = null;
  }
}
