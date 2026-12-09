import { z } from "zod"

/** Blank number inputs mean "use the default", not 0. */
const blankToUndefined = (v: unknown) =>
  v === "" || v === null || (typeof v === "number" && Number.isNaN(v)) ? undefined : v
const optionalNumber = (n: z.ZodNumber) => z.preprocess(blankToUndefined, n.optional())

export const propertyFormSchema = z.object({
  address: z.string().min(1, "Address is required"),
  postcode: z.string().min(1, "Postcode is required"),
  purchasePrice: z.coerce.number().min(0),
  propertyType: z.enum(["house", "flat", "commercial"]),
  propertyTypeDetail: z.enum([
    "terraced", "semi-detached", "detached", "end-of-terrace",
    "flat-apartment", "bungalow", "maisonette", "other",
  ]).optional(),
  tenureType: z.enum(["freehold", "leasehold"]).optional(),
  leaseYears: z.coerce.number().min(1).max(999).optional(),
  investmentType: z.enum(["btl", "brr", "hmo", "flip", "r2sa", "development"]),
  sqft: z.coerce.number().min(0).optional(),
  bedrooms: z.coerce.number().min(0).max(20),
  condition: z.enum(["excellent", "good", "cosmetic", "full-refurb", "structural"]),
  buyerType: z.enum(["first-time", "standard", "additional"]),
  nation: z.enum(["england", "scotland", "wales"]).optional(),
  ukResident: z.boolean().optional(),
  purchaser: z.enum(["individual", "company"]).optional(),
  mortgageFixYears: z.union([z.literal(2), z.literal(5), z.literal("variable")]).optional(),
  lenderBorrowerType: z.enum(["basic_rate", "higher_additional", "limited_company"]).optional(),
  refurbishmentBudget: z.coerce.number().min(0),
  legalFees: z.coerce.number().min(0),
  surveyCosts: z.coerce.number().min(0),
  purchaseType: z.enum(["mortgage", "bridging-loan", "cash"]),
  depositPercentage: z.coerce.number().min(0).max(100),
  interestRate: z.coerce.number().min(0).max(20),
  mortgageTerm: z.coerce.number().min(1).max(40),
  // Bridging loan fields
  bridgingLTV: z.coerce.number().min(0).max(100).optional(),
  bridgingMonthlyRate: z.coerce.number().min(0).max(5).optional(),
  bridgingTermMonths: z.coerce.number().min(1).max(36).optional(),
  bridgingArrangementFee: z.coerce.number().min(0).max(5).optional(),
  bridgingExitFee: z.coerce.number().min(0).max(5).optional(),
  bridgingInterestTreatment: z.enum(["rolled-up", "retained"]).optional(),
  // BRR / Flip
  arv: z.coerce.number().min(0).optional(),
  arvBasis: z.enum(["comparables", "surveyor", "agent", "manual", "assumed"]).optional(),
  brrrExitStrategy: z.enum(["btl", "hmo", "sa"]).optional(),
  // BRRRR refurb extras
  refurbContingencyPercent: z.coerce.number().min(0).max(50).optional(),
  refurbHoldingMonths: z.coerce.number().min(0).max(24).optional(),
  refurbHoldingCostPerMonth: z.coerce.number().min(0).optional(),
  // BRRRR refinance fields (separate from initial mortgage)
  refinanceLTV: z.coerce.number().min(0).max(100).optional(),
  refinanceRate: z.coerce.number().min(0).max(20).optional(),
  refinanceFixYears: z.union([z.literal(2), z.literal(5), z.literal("variable")]).optional(),
  refinanceTermYears: z.coerce.number().min(1).max(40).optional(),
  refinanceArrangementFeePercent: z.coerce.number().min(0).max(5).optional(),
  refinanceValuationFee: z.coerce.number().min(0).optional(),
  // ── Flip-specific ──────────────────────────────────────────────
  // Refurb line items — summed into refurbishmentBudget when builder is used.
  refurbKitchen: z.coerce.number().min(0).optional(),
  refurbBathroom: z.coerce.number().min(0).optional(),
  refurbFlooring: z.coerce.number().min(0).optional(),
  refurbDecoration: z.coerce.number().min(0).optional(),
  refurbElectrical: z.coerce.number().min(0).optional(),
  refurbPlumbing: z.coerce.number().min(0).optional(),
  refurbExterior: z.coerce.number().min(0).optional(),
  refurbStructural: z.coerce.number().min(0).optional(),
  // Flip holding during works + marketing.
  flipHoldingMonths: z.coerce.number().min(0).max(36).optional(),
  flipCouncilTaxMonthly: z.coerce.number().min(0).optional(),
  flipInsuranceMonthly: z.coerce.number().min(0).optional(),
  flipUtilitiesMonthly: z.coerce.number().min(0).optional(),
  flipServiceChargeMonthly: z.coerce.number().min(0).optional(),
  // Flip exit strategy.
  flipAgentFeePercent: z.coerce.number().min(0).max(10).optional(),
  flipSaleLegalFees: z.coerce.number().min(0).optional(),
  flipMarketingCosts: z.coerce.number().min(0).optional(),
  flipSaleMonths: z.coerce.number().min(0).max(24).optional(),
  // Flip tax.
  flipOwnershipStructure: z.enum(["individual", "limited-company"]).optional(),
  flipTaxBand: z.enum(["basic", "higher", "additional"]).optional(),
  flipTaxTreatment: z.enum(["trading", "investment"]).optional(),
  flipCGTAllowanceRemaining: z.coerce.number().min(0).max(3000).optional(),
  flipCorporationTaxRate: z.coerce.number().min(0).max(40).optional(),
  flipOtherGainsThisYear: z.coerce.number().min(0).optional(),
  // HMO
  roomCount: z.coerce.number().min(0).max(20).optional(),
  avgRoomRate: z.coerce.number().min(0).optional(),
  hmoLicenceCost: z.coerce.number().min(0).optional(),
  hmoLicenceTermYears: z.coerce.number().min(1).max(10).optional(),
  hmoRoomVoidWeeks: z.coerce.number().min(0).max(52).optional(),
  // SA / R2SA
  saMonthlySARevenue: z.coerce.number().min(0).optional(),
  saSetupCosts: z.coerce.number().min(0).optional(),
  saOwnershipType: z.enum(["own", "rent-to-sa"]).optional(),
  saNightlyRate: z.coerce.number().min(0).optional(),
  saOccupancyRate: z.coerce.number().min(0).max(100).optional(),
  saPlatformFeePercent: z.coerce.number().min(0).max(100).optional(),
  saCleaningCostPerStay: z.coerce.number().min(0).optional(),
  saAvgStaysPerMonth: z.coerce.number().min(0).max(60).optional(),
  saAvgStayLengthNights: z.coerce.number().min(1).optional(),
  saMonthlyLease: z.coerce.number().min(0).optional(),
  saUtilitiesMonthly: z.coerce.number().min(0).optional(),
  saInsuranceAnnual: z.coerce.number().min(0).optional(),
  saManagementFeePercent: z.coerce.number().min(0).max(100).optional(),
  saMaintenancePercent: z.coerce.number().min(0).max(100).optional(),
  // ── Property Development ──────────────────────────────────────
  devSiteType: z.enum([
    "greenfield", "brownfield", "existing-building",
    "demolition-and-build", "land-only",
  ]).optional(),
  devSiteAreaM2: z.coerce.number().min(0).optional(),
  devPlanningStatus: z.enum([
    "no-planning", "pre-application", "outline",
    "full-planning", "permitted-development", "lapsed",
  ]).optional(),
  devPlanningRef: z.string().optional(),
  devUnitMix: z.array(z.object({
    unitType: z.enum([
      "studio", "1-bed-flat", "2-bed-flat", "3-bed-flat",
      "1-bed-house", "2-bed-house", "3-bed-house",
      "4-bed-house", "5-bed-house", "commercial", "other",
    ]),
    numberOfUnits: z.coerce.number().min(0).max(500),
    avgSizeM2: z.coerce.number().min(0).max(10000),
    salePricePerUnit: z.coerce.number().min(0),
    rentalValuePerUnit: z.coerce.number().min(0).optional(),
  })).optional(),
  sdltRateType: z.enum(["residential", "non-residential", "mixed-use"]).optional(),
  devConstructionType: z.enum([
    "new-build-traditional", "new-build-timber-frame", "new-build-modular",
    "conversion", "extension", "refurbishment",
  ]).optional(),
  devBuildCostPerM2: z.coerce.number().min(0).optional(),
  devAbnormals: z.coerce.number().min(0).optional(),
  devContingencyPercent: z.coerce.number().min(0).max(50).optional(),
  devArchitectPercent: z.coerce.number().min(0).max(20).optional(),
  devStructuralEngineerPercent: z.coerce.number().min(0).max(10).optional(),
  devQsPercent: z.coerce.number().min(0).max(10).optional(),
  devProjectManagerPercent: z.coerce.number().min(0).max(10).optional(),
  devPlanningConsultantFixed: z.coerce.number().min(0).optional(),
  devBuildingControlFixed: z.coerce.number().min(0).optional(),
  devWarrantyPercent: z.coerce.number().min(0).max(5).optional(),
  devSapEpcCostPerUnit: z.coerce.number().min(0).optional(),
  devPartyWallCost: z.coerce.number().min(0).optional(),
  devCILRatePerM2: z.coerce.number().min(0).optional(),
  devS106PerUnit: z.coerce.number().min(0).optional(),
  devAffordableHousingPercent: z.coerce.number().min(0).max(100).optional(),
  devBuildingRegsFixed: z.coerce.number().min(0).optional(),
  devPlanningAppFee: z.coerce.number().min(0).optional(),
  devFinanceLTC: z.coerce.number().min(0).max(100).optional(),
  devFinanceDay1Percent: z.coerce.number().min(0).max(100).optional(),
  devFinanceRate: z.coerce.number().min(0).max(20).optional(),
  devFinanceArrangementFeePercent: z.coerce.number().min(0).max(10).optional(),
  devFinanceMonitoringFeeMonthly: z.coerce.number().min(0).optional(),
  devFinanceTermMonths: z.coerce.number().min(1).max(60).optional(),
  devFinanceExitFeePercent: z.coerce.number().min(0).max(10).optional(),
  devFinanceRolledUp: z.boolean().optional(),
  devLenderValuationFee: z.coerce.number().min(0).optional(),
  devExitStrategy: z.enum(["sell-all", "hold-and-refinance", "hybrid"]).optional(),
  devSalesAgentPercent: z.coerce.number().min(0).max(10).optional(),
  devSalesLegalPerUnit: z.coerce.number().min(0).optional(),
  devMarketingCostsFixed: z.coerce.number().min(0).optional(),
  devMarketingPerUnit: z.coerce.number().min(0).optional(),
  devShowHomeCost: z.coerce.number().min(0).optional(),
  devSalesPeriodMonths: z.coerce.number().min(0).max(60).optional(),
  devAbsorptionRatePerMonth: z.coerce.number().min(0).max(50).optional(),
  devVATApplicable: z.boolean().optional(),
  capitalGrowthRate: z.coerce.number().min(0).max(30).optional(),
  projectionYears: optionalNumber(z.coerce.number().int().min(1).max(25)),
  rateAfterFix: optionalNumber(z.coerce.number().min(0).max(20)),
  sellAtEnd: z.boolean().optional(),
  saleCostsPct: optionalNumber(z.coerce.number().min(0).max(10)),
  saleFixedCosts: optionalNumber(z.coerce.number().min(0)),
  mortgageType: z.enum(["repayment", "interest-only"]),
  monthlyRent: z.coerce.number().min(0),
  annualRentIncrease: z.coerce.number().min(0).max(20),
  annualCostGrowth: z.coerce.number().min(0).max(20).optional(),
  voidWeeks: z.coerce.number().min(0).max(52),
  managementFeePercent: z.coerce.number().min(0).max(100),
  insurance: z.coerce.number().min(0),
  maintenance: z.coerce.number().min(0),
  maintenancePercent: z.coerce.number().min(0).max(100),
  groundRent: z.coerce.number().min(0),
  bills: z.coerce.number().min(0),
}).superRefine((data, ctx) => {
  // BRRRR requires a positive ARV — without it, every BRRRR-specific
  // metric (refinance amount, capital recycled, equity gained) evaluates
  // to zero and the results page shows blank tiles. Was the root cause
  // of the "every BRRRR metric shows 0" report.
  if (data.investmentType === "brr" && (!data.arv || data.arv <= 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "BRRRR analyses need an After-Repair Value (ARV) > 0",
      path: ["arv"],
    })
  }
  // Flip also needs ARV to compute exit profit / 70% rule.
  if (data.investmentType === "flip" && (!data.arv || data.arv <= 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Flip analyses need an After-Repair Value (ARV) > 0",
      path: ["arv"],
    })
  }
})
