import { redirect } from "next/navigation"

/**
 * /v2 was an earlier landing-page design preview. It showed the old Free
 * plan and old prices, so it now sends visitors to the live home page.
 * The components stay in components/v2/ in case the design is revisited.
 */
export default function V2Page() {
  redirect("/")
}
