/**
 * Personal tax on a flip (individual owner). Pure module.
 *
 * - "trading": HMRC usually treats repeated buy-refurb-sell as a trade
 *   (BIM20205, badges of trade). Profit is taxed as income: Income Tax at the
 *   owner's marginal band rate plus Class 4 NIC (main rate for basic-rate
 *   owners, upper rate above). All flip costs are deductible, so the taxable
 *   amount is the pre-tax profit.
 * - "investment": a one-off disposal of an investment property. Capital
 *   Gains Tax at the residential rate on the gain, after the annual exempt
 *   amount. Holding and finance costs are not allowable.
 *
 * Simplified on purpose: a flat marginal rate on the whole profit, no
 * Personal Allowance, no band straddling. It is an estimate, not tax advice.
 */
import { UK_PERSONAL_TAX, type UkPersonalTaxParams } from "./params/uk-personal-tax"

export type FlipTaxTreatment = "trading" | "investment"
export type FlipTaxBand = "basic" | "higher" | "additional"

export interface FlipPersonalTaxInput {
  treatment: FlipTaxTreatment
  band: FlipTaxBand
  /** Pre-tax trading profit (all costs deducted). */
  profit: number
  /** Capital gain before the annual exempt amount (CGT basis). */
  gain: number
  /** Annual exempt amount still available this tax year, £. */
  allowanceRemaining?: number
}

export interface FlipPersonalTax {
  treatment: FlipTaxTreatment
  taxableAmount: number
  incomeTax: number
  class4Nic: number
  cgt: number
  total: number
  /** Headline rate shown in the UI, %: income tax + NIC, or the CGT rate. */
  rate: number
}

export function flipPersonalTax(
  input: FlipPersonalTaxInput,
  params: UkPersonalTaxParams = UK_PERSONAL_TAX,
): FlipPersonalTax {
  const band = input.band
  if (input.treatment === "trading") {
    const taxable = Math.max(0, Math.round(Number.isFinite(input.profit) ? input.profit : 0))
    const itRate = params.incomeTax[band]
    const nicRate = band === "basic" ? params.class4Nic.main : params.class4Nic.upper
    const incomeTax = Math.round(taxable * (itRate / 100))
    const class4Nic = Math.round(taxable * (nicRate / 100))
    return {
      treatment: "trading",
      taxableAmount: taxable,
      incomeTax,
      class4Nic,
      cgt: 0,
      total: incomeTax + class4Nic,
      rate: itRate + nicRate,
    }
  }

  const aea = params.cgtAnnualExemptAmount
  const allowance = Math.min(Math.max(input.allowanceRemaining ?? aea, 0), aea)
  const gain = Math.max(0, Number.isFinite(input.gain) ? input.gain : 0)
  const taxable = Math.round(Math.max(0, gain - allowance))
  const rate = band === "basic" ? params.cgtResidential.basic : params.cgtResidential.higher
  const cgt = Math.round(taxable * (rate / 100))
  return { treatment: "investment", taxableAmount: taxable, incomeTax: 0, class4Nic: 0, cgt, total: cgt, rate }
}
