import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Framekit — One image. Every format.",
  description: "A crop and export studio for independent designers. Pay once or own it in three payments.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="header-inner">
            <Link className="wordmark" href="/"><span className="brand-mark" aria-hidden="true">▧</span>framekit<span className="brand-period">.</span></Link>
            <nav aria-label="Main navigation">
              <Link href="/studio">Studio</Link>
              <Link href="/#pricing">Pricing</Link>
            </nav>
            <Link className="header-account" href="/account">My account</Link>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div className="footer-inner"><Link className="wordmark" href="/"><span className="brand-mark" aria-hidden="true">▧</span>framekit<span className="brand-period">.</span></Link><Link href="/seller">Seller dashboard</Link></div>
        </footer>
      </body>
    </html>
  );
}
