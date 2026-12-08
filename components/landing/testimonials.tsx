import { displayableTestimonials, type Testimonial } from "@/lib/testimonials"

/**
 * Renders verified testimonials only (lib/testimonials.ts). With none,
 * it renders nothing: no heading, no empty section, no layout gap.
 */
export function Testimonials({ items }: { items?: readonly Testimonial[] } = {}) {
  const testimonials = displayableTestimonials(items)
  if (testimonials.length === 0) return null

  return (
    <section className="border-y border-border/50 bg-card/30 py-24 md:py-32">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-balance text-3xl font-bold tracking-tight text-foreground md:text-4xl">
            What investors say
          </h2>
          <p className="mt-4 text-pretty text-lg leading-relaxed text-muted-foreground">
            UK deal analysis for buy-to-let, HMO, BRRRR, flips, serviced accommodation and development.
          </p>
        </div>

        <div className="mt-16 grid grid-cols-1 gap-6 md:grid-cols-3">
          {testimonials.map((testimonial) => (
            <div
              key={testimonial.consentRef}
              className="flex flex-col rounded-xl border border-border/50 bg-card p-6"
            >
              <blockquote className="flex-1 text-sm leading-relaxed text-muted-foreground">
                {'"'}{testimonial.quote}{'"'}
              </blockquote>
              <div className="mt-6 flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                  {testimonial.initials}
                </div>
                <div>
                  <div className="text-sm font-medium text-foreground">
                    {testimonial.name}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {testimonial.title}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
