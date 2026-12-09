/**
 * UK transaction tax — FE mirror of metusa-deal-analyzer
 * `tax_rules.calculate_transaction_tax` (P2-01).
 *
 * Reads `params-2026-27.json`, a byte-identical copy of the BE params file
 * (a pinned SHA-256 in both repos' tests guards drift). Tested against the
 * same `tax_golden.json` vectors. All arithmetic is in integer pence with
 * half-up rounding per band, matching the Python Decimal implementation.
 */
import params from "./params-2026-27.json"

export type Nation = "england" | "scotland" | "wales"
export const NATIONS: readonly Nation[] = ["england", "scotland", "wales"]

export interface TaxBuyer {
  type?: "individual" | "company"
  uk_resident?: boolean
  first_time_buyer?: boolean
  /** Defaults to true (investment), or false when first_time_buyer. */
  additional_dwelling?: boolean
  property_use?: "residential" | "mixed" | "non_residential"
  /** Relief from the 17% company rate (e.g. property rental business). Default true. */
  company_relief_from_17pc?: boolean
}

export interface TaxBand {
  band: string
  rate: number
  amount: number
}

export interface TransactionTaxResult {
  tax: number
  tax_name: "SDLT" | "LBTT" | "LBTT + ADS" | "LTT"
  nation: Nation
  effective_rate: number
  breakdown: TaxBand[]
  rules_version: string
  notes: string[]
  sources: string[]
}

export class TransactionTaxError extends Error {}

interface Band { up_to: number | null; rate: number }
interface Table {
  source_url: string
  effective_from: string | null
  verified: boolean
  verification_note?: string
  [k: string]: unknown
}

type Params = typeof params
export const RULES_VERSION: string = params.rules_version

const bp = (rate: number) => Math.round(rate * 10000) // basis points
const pence = (pounds: number) => Math.round(pounds * 100)
const gbp = (pounds: number) => `£${Math.round(pounds).toLocaleString("en-GB")}`

function banded(pricePence: number, bands: Band[], surchargeBp: number, label: string) {
  const rows: TaxBand[] = []
  let total = 0
  let lower = 0
  for (const b of bands) {
    const upper = b.up_to == null ? null : pence(b.up_to)
    const top = upper == null ? pricePence : Math.min(pricePence, upper)
    const slice = top - lower
    if (slice <= 0) break
    const rateBp = bp(b.rate) + surchargeBp
    const amount = Math.round((slice * rateBp) / 10000)
    const span =
      upper == null ? `over ${gbp(lower / 100)}` : `${gbp(lower ? lower / 100 + 1 : 0)}–${gbp(upper / 100)}`
    rows.push({ band: `${label} ${span}`, rate: rateBp / 10000, amount: amount / 100 })
    total += amount
    if (upper == null || pricePence <= upper) break
    lower = upper
  }
  return { total, rows }
}

function normBuyer(b: TaxBuyer = {}): Required<TaxBuyer> {
  const type = b.type ?? "individual"
  if (type !== "individual" && type !== "company") throw new TransactionTaxError("buyer.type must be 'individual' or 'company'")
  const use = b.property_use ?? "residential"
  if (!["residential", "mixed", "non_residential"].includes(use))
    throw new TransactionTaxError("buyer.property_use must be residential, mixed or non_residential")
  const ftb = !!b.first_time_buyer
  return {
    type,
    uk_resident: b.uk_resident ?? true,
    first_time_buyer: ftb,
    additional_dwelling: b.additional_dwelling ?? !ftb,
    property_use: use,
    company_relief_from_17pc: b.company_relief_from_17pc ?? true,
  }
}

export function calculateTransactionTax(
  price: number,
  nation: Nation,
  buyer: TaxBuyer = {},
  asOf: Date = new Date(),
): TransactionTaxResult {
  if (!NATIONS.includes(nation)) throw new TransactionTaxError(`nation must be one of ${NATIONS.join(", ")}`)
  if (!(price >= 0)) throw new TransactionTaxError("price must be >= 0")
  const p = params as Params
  const iso = asOf.toISOString().slice(0, 10)
  if (iso < p.valid_from) throw new TransactionTaxError(`No transaction-tax rules in force on ${iso}`)
  const b = normBuyer(buyer)
  const rules = p[nation] as unknown as Record<string, Table> & { tax_name: string }
  const notes: string[] = []
  const sources: string[] = []
  const use = (t: Table) => {
    if (!sources.includes(t.source_url)) sources.push(t.source_url)
    if (!t.verified) {
      const n = `${rules.tax_name}: ${t.verification_note ?? "rate table not re-verified"}`
      if (!notes.includes(n)) notes.push(n)
    }
    return t
  }
  const pp = pence(price)
  const out =
    nation === "england" ? england(pp, b, rules, use, notes)
    : nation === "scotland" ? scotland(pp, b, rules, use, notes)
    : wales(pp, b, rules, use, notes)

  if (iso >= p.review_by) notes.push(`Rules version ${p.rules_version} is due for review (after ${p.review_by}).`)
  const tax = out.total / 100
  return {
    tax,
    tax_name: out.name,
    nation,
    effective_rate: pp > 0 ? Math.round((out.total / pp) * 10000) / 100 : 0,
    breakdown: out.rows,
    rules_version: p.rules_version,
    notes,
    sources,
  }
}

