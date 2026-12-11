import Link from "next/link";
import { buyer, sellerSession, orders } from "../../lib/accounts";
import { canExport, dollars, orderLicence } from "../../lib/access";
import { sql } from "../../lib/db";
import { billingConfigured, syncCheckout } from "../../lib/billing";
import { checkoutAction, manageOrder, signInAction, signOutAction } from "./actions";

export const dynamic = "force-dynamic";

const errors: Record<string, string> = {
  credentials: "Check your email and password. New passwords must be at least 12 characters.",
  unavailable: "Accounts are unavailable on this deployment.",
  checkout: "Stripe couldn’t complete that action. Your existing payment status is below.",
  billing: "The Stripe Sandbox is waiting for configuration.",
  active: "You already have an active order. Manage it before starting another purchase.",
};

export default async function Account({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const query = await searchParams;
  const email = await buyer();
  const selected = query.plan === "installments" ? "installments" : "upfront";
  let syncFailed = false;
  if (email && query.session_id && /^cs_test_[a-zA-Z0-9]+$/.test(query.session_id)) {
    const [matches] = await sql("SELECT id FROM orders WHERE checkout_id=$1 AND buyer=$2", [query.session_id, email]);
    if (matches) {
      try { await syncCheckout(query.session_id); } catch { syncFailed = true; }
    }
  }
  const history = email ? await orders(email) : [];
  const order = history.find(row => row.paid >= 6000) ?? history[0];
  const state = order ? orderLicence(order) : null;
  const invoices = order ? await sql<{id:string;status:string;url:string|null;due_at:string|null}>(
    "SELECT * FROM invoices WHERE order_id=$1 ORDER BY due_at NULLS LAST,id", [order.id]
  ) : [];
  const nextDate = order?.schedule_start_at && !order.canceled && !order.cancel_pending && order.payment_count < 3 && order.schedule_active
    ? order.payment_count < 2 ? order.schedule_start_at : nextMonth(order.schedule_start_at)
    : null;
  const payments = order ? await sql<{id:string;amount:number;created_at:string;invoice_id:string|null}>(
    "SELECT id,amount,created_at,invoice_id FROM payments WHERE order_id=$1 ORDER BY created_at,id", [order.id]
  ) : [];
  const ready = Boolean(process.env.DATABASE_URL || process.env.POSTGRES_URL || !process.env.VERCEL);
  const billing = billingConfigured();
  const recovery = invoices.find(invoice => invoice.status === "failed" && invoice.url);

  return <main className="portal">
    <div className="portal-top"><Link href="/">Framekit</Link><Link href="/studio">Open studio</Link></div>
    <h1>{email ? "Your licence" : "Your Framekit account"}</h1>
    {email && <p className="portal-muted">{email}</p>}
    {(query.error || syncFailed) && <p role="status" className="portal-notice">{errors[query.error ?? ""] ?? "Stripe confirmation is still pending. Refresh payment status below."}</p>}
    {!email ? <section className="portal-card">
      <h2>Sign in or create an account</h2>
      <p>Use the same account to track payments and export your designs.</p>
      {ready ? <form action={signInAction} className="portal-form">
        <input type="hidden" name="plan" value={selected} />
        {query.return === "studio" && <input type="hidden" name="return" value="studio" />}
        <label>Email<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>
        <label>Password<input name="password" type="password" minLength={12} maxLength={128} autoComplete="current-password" required /></label>
        <div className="portal-buttons"><button name="intent" value="signin">Sign in</button><button name="intent" value="register">Create account</button></div>
      </form> : <p role="status">Accounts are pending database setup on this deployment. You can try the crop preview in the studio.</p>}
    </section> : <>
      <div className="portal-buttons">{await sellerSession() && <Link href="/seller">Seller dashboard</Link>}<form action={signOutAction}><button>Sign out</button></form></div>
      {order && state && <section className="portal-card">
        <p className="portal-status">{order.cancel_pending ? "Cancellation pending" : state}</p>
        <h2>{dollars(order.paid)} of $60 paid</h2>
        <progress value={Math.min(order.paid, 6000)} max={6000} aria-label="Ownership progress" />
        <p>{state === "Owned" ? "Your permanent licence is active. No further installments are scheduled." : dollars(Math.max(6000-order.paid,0)) + " remaining until ownership."}</p>
        {recovery?.url && !order.cancel_pending && !order.canceled && <a className="portal-primary" href={recovery.url}>Pay overdue installment</a>}
        {canExport(state) && <Link className="portal-primary" href="/studio">Export in the studio</Link>}
        {nextDate && !order.overdue && <p>Next scheduled installment · {shortDate(nextDate)}</p>}
        {order.plan === "installments" && !order.schedule_id && !order.canceled && order.paid > 0 && <p>Stripe is confirming the remaining payment schedule.</p>}
        {!order.paid && order.checkout_url && !order.canceled && <p><a href={order.checkout_url}>Resume Stripe Checkout</a></p>}
        {payments.length > 0 && <><h3>Confirmed payments</h3><ul className="portal-ledger">{payments.map(payment => {
          const invoice = invoices.find(item => item.id===payment.invoice_id);
          return <li key={payment.id}><span>{dollars(payment.amount)} · {shortDate(payment.created_at)}</span>
            {invoice?.url ? <a href={invoice.url}>View paid invoice</a> : <small>Payment {payment.id.slice(-12)}</small>}
          </li>;
        })}</ul></>}
        {invoices.some(invoice => invoice.status === "uncollectible") && <p>Stripe marked an installment uncollectible. Ask the seller to review the invoice before trying again.</p>}
        {invoices.length > 0 && <><h3>Stripe invoices</h3><ul className="portal-ledger">{invoices.map(invoice => <li key={invoice.id}>
          <span>{invoice.due_at ? shortDate(invoice.due_at) + " · " : ""}{invoice.status === "failed" ? "Payment failed" : invoice.status}</span>
          {invoice.url && !order.cancel_pending && !order.canceled && <a href={invoice.url}>{invoice.status === "failed" ? "Pay missed installment" : "View invoice"}</a>}
        </li>)}</ul></>}
        <form className="portal-buttons" action={manageOrder}>
          <input type="hidden" name="id" value={order.id} />
          <button name="intent" value="refresh">Refresh payment status</button>
          {!order.canceled && order.paid < 6000 && <button name="intent" value="cancel">{order.cancel_pending ? "Retry cancellation" : order.paid ? "Cancel future installments" : "Cancel checkout"}</button>}
        </form>
      </section>}
      {(!order || (order.canceled && order.paid < 6000)) && <section className="portal-card">
        <h2>Choose how to buy</h2><p>One licence. $60 total either way.</p>
        <p>The installment plan charges $20 today and two more $20 payments monthly. Access pauses if a payment is overdue. You can cancel future installments from this account. Permanent access covers this version while Framekit remains available.</p>
        <form action={checkoutAction} className="portal-buttons">
          <button disabled={!billing} name="plan" value={selected}>{selected === "upfront" ? "Pay $60 upfront" : "Start with $20"}</button>
          <button disabled={!billing} name="plan" value={selected === "upfront" ? "installments" : "upfront"}>{selected === "upfront" ? "Start with $20" : "Pay $60 upfront"}</button>
        </form>
        {!billing && <p role="status">Sandbox checkout is pending Stripe configuration.</p>}
      </section>}
    </>}
  </main>;
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {dateStyle:"medium", timeZone:"UTC"}).format(new Date(value));
}

function nextMonth(value: string) {
  const date = new Date(value);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+1);
  const last = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(last,day));
  return date.toISOString();
}
