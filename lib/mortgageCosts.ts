/**
 * Purchase-mortgage costs (P2-07): product/arrangement fee, broker fee,
 * lender valuation and lender legal fees.
 *
 * - The product fee is £ flat or % of the loan. If `feeAddedToLoan`, it is
 *   added to the mortgage (it raises the loan balance and the interest, but
 *   not day-one cash). Otherwise it is paid upfront.
 * - Broker, valuation and lender legal fees are always paid upfront.
 * - Default product fee is £999 flat when the input is unset (a common BTL
 *   product fee). Set it to 0 for a fee-free product.
 */
import type { PropertyFormData } from "./types"

export const DEFAULT_PRODUCT_FEE_GBP = 999

export type MortgageCostInputs = Pick<
  PropertyFormData,
  "productFee" | "productFeeType" | "feeAddedToLoan" | "brokerFee" | "valuationFee" | "lenderLegalFees"
>

export interface MortgageCosts {
  productFee: number
  productFeeAddedToLoan: boolean
  brokerFee: number
  valuationFee: number
  lenderLegalFees: number
  /** Paid on day one: adds to capital required. */
  upfront: number
  /** Added to the mortgage balance. */
  addedToLoan: number
  /** All mortgage costs, however paid. */
  total: number
}

const money = (n: unknown) => {
  const v = Number(n)
  return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0
}

export function mortgageCosts(input: MortgageCostInputs, baseLoan: number): MortgageCosts {
  const rawFee = input.productFee ?? DEFAULT_PRODUCT_FEE_GBP
  const productFee =
    input.productFeeType === "percent"
      ? Math.round(Math.max(baseLoan, 0) * (money(rawFee) / 100) * 100) / 100
      : money(rawFee)
  const added = input.feeAddedToLoan === true
  const brokerFee = money(input.brokerFee)
  const valuationFee = money(input.valuationFee)
  const lenderLegalFees = money(input.lenderLegalFees)
  const upfront = (added ? 0 : productFee) + brokerFee + valuationFee + lenderLegalFees
  const addedToLoan = added ? productFee : 0
  return {
    productFee,
    productFeeAddedToLoan: added,
    brokerFee,
    valuationFee,
    lenderLegalFees,
    upfront: Math.round(upfront * 100) / 100,
    addedToLoan,
    total: Math.round((upfront + addedToLoan) * 100) / 100,
  }
}
