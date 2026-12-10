/**
 * HMO room-by-room model (P3-06). Pure.
 *
 * With an itemised room list, the headline rent is Σ room rents, the room
 * count is the list length and the average room rate is Σ / n. Each room's
 * effective rent applies the per-room void weeks (hmoRoomVoidWeeks, else
 * voidWeeks): rent × (52 − void) / 52, so Σ effective = total × the same
 * factor. Bills (entered as one monthly total, bills-inclusive rents) are
 * shown per room as total ÷ rooms.
 *
 * Local comparison: each room is matched to the local average for its type
 * (double/single × ensuite/shared bath) from the room-rents data the HMO
 * comparables card already loads, and shown as % over or under.
 */
import type { PropertyFormData } from "./types"

export interface HmoRoom {
  label?: string
  rentPcm: number
  ensuite?: boolean
  /** Double (default) or single room, for the local comparison. */
  size?: "double" | "single"
}

export interface HmoRoomRow {
  label: string
  rentPcm: number
  ensuite: boolean
  size: "double" | "single"
  effectiveRentPcm: number
  billsSharePcm: number
  /** Local average for this room type (£/month), when known. */
  localAveragePcm: number | null
  /** (rent − local) / local × 100, 1 dp. */
  vsLocalPct: number | null
}

/** Local room-rent averages by type, as the room-rents route returns them. */
export interface RoomRentSummary {
  roomType: string
  avgMonthly: number
  count?: number
}

const validRooms = (rooms: HmoRoom[] | undefined): HmoRoom[] =>
  (rooms ?? []).filter((r) => Number.isFinite(Number(r.rentPcm)) && Number(r.rentPcm) > 0)

/** Apply an itemised room list to the deal: rent, room count and average rate follow the rooms. */
export function applyHmoRooms<T extends PropertyFormData>(data: T): T {
  const isHmo = data.investmentType === "hmo" || (data.investmentType === "brr" && data.brrrExitStrategy === "hmo")
  const rooms = validRooms(data.hmoRooms)
  if (!isHmo || rooms.length === 0) return data
  const total = rooms.reduce((s, r) => s + Number(r.rentPcm), 0)
  return {
    ...data,
    roomCount: rooms.length,
    avgRoomRate: Math.round((total / rooms.length) * 100) / 100,
    monthlyRent: total,
  }
}

const summaryKey = (size: "double" | "single", ensuite: boolean) =>
  `${size === "single" ? "Single" : "Double"} (${ensuite ? "Ensuite" : "Shared Bath"})`

export function localAverageFor(size: "double" | "single", ensuite: boolean, summaries: RoomRentSummary[] | null | undefined): number | null {
  const hit = summaries?.find((s) => s.roomType === summaryKey(size, ensuite) && s.avgMonthly > 0)
  return hit ? hit.avgMonthly : null
}

export function hmoRoomBreakdown(
  data: Pick<PropertyFormData, "hmoRooms" | "roomCount" | "avgRoomRate" | "bills" | "voidWeeks" | "hmoRoomVoidWeeks">,
  summaries?: RoomRentSummary[] | null,
): HmoRoomRow[] {
  const itemised = validRooms(data.hmoRooms)
  const rooms: HmoRoom[] = itemised.length
    ? itemised
    : Array.from({ length: Math.max(0, Math.floor(Number(data.roomCount) || 0)) }, () => ({ rentPcm: Number(data.avgRoomRate) || 0 }))
  if (!rooms.length) return []
  const voidWeeks = data.hmoRoomVoidWeeks ?? data.voidWeeks ?? 0
  const factor = Math.max(0, 52 - voidWeeks) / 52
  const billsShare = (Number(data.bills) || 0) / rooms.length
  return rooms.map((r, i) => {
    const size = r.size ?? "double"
    const ensuite = !!r.ensuite
    const rent = Number(r.rentPcm) || 0
    const local = localAverageFor(size, ensuite, summaries)
    return {
      label: r.label?.trim() || `Room ${i + 1}`,
      rentPcm: rent,
      ensuite,
      size,
      effectiveRentPcm: Math.round(rent * factor * 100) / 100,
      billsSharePcm: Math.round(billsShare * 100) / 100,
      localAveragePcm: local,
      vsLocalPct: local ? Math.round(((rent - local) / local) * 1000) / 10 : null,
    }
  })
}
