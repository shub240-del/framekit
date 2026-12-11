import Stripe from "stripe";
import { sql } from "./db";

type Plan = "upfront" | "installments";

type CheckoutOrder = { id: string; buyer: string; plan: Plan };

type Order = CheckoutOrder & {
  created_at: Date | string;
  checkout_id: string | null;
  checkout_url: string | null;
  customer_id: string | null;
  schedule_id: string | null;
  subscription_id: string | null;
  canceled: boolean;
  cancel_pending: boolean;
};

const licensePrice = 6000;
const installmentPrice = 2000;
const orderMetadata = "framekit_order_id";
const exportDescription = "Framekit browser software licence — digital design tools";
const hour = 60 * 60;

let client: Stripe | undefined;
let accountCheck: Promise<void> | undefined;

function config(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

export function billingConfigured() {
  return Boolean(/^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY?.trim() ?? "") &&
    /^whsec_/.test(process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? "") &&
    /^price_/.test(process.env.STRIPE_MONTHLY_PRICE_ID?.trim() ?? "") &&
    (!process.env.VERCEL || process.env.STRIPE_ACCOUNT_ID?.trim()));
}

export function stripe() {
  const key = config("STRIPE_SECRET_KEY");
  if (!/^(sk|rk)_test_/.test(key)) {
    throw new Error("Framekit requires a Stripe sandbox key.");
  }

  return (client ??= new Stripe(key, { maxNetworkRetries: 2, timeout: 10000 }));
}

async function verifiedStripe() {
  const api = stripe();
  const expectedId = process.env.STRIPE_ACCOUNT_ID?.trim();
  if (!expectedId && process.env.VERCEL) throw new Error("Configure the organizer’s Stripe account ID.");
  if (!expectedId) return api;

  accountCheck ??= api.accounts.retrieve(null).then(({ id }) => {
    if (id !== expectedId) throw new Error("Stripe sandbox account mismatch.");
  }).catch((error: unknown) => {
    accountCheck = undefined;
    throw error;
  });
  await accountCheck;
  return api;
}

function resourceId(resource: string | { id: string } | null | undefined) {
  return typeof resource === "string" ? resource : resource?.id;
}

async function findOrder(id: string) {
  const [order] = await sql<Order>("SELECT * FROM orders WHERE id = $1", [id]);
  return order;
}

function amountFor(plan: Plan) {
  return plan === "upfront" ? licensePrice : installmentPrice;
}

function oneMonthAfter(seconds: number) {
  const date = new Date(seconds * 1000);
  const requestedDay = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + 1);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(requestedDay, lastDay));
  return Math.floor(date.getTime() / 1000);
}

async function expireCheckout(api: Stripe, session: Stripe.Checkout.Session) {
  if (session.status !== "open") return;
  try {
    await api.checkout.sessions.expire(session.id);
  } catch (error) {
    const current = await api.checkout.sessions.retrieve(session.id);
    if (current.status === "open") throw error;
  }
}

