import type { BuyerType, InvestmentType, PropertyFormData, SDLTRateType } from "./types"

const MARKETPLACE_STRATEGY: Record<string, InvestmentType> = {
  btl: "btl",
  hmo: "hmo",
  brrrr: "brr",
  brr: "brr",
  flip: "flip",
  sa: "r2sa",
  r2sa: "r2sa",
  development: "development",
  dev: "development",
}

export function marketplaceAnalyseHref(deal: {
  id: string
  strategy: string
  askingPrice: number
  postcodeDistrict: string
  areaLabel: string
}): string {
  const query = new URLSearchParams({
    from: "marketplace",
    dealId: deal.id,
    purchasePrice: String(deal.askingPrice),
    strategy: deal.strategy,
    postcode: deal.postcodeDistrict,
    address: deal.areaLabel,
  })
  return `/analyse?${query}`
}

/** Price, district and area label only. Rent-to-rent has no form strategy, so that field is left unset. */
export function readMarketplacePrefill(query: Pick<URLSearchParams, "get">): Partial<PropertyFormData> | null {
  if (query.get("from") !== "marketplace") return null
  const price = Number(query.get("purchasePrice"))
  if (!Number.isFinite(price) || price <= 0) return null
  const investmentType = MARKETPLACE_STRATEGY[(query.get("strategy") ?? "").toLowerCase()]
  return {
    purchasePrice: price,
    postcode: query.get("postcode") ?? "",
    address: query.get("address") ?? "",
    ...(investmentType ? { investmentType } : {}),
  }
}

export function sdltAnalysisLink(price: number, buyerType: BuyerType, rateType: SDLTRateType): string {
  const query = new URLSearchParams({ purchasePrice: String(price), buyerType, sdltRateType: rateType })
  return `/analyse?${query}`
}

export function readSdltPrefill(query: Pick<URLSearchParams, "get">): Partial<PropertyFormData> | null {
  const price = Number(query.get("purchasePrice"))
  if (!Number.isFinite(price) || price <= 0) return null
  const buyer = query.get("buyerType")
  const rate = query.get("sdltRateType")
  return {
    purchasePrice: price,
    buyerType: buyer === "first-time" || buyer === "standard" ? buyer : "additional",
    sdltRateType: rate === "mixed-use" || rate === "non-residential" ? rate : "residential",
  }
}
