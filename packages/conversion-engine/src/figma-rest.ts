import type { DesignDocument, DesignNode, Fill, NodeType } from "@figma2web/design-schema";
import { SCHEMA_VERSION } from "@figma2web/design-schema";

export function parseFigmaUrl(url: string): { fileKey: string; nodeId?: string } | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (!/(^|\.)figma\.com$/.test(u.hostname)) return null;
  const m = u.pathname.match(/\/(file|design|proto|board)\/([^/]+)/);
  if (!m) return null;
  const nodeId = u.searchParams.get("node-id") ?? undefined;
  return { fileKey: m[2], nodeId: nodeId ? nodeId.replace("-", ":") : undefined };
}
export function isValidFigmaUrl(url: string): boolean { return parseFigmaUrl(url) !== null; }

const TYPE_MAP: Record<string, NodeType> = {
  FRAME: "FRAME", GROUP: "GROUP", TEXT: "TEXT", RECTANGLE: "RECTANGLE", ELLIPSE: "ELLIPSE",
  LINE: "LINE", VECTOR: "VECTOR", BOOLEAN_OPERATION: "BOOLEAN_OPERATION", POLYGON: "POLYGON",
  STAR: "STAR", INSTANCE: "INSTANCE", COMPONENT: "COMPONENT", SECTION: "SECTION", SLICE: "SLICE",
};
function mapFill(f: any): Fill {
  if (f?.type === "SOLID") return { type: "SOLID", color: f.color, opacity: f.opacity };
  if (f?.type === "IMAGE") return { type: "IMAGE", imageRef: f.imageRef, scaleMode: f.scaleMode, opacity: f.opacity };
  if (f?.type === "GRADIENT_LINEAR" || f?.type === "GRADIENT_RADIAL" || f?.type === "GRADIENT_ANGULAR" || f?.type === "GRADIENT_DIAMOND")
    return { type: "GRADIENT", gradientStops: f.gradientStops, gradientTransform: f.gradientTransform, opacity: f.opacity };
  return { type: "UNKNOWN" };
}
export function restNodeToCanonical(n: any): DesignNode {
  const box = n.absoluteBoundingBox ?? { x: 0, y: 0, width: 0, height: 0 };
  const node: DesignNode = {
    id: String(n.id), name: String(n.name ?? "node"), type: TYPE_MAP[n.type] ?? "UNKNOWN",
    x: box.x ?? 0, y: box.y ?? 0, width: box.width ?? 0, height: box.height ?? 0,
    visible: n.visible !== false, opacity: n.opacity, rotation: n.rotation ?? 0,
    fills: (n.fills ?? []).map(mapFill),
    strokes: (n.strokes ?? []).map((s: any) => ({ color: s.color, weight: s.weight ?? 1 })),
    strokeWeight: n.strokeWeight, cornerRadius: n.cornerRadius, rectangleCornerRadii: n.rectangleCornerRadii,
    effects: (n.effects ?? []).map((e: any) => ({ type: e.type, color: e.color, offset: e.offset ?? { x: 0, y: 0 }, radius: e.radius ?? 0, spread: e.spread, visible: e.visible })),
    layout: n.layoutMode ? { mode: n.layoutMode, itemSpacing: n.itemSpacing, padding: { top: n.paddingTop ?? 0, right: n.paddingRight ?? 0, bottom: n.paddingBottom ?? 0, left: n.paddingLeft ?? 0 }, primaryAxisAlign: n.primaryAxisAlignItems, counterAxisAlign: n.counterAxisAlignItems } : undefined,
    children: (n.children ?? []).map(restNodeToCanonical),
    componentId: n.componentId, isComponent: n.type === "COMPONENT", isInstance: n.type === "INSTANCE",
  };
  if (n.type === "TEXT" && typeof n.characters === "string") {
    node.text = { characters: n.characters, style: { fontFamily: n.style?.fontFamily, fontWeight: n.style?.fontWeight, fontSize: n.style?.fontSize, lineHeight: n.style?.lineHeightPx, letterSpacing: n.style?.letterSpacing, textAlign: n.style?.textAlignHorizontal, color: n.fills?.find((f: any) => f.type === "SOLID")?.color } };
  }
  return node;
}
export function restFileToDocument(file: any, fileKey: string): DesignDocument {
  const pages = (file?.document?.children ?? []).map((p: any) => ({ id: String(p.id), name: String(p.name ?? "Page"), children: (p.children ?? []).map(restNodeToCanonical) }));
  const unsupported: string[] = [];
  const walk = (n: any) => { if (n.type === "BOOLEAN_OPERATION") unsupported.push("Boolean operations rendered as placeholders"); (n.children ?? []).forEach(walk); };
  (file?.document?.children ?? []).forEach(walk);
  return {
    schemaVersion: SCHEMA_VERSION,
    source: { kind: "figma-api", fileKey, documentName: file?.name },
    exportedAt: new Date().toISOString(),
    pages, assets: [], warnings: [], unsupportedFeatures: [...new Set(unsupported)],
  };
}
export class FigmaApiError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
export async function figmaFetch(path: string, token: string): Promise<any> {
  const res = await fetch(`https://api.figma.com/v1${path}`, { headers: { "X-Figma-Token": token } });
  if (res.status === 429) throw new FigmaApiError(429, "Figma API rate limit exceeded — retry shortly");
  if (res.status === 401 || res.status === 403) throw new FigmaApiError(res.status, "Figma authentication failed or file is private / lacks permission");
  if (res.status === 404) throw new FigmaApiError(404, "Figma file not found — check the URL and file access");
  if (!res.ok) throw new FigmaApiError(res.status, `Figma API error ${res.status}`);
  return res.json();
}
