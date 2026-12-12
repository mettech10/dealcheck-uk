import { createClient } from "@/lib/supabase/server"
import { SignedInAppShell } from "@/components/app-shell"
import type { RailProfileUser } from "@/components/app-rail"

/**
 * Signed-in tools shell. Marketing, pricing, auth, admin, and the
 * Deal Screener connect handshake stay outside this group, so they
 * never pick up the rail. Public tool pages (SDLT, Article 4) still
 * render unchanged for signed-out visitors.
 */
export default async function SignedInToolsLayout({
  children,
}: {
  children: React.ReactNode
}) {
  let profile: RailProfileUser | null = null
  try {
    const supabase = await createClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (user) {
      profile = {
        name: (user.user_metadata?.full_name as string | undefined) || undefined,
        email: user.email ?? undefined,
      }
    }
  } catch {
    profile = null
  }

  if (!profile) return children
  return <SignedInAppShell profile={profile}>{children}</SignedInAppShell>
}
