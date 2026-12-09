import { Reveal } from "@/components/mz/reveal"
import { SectionHead } from "@/components/landing/features"

const steps = [
  {
    n: "01",
    title: "Enter Property Details",
    body: "Input the purchase price, rental income, financing details, and running costs. Our smart form pre-fills typical UK defaults to save you time.",
  },
  {
    n: "02",
    title: "AI Analyses the Deal",
    body: "Our engine calculates SDLT, mortgage payments, yields, and cash flow instantly. Then AI reviews the numbers and compares against market benchmarks.",
  },
  {
    n: "03",
    title: "Get Your Report",
    body: "Receive a comprehensive breakdown with charts, a deal score out of 100, identified strengths and risks, and a clear investment recommendation.",
  },
]

export function HowItWorks() {
  return (
    <section id="how-it-works" className="scroll-mt-20 pb-2 pt-[88px]" aria-labelledby="how-h">
      <div className="wrap">
        <SectionHead
          id="how-h"
          title={
            <>
              Three Steps to a
              <br />
              Smarter Investment
            </>
          }
          body="No spreadsheets. No guesswork. Just clear, data-driven analysis."
        />
        <ol className="grid grid-cols-1 gap-x-8 gap-y-10 min-[821px]:grid-cols-3">
          {steps.map((s, i) => (
            <Reveal as="li" key={s.n} className="min-w-0" delay={i * 80}>
              <div className="font-heading mb-3.5 text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] text-foreground">{s.n}</div>
              <h3 className="mb-2 text-[19px] font-bold leading-tight tracking-[-0.02em] text-foreground">{s.title}</h3>
              <p className="text-[14.5px] leading-[1.65] text-muted-foreground">{s.body}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}
