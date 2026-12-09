/**
 * ARV provenance for BRRRR and Flip (P1-11).
 *
 * The form's `arvBasis` records how the user says the ARV was set
 * (comparables / surveyor / agent / manual). This module collapses that
 * into the three states the results and score care about:
 *
 *   comparables — ARV came from sold comparables
 *   user        — the user entered it (surveyor, agent, manual)
 *   assumed     — no ARV, or a rule-of-thumb uplift the user accepted
 *                 via "Use estimate"
 *
 * When the ARV is assumed the engine still runs (Flip falls back to the
 * purchase price as before), but the results carry `arvBasis: "assumed"`,
 * the UI shows an amber badge and the score gets a critical flag. The
 * flag does not change the score.
 */
import type { InvestmentType, PropertyFormData } from "./types"

export type ArvBasisEffective = "user" | "comparables" | "assumed"

export const ARV_ASSUMED_BADGE = "ARV assumed — add comparables"
export const ARV_ASSUMED_FLAG = "ARV is an assumption"

const ARV_STRATEGIES: ReadonlySet<InvestmentType> = new Set<InvestmentType>(["brr", "flip"])

export function usesArv(strategy: InvestmentType | undefined): boolean {
  return !!strategy && ARV_STRATEGIES.has(strategy)
}

/** Effective ARV basis for BRRRR/Flip; undefined for other strategies. */
export function effectiveArvBasis(
  data: Pick<PropertyFormData, "arv" | "arvBasis" | "investmentType">,
): ArvBasisEffective | undefined {
  if (!usesArv(data.investmentType)) return undefined
  const arv = Number(data.arv)
  if (!(arv > 0) || data.arvBasis === "assumed") return "assumed"
  if (data.arvBasis === "comparables") return "comparables"
  return "user"
}
