import Image from "next/image"
import Link from "next/link"

const linkClass =
  "inline-flex min-h-8 items-center text-[13px] text-muted-foreground transition-colors hover:text-foreground"

/** Site footer: plain text on the page, one left edge, no boxes. */
export function Footer() {
  return (
    <footer className="bg-background">
      <div className="wrap pb-10 pt-11 text-[13px] leading-[1.7] text-muted-foreground">
        <div className="flex flex-col gap-8 sm:flex-row sm:gap-16">
          <div className="max-w-[300px]">
            <div className="flex items-center gap-2.5">
              <Image src="/logo-mark-navy.png" alt="" width={24} height={24} className="size-6 object-contain dark:hidden" />
              <Image src="/logo.png" alt="" width={24} height={24} className="hidden size-6 object-contain dark:block" />
              <span className="font-heading text-[15px] font-extrabold tracking-[-0.03em] text-foreground">Metalyzi</span>
            </div>
            <p className="mt-3">
              AI-Powered Property Investment Analysis.
              <br />
              Know Your Numbers Before You Invest.
            </p>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-8 sm:grid-cols-3">
            <div>
              <h4 className="eyebrow mb-2 text-[11.5px]">Platform</h4>
              <ul>
                <li><a href="/#features" className={linkClass}>Features</a></li>
                <li><a href="/#how-it-works" className={linkClass}>How it works</a></li>
                <li><a href="/#pricing" className={linkClass}>Pricing</a></li>
                <li><Link href="/analyse" className={linkClass}>Analyse a deal</Link></li>
                <li><Link href="/tools/compliance" className={linkClass}>Compliance Cockpit</Link></li>
                <li><Link href="/tools/personal-vs-ltd" className={linkClass}>Personal vs Ltd Co</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="eyebrow mb-2 text-[11.5px]">Legal</h4>
              <ul>
                <li><Link href="/privacy-policy" className={linkClass}>Privacy Policy</Link></li>
                <li><Link href="/cookie-policy" className={linkClass}>Cookie Policy</Link></li>
                <li><Link href="/terms-of-service" className={linkClass}>Terms of Service</Link></li>
              </ul>
            </div>
            <div>
              <h4 className="eyebrow mb-2 text-[11.5px] max-sm:hidden" aria-hidden>
                &nbsp;
              </h4>
              <ul>
                <li><Link href="/disclaimer" className={linkClass}>Disclaimer</Link></li>
                <li><Link href="/refund-policy" className={linkClass}>Refund Policy</Link></li>
                <li><Link href="/legal" className={linkClass}>Legal &amp; Company Info</Link></li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-1 border-t border-border pt-5 sm:flex-row sm:justify-between">
          <p>
            &copy; {new Date().getFullYear()} Metusa Property Ltd, trading as Metalyzi. Analysis, not financial advice.
          </p>
          <p>
            <a href="mailto:contact@metalyzi.co.uk" className="hover:text-foreground">contact@metalyzi.co.uk</a>
            <span aria-hidden>{"  |  "}</span>
            <a href="tel:+447949588127" className="hover:text-foreground">+44 7949 588127</a>
          </p>
        </div>
      </div>
    </footer>
  )
}
