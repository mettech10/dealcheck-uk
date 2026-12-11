import type { Metadata } from 'next'
import { headers } from 'next/headers'
import Script from 'next/script'
import { ThemeProvider } from '@/components/theme-provider'
import { ConditionalFooter } from '@/components/conditional-footer'
import { CookieConsent } from '@/components/cookie-consent'
import { ConditionalAnalytics } from '@/components/conditional-analytics'
import SupportWidget from '@/components/support-agent/SupportWidget'
import BetaBanner from '@/components/BetaBanner'
import { ReferralCapture } from '@/components/referral-capture'
import { AppShellProvider } from '@/components/app-shell-context'
import { SpeedInsights } from '@vercel/speed-insights/next'
import localFont from 'next/font/local'
import './globals.css'

// Three fonts: Newsreader (serif) for page and section titles, Plus Jakarta
// Sans for big numbers and small titles, Inter for body text.
// Self-hosted (latin, variable weight) so builds never fetch Google Fonts:
// next/font/google kept failing Vercel builds with "queries have exactly
// one entry" (Dec 2026).
const display = localFont({
  src: './fonts/plus-jakarta-sans-latin.woff2',
  weight: '600 800',
  variable: '--font-display',
  display: 'swap',
})
const serif = localFont({
  src: './fonts/newsreader-latin.woff2',
  weight: '400 600',
  variable: '--font-serif',
  display: 'swap',
})
const inter = localFont({
  src: './fonts/inter-latin.woff2',
  weight: '400 600',
  variable: '--font-inter',
  display: 'swap',
})

/**
 * Canonical origin for metadata. MUST be the host that serves a direct 200 —
 * the apex (metalyzi.co.uk) 307-redirects to www, and social crawlers (X in
 * particular) don't follow redirects when fetching og:image / twitter:image,
 * so they silently drop the card. Normalise the apex up to www so preview
 * images are always fetched directly.
 */
function canonicalOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://www.metalyzi.co.uk'
  try {
    const u = new URL(raw)
    if (u.hostname === 'metalyzi.co.uk') u.hostname = 'www.metalyzi.co.uk'
    return u.origin
  } catch {
    return 'https://www.metalyzi.co.uk'
  }
}

const SITE_URL = canonicalOrigin()
const SITE_NAME = 'Metalyzi'
const TITLE = 'Metalyzi — AI-Powered Property Investment Analysis'
const DESCRIPTION =
  'Analyse any UK property deal in seconds. Instant SDLT, rental yield, cash flow and AI-powered insights across BTL, HMO, BRRRR, SA, Flip and Development.'

export const metadata: Metadata = {
  // metadataBase makes every relative OG/Twitter image resolve to an absolute
  // URL — social crawlers (X, WhatsApp, LinkedIn) reject relative paths.
  metadataBase: new URL(SITE_URL),
  title: TITLE,
  description: DESCRIPTION,
  keywords: ['property investment', 'UK property', 'SDLT calculator', 'rental yield', 'buy to let', 'property analysis'],
  applicationName: SITE_NAME,
  icons: {
    icon: '/logo.png',
    shortcut: '/logo.png',
    apple: '/apple-icon.png',
  },
  alternates: { canonical: '/' },
  // Open Graph — used by X, WhatsApp, LinkedIn, Slack, iMessage, Facebook.
  // The image is a static 1200×630 screenshot of the landing hero (app/opengraph-image.png).
  openGraph: {
    type: 'website',
    siteName: SITE_NAME,
    url: SITE_URL,
    title: TITLE,
    description: DESCRIPTION,
    locale: 'en_GB',
  },
  // X reads these; summary_large_image gives the full-width preview card.
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
  robots: { index: true, follow: true },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Nonce minted per request by middleware.ts. Next.js stamps its own inline
  // scripts automatically; next-themes' pre-paint script needs it passed in
  // explicitly, or it is blocked and the theme flashes/never applies.
  const nonce = (await headers()).get('x-nonce') ?? undefined

  return (
    // suppressHydrationWarning: next-themes sets the theme class on <html>
    // before hydration, which would otherwise trip React's mismatch warning.
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${serif.variable} ${inter.variable}`}>
      <head>
        {/* Website Analytics tracking beacon (Convex). Loaded async after the
            page is interactive — equivalent to the provider's async <head>
            script tag. */}
        <Script
          src="https://aromatic-caribou-889.convex.site/api/a/am_Movu6eGVA2n09tOX"
          strategy="afterInteractive"
          nonce={nonce}
        />
      </head>
      <body className="font-sans antialiased bg-background text-foreground flex min-h-screen flex-col">
        {/* Light is the default (approved redesign, 9 Dec 2026). A saved
            choice in localStorage ("metalyzi-theme") still wins, so anyone
            who picked dark keeps it. next-themes injects a blocking
            pre-paint script, so there's never a flash of the wrong theme.
            enableSystem is off: we honour the saved choice or default
            light, not the OS setting. */}
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          storageKey="metalyzi-theme"
          disableTransitionOnChange
          nonce={nonce}
        >
          <AppShellProvider>
            <BetaBanner />
            <div className="flex-1">
              {children}
            </div>
            <ConditionalFooter />
            <CookieConsent />
            <ReferralCapture />
            <ConditionalAnalytics />
            <SupportWidget />
            <SpeedInsights />
          </AppShellProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
