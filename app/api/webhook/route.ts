import { stripe, syncStripeEvent } from "../../../lib/billing";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!secret) return Response.json({ error: "Webhook is unavailable." }, { status: 503 });
  if (!signature) return Response.json({ error: "Missing signature." }, { status: 400 });

  let event;
  try {
    event = stripe().webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return Response.json({ error: "Invalid webhook signature." }, { status: 400 });
  }

  try {
    await syncStripeEvent(event);
    return Response.json({ received: true });
  } catch {
    console.error("Stripe reconciliation failed.", event.id, event.type);
    return Response.json({ error: "Reconciliation pending." }, { status: 500 });
  }
}
