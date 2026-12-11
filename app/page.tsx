import Link from "next/link";
import { FormatShowcase, OwnershipPreview } from "./showcase";

export default function Home() {
  return (
    <main className="storefront">
      <section className="cinema" aria-labelledby="headline">
        <div className="cinema-glow" aria-hidden="true" />
        <div className="section-shell cinema-inner">
          <div className="cinema-copy">
            <p className="store-kicker">Crop and export studio</p>
            <h1 id="headline">One image.<br /><em>Every format.</em></h1>
            <p className="cinema-lede">Turn a campaign image into feed, portrait, and story assets. Save each client’s sizes and naming rules, then send the complete pack in one ZIP.</p>
            <div className="hero-actions">
              <Link href="/studio" className="button store-primary">Try the studio</Link>
              <Link href="#pricing" className="button store-secondary">See pricing</Link>
            </div>
            <p className="cinema-note">Free crop preview · $60 to own</p>
          </div>
          <FormatShowcase />
        </div>
      </section>
      <section className="section-shell store-workflow" aria-labelledby="workflow-title">
        <h2 id="workflow-title">From campaign image<br />to client handoff.</h2>
        <ol>
          <li><h3>Upload</h3><p>Start with a JPEG, PNG, or WebP.</p></li>
          <li><h3>Frame</h3><p>Apply your client’s saved sizes and set the focal point.</p></li>
          <li><h3>Export</h3><p>Download correctly named JPEGs together in one ZIP.</p></li>
        </ol>
      </section>
      <section className="store-ownership" aria-labelledby="ownership-title">
        <div className="section-shell ownership-inner">
          <div>
            <p className="store-kicker">Interactive payment example</p>
            <h2 id="ownership-title">See each payment<br />count toward ownership.</h2>
            <p>Choose an event to see how a confirmed payment, missed installment, or retry affects the balance and export access.</p>
          </div>
          <OwnershipPreview />
        </div>
      </section>
      <section id="pricing" className="pricing section-shell" aria-labelledby="pricing-title">
        <div className="section-label"><span /> PERMANENT LICENCE</div>
        <h2 id="pricing-title">Own your tools.</h2>
        <p>Both plans give you access after your first confirmed payment. Your licence becomes permanent when all $60 is paid.</p>
        <div className="price-grid">
          <article className="price-card">
            <h3>Pay upfront</h3>
            <div className="price">$60 <span>USD, once</span></div>
            <p>Get your permanent licence as soon as your payment is confirmed.</p>
            <Link className="button button-outline" href="/account?plan=upfront">Buy outright</Link>
          </article>
          <article className="price-card featured-price">
            <h3>Pay in installments</h3>
            <div className="price">$20 <span>USD per month × 3</span></div>
            <p>Pay $20 today, then two monthly payments of $20. Export access pauses if a payment is overdue and resumes when it’s paid.</p>
            <Link className="button button-primary" href="/account?plan=installments">Choose installments</Link>
          </article>
        </div>
        <details className="pricing-terms" open>
          <summary>Licence and installment terms</summary>
          <p>Cancel unpaid installments from your account to stop future billing. Cancellation ends temporary export access immediately. You keep any files you already exported.</p>
          <p>Refunds reduce your paid balance and may revoke ownership. A permanent licence gives you access to this version of Framekit for as long as the service is available.</p>
        </details>
        <p className="checkout-note">Independent software from India · Stripe Sandbox checkout</p>
      </section>
    </main>
  );
}
