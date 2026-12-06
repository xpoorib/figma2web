import { posix } from "node:path";
import type { ConversionReport } from "@figma2web/design-schema";
import type { GeneratedSite } from "./generator.js";

export function validateSite(site: GeneratedSite, opts: { requireHome: boolean }): ConversionReport["validation"] {
  const checks: ConversionReport["validation"]["checks"] = [];
  const htmlFiles = [...site.files.keys()].filter((k) => k.endsWith(".html"));
  checks.push({ name: "homepage-exists", passed: site.files.has("index.html"), detail: site.files.has("index.html") ? "index.html present" : "index.html missing" });
  checks.push({ name: "pages-generated", passed: htmlFiles.length > 0, detail: `${htmlFiles.length} HTML page(s)` });
  checks.push({ name: "css-present", passed: site.files.has("css/style.css") });
  checks.push({ name: "js-present", passed: site.files.has("js/main.js") });
  // Link + asset reference check
  const broken: string[] = [];
  const empty: string[] = [];
  for (const [name, content] of site.files) {
    if (!name.endsWith(".html") || typeof content !== "string") continue;
    if (content.replace(/<[^>]+>/g, "").trim().length < 20) empty.push(name);
    const refs = [...content.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]);
    for (const ref of refs) {
      if (/^(https?:|mailto:|tel:|data:)/.test(ref)) continue;
      const target = posix.normalize(posix.join(posix.dirname(name), ref));
      if (!site.files.has(target) && !target.startsWith("assets/")) broken.push(`${name} → ${ref}`);
      if (target.startsWith("assets/") && !site.files.has(target)) broken.push(`${name} → ${ref} (asset not in package)`);
    }
  }
  checks.push({ name: "internal-links", passed: broken.length === 0, detail: broken.length ? broken.join("; ") : "all internal references resolve" });
  checks.push({ name: "no-empty-pages", passed: empty.length === 0, detail: empty.length ? `empty: ${empty.join(", ")}` : "all pages have content" });
  checks.push({ name: "responsive-css", passed: site.files.has("css/responsive.css") });
  return { passed: checks.every((c) => c.passed), checks };
}
