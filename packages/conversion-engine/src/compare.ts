// Visual comparison foundation.
// Compares two PNG buffers by decoding via raw pixel sampling is out of scope
// without an image library; this module provides the architecture + a
// deterministic byte/pixel-diff hook. Full screenshot capture requires a
// headless browser (Playwright) and is documented as a limitation.
export interface CompareResult { compared: boolean; meanAbsDiff?: number; note: string }
export function compareImages(_a: Buffer, _b: Buffer): CompareResult {
  return { compared: false, note: "Screenshot comparison requires headless-browser capture (Playwright) — foundation only in this release. See docs/visual-comparison.md" };
}
