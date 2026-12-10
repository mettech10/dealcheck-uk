// Test-only dependency (P3-11 PDF text extraction). The package ships no types.
declare module "pdf-parse/lib/pdf-parse.js" {
  function pdfParse(data: Buffer | Uint8Array): Promise<{ text: string; numpages: number }>
  export default pdfParse
}
