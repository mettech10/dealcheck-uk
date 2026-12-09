/**
 * UK personal tax rates used by the flip calculator. Versioned: add a new
 * entry for a new tax year rather than editing an old one.
 *
 * England, Wales and Northern Ireland only. Scottish Income Tax bands and
 * rates differ (Capital Gains Tax and Class 4 NIC do not).
 *
 * Pure data: no imports.
 */

export interface UkPersonalTaxParams {
  taxYear: string
  effectiveFrom: string // ISO date, first day the rates apply
  checkedOn: string // ISO date the values were read from the sources below
  sources: readonly string[]
  /** Income Tax rate by band, % (England, Wales, NI). */
  incomeTax: { basic: number; higher: number; additional: number }
  /** Class 4 NIC, %: main rate (lower to upper profits limit) and upper rate. */
  class4Nic: { main: number; upper: number; lowerProfitsLimit: number; upperProfitsLimit: number }
  /** Residential property CGT rate by band, %. */
  cgtResidential: { basic: number; higher: number }
  /** CGT annual exempt amount for individuals, £. */
  cgtAnnualExemptAmount: number
}

export const UK_PERSONAL_TAX_2026_27: UkPersonalTaxParams = {
  taxYear: "2026-27",
  effectiveFrom: "2026-04-06",
  checkedOn: "2026-12-08",
  sources: [
    "https://www.gov.uk/income-tax-rates",
    "https://www.gov.uk/self-employed-national-insurance-rates",
    "https://www.gov.uk/capital-gains-tax/rates",
    "https://www.gov.uk/capital-gains-tax/allowances",
  ],
  incomeTax: { basic: 20, higher: 40, additional: 45 },
  class4Nic: { main: 6, upper: 2, lowerProfitsLimit: 12570, upperProfitsLimit: 50270 },
  cgtResidential: { basic: 18, higher: 24 },
  cgtAnnualExemptAmount: 3000,
}

/** The rates the calculator uses today. */
export const UK_PERSONAL_TAX = UK_PERSONAL_TAX_2026_27

/** HMRC guidance on whether buying and selling property is a trade. */
export const BADGES_OF_TRADE_URL =
  "https://www.gov.uk/hmrc-internal-manuals/business-income-manual/bim20205"
