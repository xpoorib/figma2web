// Canonical design schema — the single internal representation shared by
// the Figma plugin importer and the Figma REST API adapter.
// Versioned: bump SCHEMA_VERSION on breaking changes.
export const SCHEMA_VERSION = "1.0.0";
export const PLUGIN_EXPORT_VERSION = "1.0.0";

export type NodeType =
  | "FRAME" | "GROUP" | "TEXT" | "RECTANGLE" | "ELLIPSE" | "LINE"
  | "VECTOR" | "BOOLEAN_OPERATION" | "POLYGON" | "STAR" | "INSTANCE"
  | "COMPONENT" | "SECTION" | "SLICE" | "UNKNOWN";

export interface RGBA { r: number; g: number; b: number; a: number }
export interface Fill {
  type: "SOLID" | "IMAGE" | "GRADIENT" | "PATTERN" | "UNKNOWN";
  color?: RGBA; imageRef?: string; assetPath?: string; opacity?: number;
  gradientStops?: { color: RGBA; position: number }[];
  gradientTransform?: number[][];
  scaleMode?: string;
}
export interface Stroke { color: RGBA; weight: number; align?: string; opacity?: number }
export interface Shadow { type: "DROP_SHADOW" | "INNER_SHADOW"; color: RGBA; offset: { x: number; y: number }; radius: number; spread?: number; visible?: boolean }
export interface TextStyle {
  fontFamily?: string; fontWeight?: number; fontSize?: number;
  lineHeight?: number; letterSpacing?: number; textAlign?: string;
  textCase?: string; textDecoration?: string; color?: RGBA;
}
export interface Layout {
  mode: "NONE" | "HORIZONTAL" | "VERTICAL";
  wrap?: string; itemSpacing?: number; padding?: { top: number; right: number; bottom: number; left: number };
  primaryAxisAlign?: string; counterAxisAlign?: string;
  constraints?: { horizontal?: string; vertical?: string };
}
export interface DesignNode {
  id: string; name: string; type: NodeType;
  x: number; y: number; width: number; height: number;
  visible?: boolean; opacity?: number; rotation?: number;
  fills?: Fill[]; strokes?: Stroke[]; strokeWeight?: number;
  cornerRadius?: number; rectangleCornerRadii?: number[];
  effects?: Shadow[]; layout?: Layout;
  text?: { characters: string; style: TextStyle };
  children?: DesignNode[];
  componentId?: string; isComponent?: boolean; isInstance?: boolean;
  exportSettings?: { format: string }[];
  absoluteBoundingBox?: { x: number; y: number; width: number; height: number };
  pluginData?: Record<string, string>;
}
export interface DesignPage { id: string; name: string; children: DesignNode[] }
export interface DesignAsset {
  id: string; kind: "image" | "icon" | "font" | "svg" | "other";
  fileName: string; path: string; mimeType?: string; nodeId?: string; size?: number;
}
export interface DesignDocument {
  schemaVersion: string;
  source: { kind: "plugin-export" | "figma-api"; fileKey?: string; fileName?: string; documentName?: string };
  exportedAt: string;
  pages: DesignPage[];
  assets: DesignAsset[];
  components?: { id: string; name: string; nodeId: string }[];
  variables?: { id: string; name: string; value: unknown }[];
  styles?: { id: string; name: string; type: string }[];
  warnings: string[];
  unsupportedFeatures: string[];
}

export interface PageMapping {
  pageId: string; frameId: string; title: string; route: string; // e.g. "/" or "/about.html"
  isHome: boolean; device: "desktop" | "tablet" | "mobile" | "unknown";
  pairedWith?: string; // frameId of responsive counterpart
  include: boolean;
}
export interface DetectedComponent { kind: string; nodeId: string; name: string; confidence: number; reason: string }
export interface AnalysisResult {
  pages: PageMapping[]; components: DetectedComponent[];
  sharedNav: string[]; sharedFooter: string[];
  warnings: string[];
}
export interface ConversionReport {
  status: "success" | "partial" | "failed";
  pagesGenerated: number; assetsExported: number;
  warnings: string[]; errors: string[];
  generatedAt: string; durationMs: number;
  responsiveInferred: boolean; aiUsed: boolean;
  validation: { passed: boolean; checks: { name: string; passed: boolean; detail?: string }[] };
}

