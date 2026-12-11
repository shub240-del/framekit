import { PGlite } from "@electric-sql/pglite";
import postgres from "postgres";

const schema = `
CREATE TABLE IF NOT EXISTS buyers (email text PRIMARY KEY, password text NOT NULL);
CREATE TABLE IF NOT EXISTS auth_attempts (bucket text PRIMARY KEY, count integer NOT NULL, until timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token text PRIMARY KEY, buyer text NOT NULL REFERENCES buyers, expires_at timestamptz NOT NULL);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS seller boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS orders (
 id text PRIMARY KEY, buyer text NOT NULL REFERENCES buyers, plan text NOT NULL CHECK(plan IN ('upfront','installments')),
 created_at timestamptz NOT NULL DEFAULT now(), checkout_id text UNIQUE, checkout_url text, customer_id text,
 schedule_id text UNIQUE, subscription_id text UNIQUE, canceled boolean NOT NULL DEFAULT false
);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_pending boolean NOT NULL DEFAULT false;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS schedule_start_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS schedule_end_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS active_buyer_order ON orders(buyer) WHERE NOT canceled;
CREATE TABLE IF NOT EXISTS payments (
 id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders, amount integer NOT NULL CHECK(amount BETWEEN 0 AND 6000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS invoices (
 id text PRIMARY KEY, order_id text NOT NULL REFERENCES orders, status text NOT NULL, due_at timestamptz, url text
);
ALTER TABLE payments ADD COLUMN IF NOT EXISTS invoice_id text;
CREATE UNIQUE INDEX IF NOT EXISTS single_payment_per_installment ON payments(invoice_id) WHERE invoice_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS export_kits (
  id text PRIMARY KEY, buyer text NOT NULL REFERENCES buyers, name text NOT NULL,
  prefix text NOT NULL, outputs jsonb NOT NULL, UNIQUE(buyer,name)
);
CREATE INDEX IF NOT EXISTS payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS invoices_order ON invoices(order_id);
`;

type Query = <T extends Record<string, unknown>>(query: string, values?: unknown[]) => Promise<T[]>;
const globalDb = globalThis as typeof globalThis & { framekitDb?: Promise<Query> };

async function connect(): Promise<Query> {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (url) {
    const db = postgres(url, { max: 3, prepare: false, connect_timeout: 8 });
    await db.begin(async transaction => {
      await transaction`SELECT pg_advisory_xact_lock(11583092)`;
      await transaction.unsafe(schema);
    });
    return async (query, values = []) => await db.unsafe(query, values as never[]) as never;
  }
  if (process.env.VERCEL || process.env.REQUIRE_POSTGRES === "1") {
    throw new Error("DATABASE_URL is required on this host");
  }
  const db = new PGlite(process.env.FRAMEKIT_LOCAL_DB ?? "./.data");
  await db.exec(schema);
  return async <T extends Record<string, unknown>>(query: string, values: unknown[] = []) =>
    (await db.query<T>(query, values)).rows;
}

export async function sql<T extends Record<string, unknown>>(query: string, values?: unknown[]): Promise<T[]> {
  globalDb.framekitDb ??= connect().catch(error => {
    globalDb.framekitDb = undefined;
    throw error;
  });
  return (await globalDb.framekitDb)<T>(query, values);
}
