/**
 * Where the regional median came from, in plain words. The backend's
 * hard-coded regional table is an estimate, not measured local data, so it
 * is labelled as one.
 */
export function benchmarkSourceLabel(source: string | undefined): {
  label: string
  measured: boolean
} {
  const src = source ?? ""
  if (/government|land registry|voa/i.test(src)) {
    return { label: "Land Registry and VOA rent data", measured: true }
  }
  if (/national average/i.test(src)) {
    return { label: "National estimate, not local data", measured: false }
  }
  return { label: "Metalyzi regional estimate, not measured local data", measured: false }
}

