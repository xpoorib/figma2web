import type { DesignAsset, DesignDocument } from "@figma2web/design-schema";
import { slugify } from "@figma2web/design-schema";
import { createHash } from "node:crypto";

export interface AssetPlan { asset: DesignAsset; outputPath: string; deduped: boolean }
export function planAssets(doc: DesignDocument): AssetPlan[] {
  const byHash = new Map<string, string>();
  const usedNames = new Map<string, number>();
  return doc.assets.map((a) => {
    const ext = (a.fileName.split(".").pop() ?? "bin").toLowerCase();
    const stem = slugify(a.fileName.replace(/\.[^.]+$/, "")) || "asset";
    let name = `${stem}.${ext}`;
    const count = usedNames.get(name) ?? 0;
    if (count > 0) name = `${stem}-${count + 1}.${ext}`;
    usedNames.set(`${stem}.${ext}`, count + 1);
    const dir = a.kind === "icon" || a.kind === "svg" ? "icons" : a.kind === "font" ? "fonts" : "images";
    const outputPath = `assets/${dir}/${name}`;
    const key = a.fileName + ":" + (a.size ?? 0);
    const deduped = byHash.has(key);
    if (!deduped) byHash.set(key, outputPath);
    return { asset: a, outputPath, deduped };
  });
}
export function contentHash(buf: Buffer): string { return createHash("sha256").update(buf).digest("hex").slice(0, 16); }
export function isSafeAssetPath(p: string): boolean {
  if (!p || p.includes("..") || p.includes("\\") || p.startsWith("/") || /^[a-zA-Z]:/.test(p)) return false;
  return true;
}
