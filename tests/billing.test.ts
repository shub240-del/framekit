import assert from "node:assert/strict";
import { test } from "node:test";
import { POST } from "../app/api/webhook/route";
import { stripe } from "../lib/billing";
import { orders } from "../lib/accounts";
import { orderLicence } from "../lib/access";
import { sql } from "../lib/db";

test("signed webhook replay, missed invoice, recovery and late events reconcile one payment per installment", async ({mock}) => {
  process.env.FRAMEKIT_LOCAL_DB = "memory://";
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL;
  delete process.env.STRIPE_ACCOUNT_ID;
  process.env.STRIPE_SECRET_KEY = "sk_test_mock_only";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_mock_only";
  process.env.STRIPE_MONTHLY_PRICE_ID = "price_mock";
  const email = "billing-fixture@example.com";
  const now = Math.floor(Date.now()/1000);
  await sql("INSERT INTO buyers VALUES ($1,$2)",[email,"fixture"]);
  await sql("INSERT INTO orders (id,buyer,plan,customer_id,checkout_id) VALUES ('order_mock',$1,'installments','cus_mock','cs_test_mock')",[email]);
  const api = stripe();
  const metadata = {framekit_order_id:"order_mock"};
  const charge = {paid:true,captured:true,currency:"usd",amount_refunded:0,created:now};
  const intent = (id:string) => ({
    id,status:"succeeded",livemode:false,currency:"usd",customer:"cus_mock",amount_received:2000,
    payment_method:"pm_mock",latest_charge:{...charge,id:"ch_"+id},metadata,
  });
  mock.method(api.checkout.sessions,"retrieve",async () => ({
    id:"cs_test_mock",status:"complete",mode:"payment",payment_status:"paid",currency:"usd",
    amount_total:2000,customer:"cus_mock",client_reference_id:"order_mock",metadata,payment_intent:intent("pi_initial"),
  }));
  const schedule = {id:"sub_sched_mock",subscription:"sub_mock",status:"active",customer:"cus_mock",metadata,
    phases:[{start_date:now+86400,end_date:now+86400*62}]};
  mock.method(api.subscriptionSchedules,"list",async function* () {});
  mock.method(api.subscriptionSchedules,"retrieve",async () => schedule);
  const create = mock.method(api.subscriptionSchedules,"create",async (params: {
    end_behavior:string; phases:Array<{duration:{interval_count:number}}>;
  }) => {
    assert.equal(params.end_behavior,"cancel");
    assert.equal(params.phases[0].duration.interval_count,2);
    return schedule;
  });
  mock.method(api.prices,"retrieve",async () => ({
    id:"price_mock",active:true,livemode:false,currency:"usd",unit_amount:2000,
    recurring:{interval:"month",interval_count:1,usage_type:"licensed"},
  }));
  const paid = new Set<string>();
  mock.method(api.invoices,"retrieve",async (id:string) => ({
    id,status:paid.has(id)?"paid":"open",attempted:true,livemode:false,currency:"usd",customer:"cus_mock",
    parent:{subscription_details:{subscription:"sub_mock",metadata}},total:2000,
    hosted_invoice_url:"https://invoice.stripe.com/mock",
    lines:{data:[{pricing:{price_details:{price:"price_mock"}},quantity:1,period:{start:now}}]},
  }));
  mock.method(api.invoicePayments,"list",async function* ({invoice}:{invoice:string}) {
    yield {payment:{payment_intent:"pi_"+invoice},amount_paid:2000,currency:"usd",livemode:false};
  });
  mock.method(api.paymentIntents,"retrieve",async (id:string) => intent(id));

  async function event(type:string,id:string,valid=true) {
    const payload = JSON.stringify({id:"evt_mock",type,livemode:false,data:{object:{id}}});
    const signature = api.webhooks.generateTestHeaderString({payload,secret:valid?"whsec_mock_only":"wrong"});
    const response = await POST(new Request("https://framekit.example/api/webhook",{
      method:"POST",body:payload,headers:{"stripe-signature":signature},
    }));
    assert.equal(response.status,valid?200:400);
  }
  const current = async () => (await orders(email))[0];
  await event("checkout.session.completed","cs_test_mock",false);
  assert.equal((await current()).paid,0);
  await event("checkout.session.completed","cs_test_mock");
  await event("checkout.session.completed","cs_test_mock");
  assert.equal(create.mock.callCount(),1);
  assert.equal((await current()).paid,2000);
  await event("invoice.payment_failed","in_second");
  assert.equal((await current()).paid,2000);
  assert.equal(orderLicence(await current()),"Payment overdue");

  paid.add("in_second");
  await event("invoice.paid","in_second");
  await event("invoice.payment_failed","in_second");
  assert.equal((await current()).paid,4000);
  assert.equal(orderLicence(await current()),"Installment access");
  paid.add("in_third");
  await event("invoice.paid","in_third");
  await event("invoice.paid","in_third");
  assert.equal((await current()).paid,6000);
  assert.equal((await current()).payment_count,3);
  assert.equal(orderLicence(await current()),"Owned");
});