export function rgbaToCss(c?: RGBA): string {
  if (!c) return "transparent";
  const r = Math.round(Math.min(1, Math.max(0, c.r)) * 255);
  const g = Math.round(Math.min(1, Math.max(0, c.g)) * 255);
  const b = Math.round(Math.min(1, Math.max(0, c.b)) * 255);
  const a = c.a === undefined ? 1 : Math.min(1, Math.max(0, c.a));
  return a >= 0.999 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}
export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "page";
}
export function isValidRoute(route: string): boolean {
  if (!route.startsWith("/")) return false;
  if (route.includes("..") || route.includes("\\")) return false;
  return /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.html$/i.test(route) || route === "/";
}
export function validateDocument(doc: unknown): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!doc || typeof doc !== "object") return { ok: false, errors: ["Document is not an object"] };
  const d = doc as any;
  if (d.schemaVersion !== SCHEMA_VERSION) errors.push("Unsupported or missing schemaVersion");
  if (!d.source || !["plugin-export", "figma-api"].includes(d.source.kind)) errors.push("Invalid source");
  if (!Array.isArray(d.pages)) errors.push("Missing pages array");
  if (!Array.isArray(d.assets)) errors.push("Missing assets array");
  if (!Array.isArray(d.warnings) || !Array.isArray(d.unsupportedFeatures)) errors.push("Missing warnings or unsupportedFeatures array");
  for (const a of Array.isArray(d.assets) ? d.assets : []) {
    if (!a || typeof a.id !== "string" || typeof a.fileName !== "string" || typeof a.path !== "string" || !/^assets\/(?:images|icons|fonts)\/[a-zA-Z0-9_.-]+$/.test(a.path) || a.path.includes("..")) errors.push("Invalid asset metadata or path");
  }
  const pending: {node:any, depth:number}[] = [];
  for (const p of Array.isArray(d.pages) ? d.pages : []) {
    if (!p || typeof p.id !== "string" || typeof p.name !== "string" || !Array.isArray(p.children)) { errors.push("Invalid page"); continue; }
    p.children.forEach((node:any) => pending.push({node, depth:0}));
  }
  let count=0;
  while (pending.length) {
    const {node:n,depth}=pending.pop()!;
    if (++count > 50000 || depth > 100) { errors.push("Design exceeds node or nesting limit"); break; }
    if (!n || typeof n.id !== "string" || typeof n.name !== "string" || typeof n.type !== "string" || ![n.x,n.y,n.width,n.height].every((x:unknown)=>typeof x === "number" && Number.isFinite(x))) { errors.push("Invalid node or dimensions"); continue; }
    if (n.children !== undefined && !Array.isArray(n.children)) { errors.push(`Invalid children for ${n.id}`); continue; }
    if (n.children) n.children.forEach((node:any)=>pending.push({node,depth:depth+1}));
    if (n.fills !== undefined && !Array.isArray(n.fills)) errors.push(`Invalid fills for ${n.id}`);
    if (n.text !== undefined && (typeof n.text?.characters !== "string" || !n.text?.style || typeof n.text.style !== "object")) errors.push(`Invalid text for ${n.id}`);
  }
  return { ok: errors.length === 0, errors };
}
export function validateMappings(mappings: PageMapping[]): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!Array.isArray(mappings) || mappings.some(m => !m || typeof m.route !== "string" || typeof m.title !== "string" || typeof m.frameId !== "string" || typeof m.pageId !== "string" || typeof m.include !== "boolean" || typeof m.isHome !== "boolean")) return {ok:false, errors:["Invalid mapping data"]};
  const included = mappings.filter((m) => m.include);
  if (included.length === 0) errors.push("No pages selected for export");
  const routes = new Map<string, number>();
  included.forEach((m) => {
    if (!isValidRoute(m.route)) errors.push(`Invalid route "${m.route}" for ${m.title}`);
    routes.set(m.route.toLowerCase(), (routes.get(m.route.toLowerCase()) ?? 0) + 1);
  });
  routes.forEach((n, r) => { if (n > 1) errors.push(`Duplicate route: ${r}`); });
  if (included.filter((m) => m.isHome).length !== 1) errors.push("Exactly one page must be marked as homepage");
  if (included.some(m => m.isHome !== (m.route === "/"))) errors.push("The homepage must use /, and only the homepage may use /");
  return { ok: errors.length === 0, errors };
}
