import type { AnalysisResult, DesignDocument, DesignNode, DetectedComponent, PageMapping } from "@figma2web/design-schema";
import { slugify } from "@figma2web/design-schema";

function deviceOf(n: DesignNode): PageMapping["device"] {
  const w = n.width;
  if (w >= 1024) return "desktop";
  if (w >= 600) return "tablet";
  if (w > 0) return "mobile";
  return "unknown";
}
function isFrameLike(n: DesignNode): boolean {
  return ["FRAME", "COMPONENT", "SECTION"].includes(n.type) && n.width >= 280 && n.height >= 200;
}
function walk(n: DesignNode, fn: (n: DesignNode) => void) { fn(n); (n.children ?? []).forEach((c) => walk(c, fn)); }

export function analyzeDocument(doc: DesignDocument): AnalysisResult {
  const warnings: string[] = [];
  const mappings: PageMapping[] = [];
  const components: DetectedComponent[] = [];
  // Collect candidate frames per page
  const frames: { pageId: string; node: DesignNode }[] = [];
  doc.pages.forEach((p) => {
    const top = p.children.filter(isFrameLike);
    if (top.length) top.forEach((n) => frames.push({ pageId: p.id, node: n }));
    else if (p.children.length) p.children.forEach((n) => frames.push({ pageId: p.id, node: n }));
    else warnings.push(`Page "${p.name}" has no exportable frames`);
  });
  // Pair responsive variants by slugified base name
  const base = (name: string) => slugify(name.replace(/(desktop|mobile|tablet|web|ios|android)/gi, "").replace(/[-_]+/g, " ").trim()) || slugify(name);
  const groups = new Map<string, typeof frames>();
  frames.forEach((f) => { const k = base(f.node.name); if (!groups.has(k)) groups.set(k, []); groups.get(k)!.push(f); });
  let homeAssigned = false;
  const seenRoutes = new Set<string>();
  frames.forEach(({ pageId, node }) => {
    const device = deviceOf(node);
    const siblings = groups.get(base(node.name)) ?? [];
    const counterpart = siblings.find((s) => s.node.id !== node.id && deviceOf(s.node) !== device);
    let route = `/${slugify(node.name)}.html`;
    if (seenRoutes.has(route)) route = `/${slugify(node.name)}-${node.id.replace(/[^a-z0-9]/gi, "")}.html`;
    seenRoutes.add(route);
    const isHome = !homeAssigned && (device === "desktop" || device === "unknown");
    if (isHome) { route = "/"; homeAssigned = true; }
    mappings.push({ pageId, frameId: node.id, title: node.name, route, isHome, device, pairedWith: counterpart?.node.id, include: device !== "mobile" && device !== "tablet" ? true : false });
  });
  if (!homeAssigned && mappings.length) { mappings[0].isHome = true; mappings[0].route = "/"; mappings[0].include = true; }
  // Component detection heuristics (deterministic)
  const patterns: [RegExp, string][] = [
    [/header|navbar|nav|topbar/i, "header"], [/footer/i, "footer"], [/hero|banner/i, "hero"],
    [/button|btn|cta/i, "button"], [/card/i, "card"], [/form|input|signup|login/i, "form"],
    [/sidebar/i, "sidebar"], [/modal|dialog|popup/i, "modal"], [/menu/i, "navigation"],
  ];
  const seen = new Set<string>();
  frames.forEach(({ node }) => {
    walk(node, (n) => {
      if (seen.has(n.id)) return;
      for (const [re, kind] of patterns) {
        if (re.test(n.name)) { seen.add(n.id); components.push({ kind, nodeId: n.id, name: n.name, confidence: 0.8, reason: `Name matches /${re.source}/` }); break; }
      }
      if (n.type === "INSTANCE" || n.type === "COMPONENT") {
        if (!seen.has(n.id)) { seen.add(n.id); components.push({ kind: "component", nodeId: n.id, name: n.name, confidence: 0.95, reason: `Figma ${n.type}` }); }
      }
    });
  });
  // Shared nav/footer: components appearing on >=2 frames
  const counts = new Map<string, number>();
  frames.forEach(({ node }) => walk(node, (n) => { if (["header", "footer", "navigation"].includes(components.find((c) => c.nodeId === n.id)?.kind ?? "")) counts.set(n.id, (counts.get(n.id) ?? 0) + 1); }));
  const sharedNav = [...counts.entries()].filter(([, c]) => c >= 2).map(([id]) => id);
  const hasMobile = mappings.some((m) => m.device === "mobile");
  if (!hasMobile) warnings.push("No mobile frame detected — responsive behavior will be inferred from layout constraints");
  if (doc.unsupportedFeatures.length) warnings.push(`Unsupported features in source: ${doc.unsupportedFeatures.join(", ")}`);
  return { pages: mappings, components, sharedNav, sharedFooter: sharedNav, warnings };
}
export function detectLayout(n: DesignNode): string {
  if (n.layout?.mode === "HORIZONTAL") return "flex-row";
  if (n.layout?.mode === "VERTICAL") return "flex-column";
  const kids = n.children ?? [];
  if (kids.length >= 2) {
    const ys = kids.map((k) => k.y); const xs = kids.map((k) => k.x);
    if (new Set(ys).size === 1 && new Set(xs).size > 1) return "flex-row";
    if (new Set(xs).size === 1 && new Set(ys).size > 1) return "flex-column";
  }
  return "absolute";
}
