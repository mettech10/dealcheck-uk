"use client"

import { BedDouble } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { hmoRoomBreakdown, type RoomRentSummary } from "@/lib/hmoRooms"
import type { CalculationResults, PropertyFormData } from "@/lib/types"

const gbp = (n: number) => `£${Math.round(n).toLocaleString("en-GB")}`

/**
 * HMO room-by-room view (P3-06): rent per room, void-adjusted rent, bills
 * share, local average for the room type (over/under %), and the licence
 * cost shown explicitly. Renders for HMO results only.
 */
export function HmoRoomsCard({
  data,
  results,
  localSummaries,
}: {
  data: PropertyFormData
  results: CalculationResults
  localSummaries?: RoomRentSummary[] | null
}) {
  if (results.hmoTotalRooms === undefined) return null
  const rows = hmoRoomBreakdown(data, localSummaries)
  if (!rows.length) return null
  const total = rows.reduce((s, r) => s + r.rentPcm, 0)
  const effective = rows.reduce((s, r) => s + r.effectiveRentPcm, 0)
  const voidWeeks = data.hmoRoomVoidWeeks ?? data.voidWeeks ?? 0

  return (
    <Card data-testid="hmo-rooms">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <BedDouble className="size-4 text-muted-foreground" aria-hidden />
          Rooms
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b border-border/50 text-left text-xs text-muted-foreground">
                <th className="py-1.5 pr-3 font-medium">Room</th>
                <th className="py-1.5 pr-3 font-medium">Rent / mo</th>
                <th className="py-1.5 pr-3 font-medium">After voids</th>
                <th className="py-1.5 pr-3 font-medium">Bills share</th>
                <th className="py-1.5 font-medium">vs local average</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={`${r.label}-${i}`} className="border-b border-border/30">
                  <td className="py-1.5 pr-3 text-foreground">
                    {r.label}
                    <span className="ml-1 text-xs text-muted-foreground">
                      {r.size === "single" ? "single" : "double"}
                      {r.ensuite ? ", ensuite" : ""}
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 tabular-nums">{gbp(r.rentPcm)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{gbp(r.effectiveRentPcm)}</td>
                  <td className="py-1.5 pr-3 tabular-nums">{gbp(r.billsSharePcm)}</td>
                  <td className="py-1.5 text-xs">
                    {r.vsLocalPct == null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className={r.vsLocalPct > 0 ? "text-amber-700 dark:text-amber-400" : "text-emerald-700 dark:text-emerald-400"}>
                        {r.vsLocalPct > 0 ? "+" : ""}
                        {r.vsLocalPct.toFixed(1)}% vs {gbp(r.localAveragePcm!)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="font-medium">
                <td className="py-1.5 pr-3">Total</td>
                <td className="py-1.5 pr-3 tabular-nums">{gbp(total)}</td>
                <td className="py-1.5 pr-3 tabular-nums">{gbp(effective)}</td>
                <td className="py-1.5 pr-3 tabular-nums">{gbp(Number(data.bills) || 0)}</td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Voids: {voidWeeks} weeks a year per room. Bills are your monthly total split evenly across rooms.
          {rows.some((r) => r.vsLocalPct != null)
            ? " Local averages are for the same room type nearby; above average may take longer to let."
            : " Local room-rent averages appear once the room comparables load."}
        </p>
        {(results.hmoLicenceCost ?? 0) > 0 && (
          <div className="flex items-center justify-between gap-3 rounded-md bg-muted/40 px-3 py-2 text-xs">
            <span className="text-muted-foreground">
              HMO licence: {gbp(results.hmoLicenceCost!)} over {results.hmoLicenceTermYears ?? 5} years
            </span>
            <span className="font-medium tabular-nums text-foreground">{gbp(results.hmoLicenceMonthly ?? 0)}/mo in running costs</span>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
