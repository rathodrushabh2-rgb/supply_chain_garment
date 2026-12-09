import "server-only";
import { neon, types as neonTypes } from "@neondatabase/serverless";

export type Row = Record<string, any>;

/** A query that runs when awaited, or can be handed to sql.transaction([...]). */
export type Query = PromiseLike<Row[]>;

type Sql = {
  (strings: TemplateStringsArray, ...values: unknown[]): Query;
  query(text: string, values?: unknown[]): Query;
  transaction(queries: Query[]): Promise<Row[][]>;
};

// Dates stay "YYYY-MM-DD" strings (no timezone shifts); numerics and bigints become numbers.
const OVERRIDES: Record<number, (v: string) => unknown> = {
  1082: (v) => v,
  1700: (v) => parseFloat(v),
  20: (v) => Number(v),
};
const typeConfig = {
  getTypeParser: (id: number, format?: any) => OVERRIDES[id] ?? (neonTypes.getTypeParser as any)(id, format),
};

const URL_ = process.env.DATABASE_URL ?? "postgresql://user:pass@localhost/db";
const isLocal = /@(localhost|127\.0\.0\.1)[:/]/.test(URL_);

/** Plain Postgres (local development). Same calling style as the Neon HTTP driver. */
function localSql(): Sql {
  let pool: any;
  const getPool = () => {
    if (!pool) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const pg = require("pg");
      pool = new pg.Pool({ connectionString: URL_, max: 5, types: typeConfig });
    }
    return pool;
  };
  const make = (text: string, values: unknown[]) => {
    let p: Promise<Row[]> | undefined;
    const run = () => (p ??= getPool().query(text, values).then((r: any) => r.rows));
    return { text, values, then: (a: any, b: any) => run().then(a, b) } as Query & { text: string; values: unknown[] };
  };
  const fn = ((strings: TemplateStringsArray, ...values: unknown[]) => {
    let text = strings[0];
    values.forEach((_, i) => (text += "$" + (i + 1) + strings[i + 1]));
    return make(text, values);
  }) as unknown as Sql;
  fn.query = (text, values = []) => make(text, values);
  fn.transaction = async (queries) => {
    const c = await getPool().connect();
    try {
      await c.query("BEGIN");
      const out: Row[][] = [];
      for (const q of queries as any[]) out.push((await c.query(q.text, q.values)).rows);
      await c.query("COMMIT");
      return out;
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  };
  return fn;
}

function neonSql(): Sql {
  // The HTTP driver ignores a `types` option given to neon(); it only reads the driver-wide parsers.
  for (const [id, fn] of Object.entries(OVERRIDES)) neonTypes.setTypeParser(Number(id), fn as any);
  const n = neon(URL_);
  const fn = ((strings: TemplateStringsArray, ...values: unknown[]) => n(strings, ...values)) as unknown as Sql;
  fn.query = (text, values = []) => n.query(text, values as any[]) as unknown as Query;
  fn.transaction = (queries) => n.transaction(queries as any) as Promise<Row[][]>;
  return fn;
}

export const sql: Sql = isLocal ? localSql() : neonSql();

export const num = (v: unknown): number => (v === null || v === undefined || v === "" ? 0 : Number(v));

/** Audit-log insert, usable alone or inside sql.transaction([...]). */
export function auditQuery(userId: number | null, action: string, entity: string | null, entityId: number | null, details?: unknown) {
  return sql`INSERT INTO audit_log (user_id, action, entity, entity_id, details)
             VALUES (${userId}, ${action}, ${entity}, ${entityId}, ${details === undefined ? null : JSON.stringify(details)}::jsonb)`;
}

/** Reserve an id from a table's serial so a header and its lines can go in one transaction. */
export async function nextId(table: "customer_orders" | "cloth_orders" | "stitch_orders" | "stitch_receipts" | "dispatches" | "designs") {
  const [r] = await sql.query(`SELECT nextval(pg_get_serial_sequence('${table}', 'id'))::int AS id`);
  return r.id as number;
}

const NO_COLS = {
  customer_orders: "order_no",
  cloth_orders: "order_no",
  stitch_orders: "slip_no",
  dispatches: "bill_no",
} as const;

/** Next document number: highest plain number used so far + 1. */
export async function nextNo(table: keyof typeof NO_COLS): Promise<string> {
  const col = NO_COLS[table];
  const [r] = await sql.query(`SELECT coalesce(max(${col}::bigint), 0) + 1 AS n FROM ${table} WHERE ${col} ~ '^[0-9]{1,15}$'`);
  return String(r.n);
}

export async function getSettings(): Promise<Record<string, string>> {
  const rows = await sql`SELECT key, value FROM settings`;
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/**
 * Gives free finished stock to waiting customer orders, oldest order first, size by size.
 * Returns one row per order line that received pieces. Safe to run any time (inside a transaction too).
 */
export function autoAssignQuery() {
  return sql`
    UPDATE order_lines ol SET allocated = ol.allocated + g.give
    FROM (
      SELECT n.id, least(n.need, f.free - (n.cum - n.need))::int AS give
      FROM (
        SELECT ls.id, ls.variant_id, ls.category_id, ls.size, ls.qty - ls.allocated AS need,
               sum(ls.qty - ls.allocated) OVER (PARTITION BY ls.variant_id, ls.category_id, ls.size
                                                ORDER BY ls.order_date, ls.order_id, ls.id) AS cum
        FROM line_status ls WHERE ls.order_status = 'open' AND ls.qty > ls.allocated
      ) n
      JOIN (SELECT variant_id, category_id, size, free FROM item_stock WHERE free > 0) f
        ON f.variant_id = n.variant_id AND f.category_id = n.category_id AND f.size = n.size
      WHERE f.free - (n.cum - n.need) > 0
    ) g
    WHERE ol.id = g.id
    RETURNING ol.id, ol.order_id, g.give`;
}
