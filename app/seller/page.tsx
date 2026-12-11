import Link from "next/link";
import { notFound } from "next/navigation";
import { sellerSession, orders } from "../../lib/accounts";
import { sql } from "../../lib/db";
import { dollars, orderLicence } from "../../lib/access";
import { signOutAction } from "../account/actions";

export const dynamic = "force-dynamic";

export default async function Seller() {
  if (!(await sellerSession())) notFound();
  const rows = await orders();
  const ids = rows.map(row => row.id);
  const [payments, missed] = ids.length ? await Promise.all([
    sql<{id:string;order_id:string;amount:number;created_at:Date;invoice_id:string|null}>(
      "SELECT id,order_id,amount,created_at,invoice_id FROM payments WHERE order_id=ANY($1::text[]) ORDER BY created_at", [ids]
    ),
    sql<{id:string;order_id:string;due_at:Date|null;status:string}>(
      "SELECT id,order_id,due_at,status FROM invoices WHERE order_id=ANY($1::text[]) AND status IN ('failed','uncollectible')", [ids]
    ),
  ]) : [[],[]];
  const date = (value: Date) => new Intl.DateTimeFormat("en-US", { dateStyle:"medium",timeZone:"UTC" }).format(new Date(value));
  return <main className="portal portal-wide">
    <div className="portal-top"><Link href="/">Framekit</Link><form action={signOutAction}><button>Sign out</button></form></div>
    <h1>Seller dashboard</h1><p className="portal-muted">Stripe Sandbox orders</p>
    <section className="portal-card">
      <h2>Orders</h2>
      {rows.length ? <div className="portal-table"><table><thead><tr><th>Buyer</th><th>Plan</th><th>Paid</th><th>Licence</th><th>Payment history</th></tr></thead><tbody>
        {rows.map(order => <tr key={order.id}><td>{order.buyer}</td><td>{order.plan === "upfront" ? "Upfront" : "Installments"}</td><td>{dollars(order.paid)}</td><td>{orderLicence(order)}</td><td>
          {payments.filter(payment => payment.order_id === order.id).map(payment =>
            <div key={payment.id}>{date(payment.created_at)} · {dollars(payment.amount)} net · {payment.invoice_id ? "Invoice" : "Payment"} {(payment.invoice_id ?? payment.id).slice(-12)}</div>)}
          {missed.filter(invoice => invoice.order_id === order.id).map(invoice =>
            <div key={invoice.id}>{invoice.due_at && date(invoice.due_at) + " · "}{invoice.status === "failed" ? "Failed installment" : "Uncollectible invoice"}</div>)}
          {payments.every(payment => payment.order_id !== order.id) && missed.every(invoice => invoice.order_id !== order.id) && "No confirmed payments"}
        </td></tr>)}
      </tbody></table></div> : <p>Orders appear here when a buyer starts a sandbox checkout.</p>}
    </section>
  </main>;
}