type Use = (t: Table) => Table
type Out = { total: number; rows: TaxBand[]; name: TransactionTaxResult["tax_name"] }
const bands = (t: Table) => t.bands as Band[]
const num = (t: Table, k: string) => t[k] as number

function england(pp: number, b: Required<TaxBuyer>, r: Record<string, Table>, use: Use, notes: string[]): Out {
  if (b.property_use !== "residential") {
    const { total, rows } = banded(pp, bands(use(r.non_residential)), 0, "Non-residential")
    if (!b.uk_resident) notes.push("Non-resident surcharge applies to residential property only.")
    return { total, rows, name: "SDLT" }
  }
  const company = b.type === "company"
  const nonRes = b.uk_resident ? 0 : bp(num(use(r.non_resident), "surcharge"))

  if (company) {
    const flat = use(r.corporate_flat)
    const over = pp > pence(num(flat, "threshold_exclusive"))
    if (over && !b.company_relief_from_17pc) {
      const rateBp = bp(num(flat, "rate")) + nonRes
      const amount = Math.round((pp * rateBp) / 10000)
      let label = `Corporate flat rate ${bp(num(flat, "rate")) / 100}%`
      if (nonRes) label += " + non-resident 2%"
      return { total: amount, rows: [{ band: `${label} on ${gbp(pp / 100)}`, rate: rateBp / 10000, amount: amount / 100 }], name: "SDLT" }
    }
    if (over) notes.push("17% corporate rate disapplied (relief claimed, e.g. property rental business); higher rates apply.")
  }

  const higher = r.higher_rates
  const additional = company || b.additional_dwelling
  if (additional && pp >= pence(num(higher, "minimum_price"))) {
    use(higher)
    use(r.residential)
    if (b.first_time_buyer) notes.push("First-time buyer relief cannot apply to an additional dwelling or company purchase; ignored.")
    const { total, rows } = banded(pp, bands(r.residential), bp(num(higher, "surcharge")) + nonRes, "Higher rates")
    return { total, rows, name: "SDLT" }
  }
  if (additional) notes.push(`Below ${gbp(num(higher, "minimum_price"))}: higher rates do not apply.`)

  const ftb = r.first_time_buyer
  if (b.first_time_buyer && !company && !b.additional_dwelling) {
    use(ftb)
    if (pp <= pence(num(ftb, "max_price"))) {
      const { total, rows } = banded(pp, bands(ftb), nonRes, "First-time buyer")
      return { total, rows, name: "SDLT" }
    }
    notes.push(`First-time buyer relief not available above ${gbp(num(ftb, "max_price"))}; standard rates apply.`)
  }
  const { total, rows } = banded(pp, bands(use(r.residential)), nonRes, "Standard")
  return { total, rows, name: "SDLT" }
}

function scotland(pp: number, b: Required<TaxBuyer>, r: Record<string, Table>, use: Use, notes: string[]): Out {
  if (b.property_use !== "residential") throw new TransactionTaxError("Non-residential LBTT is not modelled yet")
  if (!b.uk_resident) notes.push("LBTT has no non-resident surcharge.")
  let bs = bands(use(r.residential)).map((x) => ({ ...x }))
  const adsApplies = b.type === "company" || b.additional_dwelling
  if (b.first_time_buyer && !adsApplies) {
    const nilTo = num(use(r.first_time_buyer), "nil_band_to")
    bs = [{ up_to: nilTo, rate: 0 }, ...bs.filter((x) => x.up_to == null || x.up_to > nilTo)]
  } else if (b.first_time_buyer) {
    notes.push("First-time buyer relief cannot apply where ADS is due; ignored.")
  }
  const { total, rows } = banded(pp, bs, 0, "LBTT")
  let sum = total
  let name: Out["name"] = "LBTT"
  const ads = r.ads
  if (adsApplies && pp >= pence(num(ads, "minimum_price"))) {
    use(ads)
    const rateBp = bp(num(ads, "rate"))
    const amount = Math.round((pp * rateBp) / 10000)
    rows.push({ band: `ADS ${rateBp / 100}% of ${gbp(pp / 100)}`, rate: rateBp / 10000, amount: amount / 100 })
    sum += amount
    name = "LBTT + ADS"
  } else if (adsApplies) {
    notes.push(`Below ${gbp(num(ads, "minimum_price"))}: ADS does not apply.`)
  }
  return { total: sum, rows, name }
}

function wales(pp: number, b: Required<TaxBuyer>, r: Record<string, Table>, use: Use, notes: string[]): Out {
  if (b.property_use !== "residential") throw new TransactionTaxError("Non-residential LTT is not modelled yet")
  if (!b.uk_resident) notes.push("LTT has no non-resident surcharge.")
  if (b.first_time_buyer) notes.push("LTT has no first-time buyer relief.")
  const higher = r.higher_rates
  if ((b.type === "company" || b.additional_dwelling) && pp >= pence(num(higher, "minimum_price"))) {
    const { total, rows } = banded(pp, bands(use(higher)), 0, "Higher rates")
    return { total, rows, name: "LTT" }
  }
  const { total, rows } = banded(pp, bands(use(r.residential)), 0, "Main rates")
  return { total, rows, name: "LTT" }
}
