/**
 * Post-tax view (P3-04). Pure module.
 *
 * Personal ownership (Section 24):
 *   taxable profit = rent − allowable costs        (finance costs NOT deducted)
 *   tax            = max(0, taxable × band rate − relief rate × min(finance costs, taxable))
 * The relief is the basic-rate tax reduction on the lower of finance costs
 * and property profits (HMRC's third limb, adjusted total income, needs the
 * investor's other income and is not modelled). Band rates and the relief
 * rate come from lib/tax/property-income-params.json: 20/40/45% with 20%
 * relief for 2026-27; 22/42/47% with 22% relief from 6 April 2027.
 * The chosen band is applied to all of the profit (a marginal-rate estimate).
 *
 * Limited company: profit = rent − costs − finance; corporation tax with
 * marginal relief (corporationTaxOn, lib/ltdCoCompare.ts). Net is cash
 * retained in the company before any dividend.
 *
 * Estimate only, not tax advice.
 */
import params from "./tax/property-income-params.json"
import { corporationTaxOn } from "./ltdCoCompare"

export type Ownership = "personal" | "limited_company"
export type TaxBand = "basic" | "higher" | "additional"

export interface PostTaxInput {
  /** Rent received in the year (after voids). */
  annualRent: number
  /** Allowable running costs, excluding finance costs. */
  allowableCosts: number
  /** Mortgage interest and other finance costs for the year (not capital repaid). */
  financeCosts: number
  /** Pre-tax cash flow (after all mortgage payments, including capital). */
  preTaxCashFlow: number
  ownership: Ownership
  band: TaxBand
}

export interface PostTaxYear {
  taxYear: string
  effectiveFrom: string
  ownership: Ownership
  band: TaxBand | null
  /** Personal: rent − costs (finance not deducted). Company: rent − costs − finance. */
  taxableProfit: number
  /** Personal: taxable × band rate. Company: corporation tax. */
  grossTax: number
  /** Section 24 tax reduction (personal only). */
  financeCostCredit: number
  taxDue: number
  bandRate: number | null
  reliefRate: number | null
  preTaxCashFlow: number
  postTaxCashFlow: number
  sources: string[]
}

export interface PostTaxResult {
  rulesVersion: string
  years: PostTaxYear[]
}

type YearParams = (typeof params.years)[number]

export const POST_TAX_RULES_VERSION: string = params.rules_version
export const CORPORATION_TAX_SOURCE: string = params.corporation_tax.source

const round2 = (n: number) => Math.round(n * 100) / 100

/** Tax-year params in force on a date (YYYY-MM-DD). Earlier dates use the first year. */
export function taxYearFor(asOf: string): YearParams {
  const ys = [...params.years].sort((a, b) => a.effective_from.localeCompare(b.effective_from))
  let hit = ys[0]
  for (const y of ys) if (asOf >= y.effective_from) hit = y
  return hit
}

export function postTaxYear(input: PostTaxInput, year: YearParams): PostTaxYear {
  const rent = Math.max(0, input.annualRent)
  const costs = Math.max(0, input.allowableCosts)
  const finance = Math.max(0, input.financeCosts)
  if (input.ownership === "limited_company") {
    const profit = rent - costs - finance
    const ct = corporationTaxOn(Math.max(0, profit))
    return {
      taxYear: year.tax_year,
      effectiveFrom: year.effective_from,
      ownership: "limited_company",
      band: null,
      taxableProfit: round2(profit),
      grossTax: ct,
      financeCostCredit: 0,
      taxDue: ct,
      bandRate: null,
      reliefRate: null,
      preTaxCashFlow: round2(input.preTaxCashFlow),
      postTaxCashFlow: round2(input.preTaxCashFlow - ct),
      sources: [CORPORATION_TAX_SOURCE],
    }
  }
  const bandRate = year.rates[input.band]
  const reliefRate = year.finance_cost_relief_rate
  const taxable = Math.max(0, rent - costs)
  const grossTax = taxable * bandRate
  const credit = reliefRate * Math.min(finance, taxable)
  const taxDue = Math.max(0, grossTax - credit)
  return {
    taxYear: year.tax_year,
    effectiveFrom: year.effective_from,
    ownership: "personal",
    band: input.band,
    taxableProfit: round2(taxable),
    grossTax: round2(grossTax),
    financeCostCredit: round2(Math.min(credit, grossTax)),
    taxDue: round2(taxDue),
    bandRate,
    reliefRate,
    preTaxCashFlow: round2(input.preTaxCashFlow),
    postTaxCashFlow: round2(input.preTaxCashFlow - taxDue),
    sources: year.sources,
  }
}

/** Post-tax figures for every tax year in the params (2026-27 and 2027-28). */
export function postTax(input: PostTaxInput): PostTaxResult {
  return {
    rulesVersion: POST_TAX_RULES_VERSION,
    years: params.years.map((y) => postTaxYear(input, y)),
  }
}

/** Post-tax figures for the tax year in force on `asOf` (YYYY-MM-DD). */
export function postTaxAsOf(input: PostTaxInput, asOf: string): PostTaxYear {
  return postTaxYear(input, taxYearFor(asOf))
}
