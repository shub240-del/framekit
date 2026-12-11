"use server";

import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { authenticate, buyer, isSeller, signOut } from "../../lib/accounts";
import { sql } from "../../lib/db";
import { beginCheckout, billingConfigured, cancelOrder, reconcileOrder } from "../../lib/billing";

function planOf(value: unknown) {
  return value === "upfront" || value === "installments" ? value : null;
}

export async function signInAction(form: FormData) {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const plan = planOf(form.get("plan"));
  const returnToStudio = form.get("return") === "studio";
  const context = returnToStudio ? "&return=studio" : plan ? "&plan="+plan : "";
  const register = form.get("intent") === "register";
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) {
    redirect("/account?error=credentials" + context);
  }
  let accepted = false;
  try {
    accepted = await authenticate(email, password, register);
  } catch {
    redirect("/account?error=unavailable" + context);
  }
  if (!accepted) redirect("/account?error=credentials" + context);
  redirect(isSeller(email) ? "/seller" : returnToStudio ? "/studio" : "/account" + (plan ? "?plan=" + plan : ""));
}

export async function signOutAction() {
  await signOut();
  redirect("/");
}

export async function checkoutAction(form: FormData) {
  const email = await buyer();
  const plan = planOf(form.get("plan"));
  if (!email || !plan) redirect("/account?error=credentials");
  if (!billingConfigured()) redirect("/account?error=billing");
  const origin = process.env.APP_URL ?? (process.env.VERCEL_URL ? "https://" + process.env.VERCEL_URL : "http://localhost:3000");
  let url: string;
  try {
    const [inserted] = await sql<{ id: string }>(
      "INSERT INTO orders (id,buyer,plan) SELECT $1,$2,$3 WHERE NOT EXISTS (SELECT 1 FROM orders o JOIN payments p ON p.order_id=o.id WHERE o.buyer=$2 GROUP BY o.id HAVING sum(p.amount)>=6000) ON CONFLICT DO NOTHING RETURNING id",
      [randomUUID(), email, plan]
    );
    const [active] = inserted ? [] : await sql<{id: string; plan: string; paid: number}>(
      "SELECT o.id,o.plan,(SELECT COALESCE(sum(amount),0)::int FROM payments WHERE order_id=o.id) AS paid FROM orders o WHERE buyer=$1 AND NOT canceled AND NOT cancel_pending", [email]
    );
    const id = inserted?.id ?? (active?.plan === plan && active.paid === 0 ? active.id : undefined);
    url = id ? await beginCheckout({ id, buyer: email, plan }, origin) : "/account?error=active";
  } catch {
    url = "/account?error=checkout";
  }
  redirect(url);
}

export async function manageOrder(form: FormData) {
  const email = await buyer();
  if (!email) redirect("/account");
  const id = String(form.get("id") ?? "");
  const [order] = await sql<{ id: string; paid: number }>(
    "SELECT o.id,(SELECT COALESCE(sum(amount),0)::int FROM payments WHERE order_id=o.id) AS paid FROM orders o WHERE o.id=$1 AND buyer=$2", [id, email]
  );
  if (!order) redirect("/account");
  try {
    if (form.get("intent") === "cancel" && order.paid < 6000) await cancelOrder(order.id);
    else await reconcileOrder(order.id);
  } catch {
    redirect("/account?error=checkout");
  }
  redirect("/account");
}
