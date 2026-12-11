import Link from "next/link"
import { Reveal } from "@/components/mz/reveal"
import { TIERS_BY_ID } from "@/lib/tiers"
import { TRIAL_DAYS } from "@/lib/trial"
import type { Viewer } from "@/lib/viewer"

const pro = TIERS_BY_ID.pro
const ppa = TIERS_BY_ID.pay_per_analysis

/** Closing call to action: a full-width dark band. */
export function CTA({ viewer = "guest" }: { viewer?: Viewer }) {
  const copy =
    viewer === "pro"
      ? {
          title: "Ready for your next deal?",
          body: "Your Pro plan covers unlimited analyses, PDF reports and saved deals.",
          href: "/analyse",
          button: "Analyse a deal",
        }
      : viewer === "member"
      ? {
          title: "Start Analysing Deals Today",
          body: `Pro gives you unlimited analyses, PDF reports and saved deals for £${pro.price} a month, cancel anytime. Or pay £${ppa.price} for a single analysis.`,
          href: "#pricing",
          button: "See plans",
        }
      : {
          title: "Start Analysing Deals Today",
          body: `Try Pro free for ${TRIAL_DAYS} days: unlimited analyses, PDF reports and saved deals. Then £${pro.price} a month, cancel anytime before the trial ends and you won't be charged. Or pay £${ppa.price} for a single analysis.`,
          href: "#pricing",
          button: `Start ${TRIAL_DAYS}-day free trial`,
        }
  return (
    <section className="mt-[88px] bg-band text-band-foreground" aria-labelledby="cta-h">
      <Reveal className="wrap py-[52px] min-[641px]:py-16">
        <h2 id="cta-h" className="max-w-[640px] text-[clamp(34px,5.4vw,54px)] font-extrabold leading-[1.02] tracking-[-0.03em]">
          {copy.title}
        </h2>
        <p className="mb-7 mt-4 max-w-[520px] leading-[1.65] text-band-muted">{copy.body}</p>
        <Link
          href={copy.href}
          className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-cta px-[26px] text-[15px] font-bold text-cta-foreground transition-[background-color,transform] duration-200 hover:bg-cta-hover focus-visible:outline-white active:scale-[0.98] motion-reduce:active:scale-100"
        >
          {copy.button} <span className="mz-arrow" aria-hidden>→</span>
        </Link>
        <div className="mt-5 text-[13.5px] text-band-muted">
          <a
            href="mailto:contact@metalyzi.co.uk"
            className="font-semibold text-band-foreground underline underline-offset-[3px] focus-visible:outline-white"
          >
            contact@metalyzi.co.uk
          </a>
          <span aria-hidden>{"  |  "}</span>
          <a href="tel:+447949588127" className="text-band-foreground focus-visible:outline-white">
            +44 7949 588127
          </a>
        </div>
      </Reveal>
    </section>
  )
}
