/** Supabase store for the daily portfolio job (service role). */

import type { SupabaseClient } from "@supabase/supabase-js"
import { createAdminClient } from "@/lib/supabase/admin"
import type { PortfolioJobStore, PortfolioRow } from "./jobs"

const COLUMNS =
  "id, user_id, address, nickname, postcode, purchase_price, current_value, outstanding_mortgage, mortgage_rate, monthly_rent, monthly_mortgage, monthly_expenses, mortgage_fix_end_date, fix_reminder_sent_for, auto_value_update, hpi_region, hpi_base_value, hpi_base_index, hpi_base_month, hpi_last_month"

export function supabasePortfolioJobStore(client?: SupabaseClient): PortfolioJobStore {
  const db = () => client ?? createAdminClient()
  return {
    async listFixRows() {
      const { data, error } = await db().from("portfolio_properties").select(COLUMNS).not("mortgage_fix_end_date", "is", null)
      if (error) throw new Error(`listFixRows: ${error.message}`)
      return (data ?? []) as unknown as PortfolioRow[]
    },
    async listAutoValueRows() {
      const { data, error } = await db().from("portfolio_properties").select(COLUMNS).eq("auto_value_update", true).limit(1000)
      if (error) throw new Error(`listAutoValueRows: ${error.message}`)
      return (data ?? []) as unknown as PortfolioRow[]
    },
    async update(id, patch) {
      const { error } = await db().from("portfolio_properties").update(patch).eq("id", id)
      if (error) throw new Error(`update ${id}: ${error.message}`)
    },
    async getUserEmail(userId) {
      const { data } = await db().auth.admin.getUserById(userId)
      return data?.user?.email ?? null
    },
  }
}