export async function beginCheckout(input: CheckoutOrder, origin: string) {
  const order = await findOrder(input.id);
  if (!order || order.buyer !== input.buyer || order.plan !== input.plan || order.canceled || order.cancel_pending) {
    throw new Error("This order is unavailable.");
  }

  const api = await verifiedStripe();
  const account = new URL("/account", origin);
  if (order.checkout_id) {
    const session = await api.checkout.sessions.retrieve(order.checkout_id);
    if (session.status === "open" && session.url) return session.url;
    if (session.status === "complete") {
      await syncCheckout(session.id, order.buyer);
      return account.href;
    }

    await sql("UPDATE orders SET canceled = true WHERE id = $1", [order.id]);
    return account.href;
  }

  if (Date.now() - new Date(order.created_at).getTime() > 20 * hour * 1000) {
    throw new Error("This checkout attempt expired. Start a new order.");
  }

  const metadata = { [orderMetadata]: order.id };
  const customerId = order.customer_id ?? (
    await api.customers.create({ email: order.buyer, metadata }, { idempotencyKey: `framekit-customer-${order.id}` })
  ).id;
  await sql("UPDATE orders SET customer_id = $2 WHERE id = $1", [order.id, customerId]);

  const monthly = order.plan === "installments";
  const upfrontPriceId = process.env.STRIPE_UPFRONT_PRICE_ID?.trim();
  const upfrontPrice = upfrontPriceId ? await api.prices.retrieve(upfrontPriceId) : null;
  if (upfrontPrice && (!upfrontPrice.active || upfrontPrice.currency !== "usd" ||
      upfrontPrice.unit_amount !== licensePrice || upfrontPrice.recurring)) {
    throw new Error("Stripe upfront price must be a one-time USD 60 price.");
  }
  if (monthly) await validatedMonthlyPrice(api);

  const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = {
    quantity: 1,
    ...(monthly || !upfrontPrice
      ? { price_data: {
          currency: "usd",
          unit_amount: amountFor(order.plan),
          product_data: {
            name: monthly ? "Framekit licence — first installment" : "Framekit permanent licence",
            description: monthly ? "First of three $20 payments. $60 total." : "One payment. Permanent access to this version.",
          },
        } }
      : { price: upfrontPrice.id }),
  };

  const session = await api.checkout.sessions.create({
    mode: "payment",
    allowed_payment_method_types: ["card"],
    customer: customerId,
    customer_update: { address: "auto", name: "auto" },
    name_collection: { individual: { enabled: true } },
    billing_address_collection: "required",
    adaptive_pricing: { enabled: false },
    client_reference_id: order.id,
    metadata,
    payment_intent_data: {
      description: exportDescription,
      metadata,
      ...(monthly ? { setup_future_usage: "off_session" } : {}),
    },
    ...(monthly ? {
      custom_text: {
        submit: {
          message: "Pay $20 now and authorize two more monthly $20 payments. Total $60. Cancel future payments from your Framekit account. Paid installments are retained unless refunded.",
        },
      },
    } : {}),
    line_items: [lineItem],
    success_url: `${account.href}?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: account.href,
  }, { idempotencyKey: `framekit-checkout-${order.id}` });

  if (session.livemode) throw new Error("Sandbox Checkout is unavailable.");
  const current = await api.checkout.sessions.retrieve(session.id);
  if (current.status === "complete") {
    await syncCheckout(current.id, order.buyer);
    return account.href;
  }
  if (!current.url || current.status !== "open") {
    await sql("UPDATE orders SET canceled = true WHERE id = $1", [order.id]);
    return account.href;
  }
  await sql("UPDATE orders SET checkout_id = $2, checkout_url = $3 WHERE id = $1", [
    order.id, current.id, current.url,
  ]);
  const updated = await findOrder(order.id);
  if (updated?.canceled || updated?.cancel_pending) {
    await expireCheckout(api, current);
    return account.href;
  }
  return current.url;
}

async function validatedMonthlyPrice(api: Stripe) {
  const monthlyPrice = await api.prices.retrieve(config("STRIPE_MONTHLY_PRICE_ID"));
  if (
    monthlyPrice.livemode || !monthlyPrice.active || monthlyPrice.currency !== "usd" ||
    monthlyPrice.unit_amount !== installmentPrice || monthlyPrice.recurring?.interval !== "month" ||
    monthlyPrice.recurring.interval_count !== 1 || monthlyPrice.recurring.usage_type !== "licensed"
  ) {
    throw new Error("Stripe monthly price must be USD 20 per month.");
  }
  return monthlyPrice.id;
}

async function savePayment(order: Order, intent: Stripe.PaymentIntent, gross: number, invoiceId?: string) {
  if (intent.status !== "succeeded" || intent.livemode || intent.currency !== "usd" ||
      resourceId(intent.customer) !== order.customer_id || intent.amount_received !== gross) {
    return null;
  }
  const chargeId = resourceId(intent.latest_charge);
  if (!chargeId) return null;
  const api = stripe();
  const charge = typeof intent.latest_charge === "object" && intent.latest_charge
    ? intent.latest_charge
    : await api.charges.retrieve(chargeId);
  if (!charge.paid || !charge.captured || charge.currency !== "usd") return null;

  let refunded = 0;
  if (charge.amount_refunded > 0) {
    for await (const refund of api.refunds.list({ charge: chargeId, limit: 100 })) {
      if (refund.status === "succeeded") refunded += refund.amount;
    }
  }
  const net = Math.max(0, gross - refunded);
  await sql(
    `INSERT INTO payments (id, order_id, amount, created_at, invoice_id) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET amount = LEAST(payments.amount, excluded.amount),
       invoice_id = COALESCE(payments.invoice_id, excluded.invoice_id)
     WHERE payments.order_id = excluded.order_id`,
    [intent.id, order.id, net, new Date(charge.created * 1000), invoiceId ?? null],
  );
  return { net, charge };
}

async function findSchedule(api: Stripe, order: Order) {
  if (order.schedule_id) return api.subscriptionSchedules.retrieve(order.schedule_id);
  if (!order.customer_id) return null;
  for await (const schedule of api.subscriptionSchedules.list({ customer: order.customer_id, limit: 100 })) {
    if (schedule.metadata?.[orderMetadata] === order.id) return schedule;
  }
  return null;
}

async function rememberSchedule(order: Order, schedule: Stripe.SubscriptionSchedule) {
  const subscription = resourceId(schedule.subscription) ?? resourceId(schedule.released_subscription);
  const firstPhase = schedule.phases[0];
  const finalPhase = schedule.phases.at(-1);
  await sql(
    `UPDATE orders SET schedule_id = COALESCE(schedule_id, $2), subscription_id = COALESCE($3, subscription_id),
       schedule_start_at = COALESCE($4, schedule_start_at), schedule_end_at = COALESCE($5, schedule_end_at)
     WHERE id = $1`,
    [
      order.id, schedule.id, subscription ?? null,
      firstPhase ? new Date(firstPhase.start_date * 1000) : null,
      finalPhase ? new Date(finalPhase.end_date * 1000) : null,
    ],
  );
}

async function stopRenewals(api: Stripe, order: Order, schedule: Stripe.SubscriptionSchedule) {
  if (schedule.status === "active" || schedule.status === "not_started") {
    try {
      await api.subscriptionSchedules.cancel(schedule.id, { invoice_now: false, prorate: false }, {
        idempotencyKey: `framekit-cancel-${schedule.id}`,
      });
    } catch (error) {
      const current = await api.subscriptionSchedules.retrieve(schedule.id);
      if (current.status === "active" || current.status === "not_started") throw error;
    }
  }

  const subscriptionId = resourceId(schedule.released_subscription);
  if (schedule.status === "released" && subscriptionId) {
    const subscription = await api.subscriptions.retrieve(subscriptionId);
    if (subscription.status !== "canceled") {
      await api.subscriptions.cancel(subscriptionId, { invoice_now: false, prorate: false });
    }
  }
  if (order.subscription_id) {
    for await (const invoice of api.invoices.list({ subscription: order.subscription_id, status: "open" })) {
      try {
        await api.invoices.voidInvoice(invoice.id);
      } catch (error) {
        const current = await api.invoices.retrieve(invoice.id);
        if (current.status === "open") throw error;
      }
      await reconcileInvoice(invoice.id);
    }
  }
}

async function ensureSchedule(api: Stripe, order: Order, paymentMethod: string, chargedAt: number) {
  const existing = await findSchedule(api, order);
  if (existing) {
    await rememberSchedule(order, existing);
    if (order.canceled || order.cancel_pending) await stopRenewals(api, order, existing);
    return;
  }
  if (order.canceled || order.cancel_pending || !order.customer_id) return;

  const startDate = oneMonthAfter(chargedAt);
  if (startDate <= Math.floor(Date.now() / 1000)) {
    throw new Error("The original installment schedule requires seller review.");
  }
  const metadata = { [orderMetadata]: order.id };
  const schedule = await api.subscriptionSchedules.create({
    customer: order.customer_id,
    start_date: startDate,
    end_behavior: "cancel",
    metadata,
    default_settings: { collection_method: "charge_automatically", default_payment_method: paymentMethod },
    phases: [{
      items: [{ price: await validatedMonthlyPrice(api), quantity: 1 }],
      duration: { interval: "month", interval_count: 2 },
      proration_behavior: "none",
      description: exportDescription,
      metadata,
    }],
  }, { idempotencyKey: `framekit-fixed-term-${order.id}` });
  await rememberSchedule(order, schedule);

  // Cancellation can race the initial Checkout webhook.
  const current = await findOrder(order.id);
  if (current && (current.canceled || current.cancel_pending)) await stopRenewals(api, current, schedule);
}

export async function syncCheckout(id: string, buyer?: string) {
  const api = await verifiedStripe();
  const session = await api.checkout.sessions.retrieve(id, {
    expand: ["payment_intent.latest_charge"],
  });
  const orderId = session.metadata?.[orderMetadata];
  if (!orderId || session.client_reference_id !== orderId || session.livemode) return null;
  const order = await findOrder(orderId);
  if (!order || (buyer && buyer !== order.buyer) || (order.checkout_id && order.checkout_id !== id) ||
      resourceId(session.customer) !== order.customer_id) return null;

  const result = { orderId, buyer: order.buyer };
  if (session.status === "expired") {
    await sql("UPDATE orders SET canceled = true, cancel_pending = false WHERE id = $1", [orderId]);
    return result;
  }
  if (session.status !== "complete" || session.mode !== "payment" || session.payment_status !== "paid" ||
      session.currency !== "usd" || session.amount_total !== amountFor(order.plan)) return result;
  const intent = session.payment_intent;
  if (!intent || typeof intent === "string" || intent.metadata[orderMetadata] !== orderId) return result;

  if (!order.checkout_id) {
    await sql("UPDATE orders SET checkout_id = $2 WHERE id = $1 AND checkout_id IS NULL", [orderId, id]);
  }
  const payment = await savePayment(order, intent, amountFor(order.plan));
  if (!payment || order.plan !== "installments") return result;

  if (payment.net < installmentPrice) {
    await cancelOrder(orderId);
    return result;
  }

  const paymentMethod = resourceId(intent.payment_method);
  if (!paymentMethod) throw new Error("The paid installment is missing a reusable card.");
  await ensureSchedule(api, order, paymentMethod, payment.charge.created);
  return result;
}

async function reconcileInvoice(id: string) {
  const api = await verifiedStripe();
  const invoice = await api.invoices.retrieve(id);
  const details = invoice.parent?.subscription_details;
  const subscriptionId = resourceId(details?.subscription);
  if (!subscriptionId || invoice.livemode || invoice.currency !== "usd") return;

  const [bySubscription] = await sql<Order>("SELECT * FROM orders WHERE subscription_id = $1", [subscriptionId]);
  const identified = details?.metadata?.[orderMetadata];
  const order = bySubscription ?? (identified ? await findOrder(identified) : undefined);
  if (!order || !order.schedule_id || order.plan !== "installments" ||
      resourceId(invoice.customer) !== order.customer_id) return;

  if (!bySubscription) {
    const subscription = await api.subscriptions.retrieve(subscriptionId);
    if (resourceId(subscription.schedule) !== order.schedule_id) return;
    await sql("UPDATE orders SET subscription_id = $2 WHERE id = $1", [order.id, subscriptionId]);
  }

  const priceId = config("STRIPE_MONTHLY_PRICE_ID");
  if (invoice.total !== installmentPrice || invoice.lines.data.length !== 1 || invoice.lines.has_more ||
      resourceId(invoice.lines.data[0]?.pricing?.price_details?.price) !== priceId ||
      invoice.lines.data[0]?.quantity !== 1) return;

  const exportedStatus = invoice.status === "open" && invoice.attempted ? "failed" : invoice.status;
  const status = exportedStatus ?? "draft";
  const dueAt = invoice.due_date ?? invoice.lines.data[0].period.start;
  const url = status === "open" || status === "failed" || status === "paid" ? invoice.hosted_invoice_url ?? null : null;

  if (invoice.status === "paid") {
    for await (const payment of api.invoicePayments.list({ invoice: id, status: "paid" })) {
      const intentId = resourceId(payment.payment.payment_intent);
      if (!intentId || payment.livemode || payment.currency !== "usd" || payment.amount_paid !== installmentPrice) continue;
      const intent = await api.paymentIntents.retrieve(intentId, { expand: ["latest_charge"] });
      await savePayment(order, intent, installmentPrice, invoice.id);
    }
  }

  await sql(
    `INSERT INTO invoices (id, order_id, status, due_at, url)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO UPDATE SET status = excluded.status, due_at = excluded.due_at, url = excluded.url
     WHERE invoices.order_id = excluded.order_id
       AND NOT (invoices.status IN ('paid','void','uncollectible') AND excluded.status IN ('draft','open','failed'))
       AND NOT (invoices.status = 'failed' AND excluded.status IN ('draft','open'))
       AND NOT (invoices.status = 'open' AND excluded.status = 'draft')`,
    [id, order.id, status, new Date(dueAt * 1000), url],
  );
}

export async function reconcileOrder(id: string) {
  let order = await findOrder(id);
  if (!order?.checkout_id) return;

  const api = await verifiedStripe();
  await syncCheckout(order.checkout_id);
  order = await findOrder(id);
  if (!order?.schedule_id) return;

  const schedule = await findSchedule(api, order);
  if (schedule) {
    await rememberSchedule(order, schedule);
    if (order.canceled || order.cancel_pending) await stopRenewals(api, order, schedule);
  }

  const subscriptionId = resourceId(schedule?.subscription) ??
    resourceId(schedule?.released_subscription) ?? order.subscription_id;
  if (!subscriptionId) return;
  for await (const invoice of api.invoices.list({ subscription: subscriptionId, limit: 10 })) {
    await reconcileInvoice(invoice.id);
  }
}

export async function cancelOrder(id: string) {
  const order = await findOrder(id);
  if (!order) return;

  const api = await verifiedStripe();
  await sql("UPDATE orders SET cancel_pending = true WHERE id = $1 AND NOT canceled", [id]);
  const current = await findOrder(id);
  if (!current) return;
  if (current.checkout_id) await expireCheckout(api, await api.checkout.sessions.retrieve(current.checkout_id));
  const schedule = await findSchedule(api, current);
  if (schedule) await stopRenewals(api, current, schedule);
  await sql("UPDATE orders SET canceled=true, cancel_pending=false WHERE id=$1", [id]);
}

async function reconcileRefund(chargeId: string) {
  const api = await verifiedStripe();
  const charge = await api.charges.retrieve(chargeId);
  const intentId = resourceId(charge.payment_intent);
  if (!intentId) return;

  const intent = await api.paymentIntents.retrieve(intentId);
  const [payment] = await sql<{ order_id: string }>("SELECT order_id FROM payments WHERE id = $1", [intentId]);
  const initialOrderId = intent.metadata[orderMetadata];
  if (initialOrderId) {
    const order = await findOrder(initialOrderId);
    if (order?.checkout_id) await syncCheckout(order.checkout_id);
  } else if (payment) {
    await reconcileOrder(payment.order_id);
  }
}

export async function syncStripeEvent(event: Stripe.Event) {
  if (event.livemode || event.account) return;

  if (event.type === "checkout.session.completed" || event.type === "checkout.session.expired") {
    await syncCheckout(event.data.object.id);
  } else if (
    event.type === "invoice.finalized" || event.type === "invoice.payment_failed" ||
    event.type === "invoice.payment_action_required" || event.type === "invoice.paid" ||
    event.type === "invoice.voided" || event.type === "invoice.marked_uncollectible"
  ) {
    await reconcileInvoice(event.data.object.id);
  } else if (event.type === "charge.refunded") {
    await reconcileRefund(event.data.object.id);
  } else if (event.type === "refund.updated" || event.type === "refund.created") {
    const chargeId = resourceId(event.data.object.charge);
    if (chargeId) await reconcileRefund(chargeId);
  } else if (
    event.type === "subscription_schedule.updated" || event.type === "subscription_schedule.completed" ||
    event.type === "subscription_schedule.canceled" || event.type === "subscription_schedule.released"
  ) {
    const orderId = event.data.object.metadata?.[orderMetadata];
    if (orderId) {
      const order = await findOrder(orderId);
      if (order?.customer_id === resourceId(event.data.object.customer)) {
        await rememberSchedule(order, event.data.object);
        if (event.type === "subscription_schedule.released") {
          // A released schedule falls back to an uncapped recurring subscription.
          await cancelOrder(order.id);
        }
      }
    }
  }
}
