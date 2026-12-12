/**
 * Deal Package PDF — brand constants.
 *
 * Kept separate from the web theme tokens: @react-pdf/renderer needs plain
 * hex values (no CSS variables). The values match the site's light theme
 * (app/globals.css, approved 9–10 Dec 2026): milky white paper, navy ink,
 * hairline borders, no filled cards, teal only on pills and rules.
 */

export const PDF_BRAND = {
  paper: "#fdfcf8", // every page: milky white
  ink: "#081430", // text, headings and the logo: navy
  teal: "#2ee9d9", // pills and short rules only
  tealText: "#04211f", // text on a teal pill
  accentInk: "#0b8f84", // teal that reads as text on paper
  border: "#e8e6e0", // hairline
  track: "#edede9", // empty bars, photo placeholder
  textDark: "#081430",
  textSecondary: "#5f5f5b",
  positive: "#15803d",
  negative: "#dc2626",
  warning: "#b45309",
} as const

export const PDF_PAGE = {
  size: "A4" as const,
  margin: 40,
}

export const COMPANY = {
  name: "Metusa Ltd",
  companyNo: "16700888",
  address: "9D Worrall Street, Salford, Manchester, M5 4TZ",
  email: "contact@metalyzi.co.uk",
  site: "metalyzi.co.uk",
} as const
