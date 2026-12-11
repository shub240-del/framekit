import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { sql } from "./db";
import { orderLicence } from "./access";

const scrypt = promisify(scryptCallback);
const cookie = "framekit_session";
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

async function currentSession() {
  const token = (await cookies()).get(cookie)?.value;
  if (!token) return null;
  const [session] = await sql<{ buyer: string; seller: boolean }>("SELECT buyer,seller FROM sessions WHERE token=$1 AND expires_at > now()", [digest(token)]);
  return session ?? null;
}

export async function buyer() {
  return (await currentSession())?.buyer ?? null;
}

export async function sellerSession() {
  const session = await currentSession();
  return Boolean(session?.seller && isSeller(session.buyer));
}

export function isSeller(email: string | null) {
  return Boolean(email && process.env.SELLER_EMAIL && email === process.env.SELLER_EMAIL.toLowerCase().trim());
}

export async function authenticate(email: string, password: string, register: boolean) {
  const [attempt] = await sql<{ count: number }>(
    `INSERT INTO auth_attempts VALUES ($1,1,now()+interval '15 minutes')
     ON CONFLICT(bucket) DO UPDATE SET
       count=CASE WHEN auth_attempts.until<=now() THEN 1 ELSE auth_attempts.count+1 END,
       until=CASE WHEN auth_attempts.until<=now() THEN excluded.until ELSE auth_attempts.until END
     RETURNING count`, [digest(email)]
  );
  if (attempt.count > 12) return false;
  const [existing] = await sql<{ password: string }>("SELECT password FROM buyers WHERE email=$1", [email]);
  if (register) {
    if (existing || isSeller(email)) return false;
    const salt = randomBytes(16).toString("hex");
    const hash = (await scrypt(password, salt, 64) as Buffer).toString("hex");
    const [created] = await sql("INSERT INTO buyers VALUES ($1,$2) ON CONFLICT DO NOTHING RETURNING email", [email, salt + ":" + hash]);
    if (!created) return false;
  } else {
    const expected = isSeller(email) ? process.env.SELLER_PASSWORD_HASH : existing?.password;
    const [salt, hash] = (expected ?? "0000000000000000:" + "0".repeat(128)).split(":");
    const actual = await scrypt(password, salt, 64) as Buffer;
    if (!hash || !/^[0-9a-f]{128}$/i.test(hash) || !timingSafeEqual(actual, Buffer.from(hash, "hex")) || !expected) return false;
    if (isSeller(email)) await sql("INSERT INTO buyers VALUES ($1,$2) ON CONFLICT DO NOTHING", [email, expected]);
  }
  await sql("DELETE FROM auth_attempts WHERE bucket=$1", [digest(email)]);
  const token = randomBytes(32).toString("hex");
  await sql("INSERT INTO sessions (token,buyer,expires_at,seller) VALUES ($1,$2,now()+interval '7 days',$3)", [digest(token), email, !register && isSeller(email)]);
  (await cookies()).set(cookie, token, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 604800 });
  return true;
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(cookie)?.value;
  if (token) await sql("DELETE FROM sessions WHERE token=$1", [digest(token)]);
  jar.delete(cookie);
}

export type Order = {
  id: string; buyer: string; plan: "upfront" | "installments"; checkout_url: string | null;
  paid: number; cancel_pending: boolean; payment_count: number; canceled: boolean; overdue: boolean; created_at: string;
  schedule_active: boolean; schedule_id: string | null; schedule_start_at: string | null; schedule_end_at: string | null;
};

export async function orders(email?: string) {
  return sql<Order>(`SELECT o.*, (o.schedule_end_at IS NULL OR o.schedule_end_at > now()) AS schedule_active,
    (SELECT COALESCE(sum(amount),0)::int FROM payments WHERE order_id=o.id) AS paid,
    (SELECT count(*)::int FROM payments WHERE order_id=o.id AND amount>0) AS payment_count,
    EXISTS(SELECT 1 FROM invoices WHERE order_id=o.id AND status IN ('failed','uncollectible')) AS overdue
    FROM orders o ${email ? "WHERE o.buyer=$1" : ""} ORDER BY o.created_at DESC LIMIT 100`, email ? [email] : []);
}

export async function status(email: string) {
  const ownedOrders = await orders(email);
  return ownedOrders
    .map(order => orderLicence(order))
    .find(state => state === "Owned") ??
    (ownedOrders[0] ? orderLicence(ownedOrders[0]) : "Awaiting payment");
}
