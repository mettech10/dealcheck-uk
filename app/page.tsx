import { createClient } from "@/lib/supabase/server"
import { Navbar } from "@/components/landing/navbar"
import { Hero } from "@/components/landing/hero"
import { StrategiesMarquee } from "@/components/landing/strategies-marquee"
import { Features } from "@/components/landing/features"
import { HowItWorks } from "@/components/landing/how-it-works"
import { LiveMotion } from "@/components/landing/live-motion"
import { SdltWidget } from "@/components/landing/sdlt-widget"
import { Pricing } from "@/components/landing/pricing"
import { Faq } from "@/components/landing/faq"
import { Testimonials } from "@/components/landing/testimonials"
import { CTA } from "@/components/landing/cta"
import { checkCanAnalyse } from "@/lib/usageGate"
import { viewerFor } from "@/lib/viewer"

export default async function HomePage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const navUser = user
    ? {
        email: user.email ?? undefined,
        name: (user.user_metadata?.full_name as string) ?? undefined,
      }
    : null

  // Signed-in visitors shouldn't be asked to start a trial (and Pro users
  // not at all), so the calls to action follow the visitor's plan.
  const viewer = viewerFor(!!user, user ? (await checkCanAnalyse(user.id)).tier : null)

  // Section order follows the approved Home page board (9 Dec 2026).
  // Testimonials render nothing until a verified entry exists (lib/testimonials.ts).
  return (
    <div className="flex flex-col">
      <Navbar user={navUser} />
      <main className="flex-1">
        <Hero viewer={viewer} />
        <StrategiesMarquee />
        <Features />
        <HowItWorks />
        <LiveMotion />
        <SdltWidget />
        <Pricing viewer={viewer} />
        <Faq />
        <Testimonials />
        <CTA viewer={viewer} />
      </main>
    </div>
  )
}
