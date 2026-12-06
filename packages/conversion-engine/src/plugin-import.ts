import type { DesignDocument } from "@figma2web/design-schema";
import { validateDocument, PLUGIN_EXPORT_VERSION } from "@figma2web/design-schema";

// Validates a plugin export package (already unzipped by the server).
// Expected layout: manifest.json, design.json, assets/...
export function importPluginExport(manifest: any, design: any): { doc: DesignDocument; errors: string[] } {
  const errors: string[] = [];
  if (!manifest || typeof manifest !== "object") errors.push("manifest.json missing or invalid");
  else {
    if (manifest.exportVersion !== PLUGIN_EXPORT_VERSION) errors.push(`Unsupported plugin export version "${manifest.exportVersion}" (expected ${PLUGIN_EXPORT_VERSION})`);
    if (!Array.isArray(manifest.exportedPageIds)) errors.push("manifest missing exportedPageIds");
  }
  const v = validateDocument(design);
  if (!v.ok) errors.push(...v.errors);
  if (errors.length) return { doc: design as DesignDocument, errors };
  const doc = design as DesignDocument;
  if (doc.source.kind !== "plugin-export") doc.source = { ...doc.source, kind: "plugin-export" };
  return { doc, errors: [] };
}
export function isRawFigFile(fileName: string): boolean { return /\.fig$/i.test(fileName); }
