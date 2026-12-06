import type { DesignDocument, DesignNode, PageMapping } from "@figma2web/design-schema";
import { rgbaToCss, slugify } from "@figma2web/design-schema";
import { detectLayout } from "./analyzer.js";
import { planAssets } from "./assets.js";

export interface GeneratedSite { files: Map<string, string | Buffer>; warnings: string[] }
function esc(s: string): string { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
function findNode(n: DesignNode, id: string): DesignNode | null {
  if (n.id === id) return n;
  for (const c of n.children ?? []) { const f = findNode(c, id); if (f) return f; }
  return null;
}
function solidFill(n: DesignNode): string | undefined {
  const f = (n.fills ?? []).find((x) => x.type === "SOLID" && x.color);
  return f?.color ? rgbaToCss(f.color) : undefined;
}
function imageFill(n: DesignNode, assetByRef: Map<string, string>): string | undefined {
  const f = (n.fills ?? []).find((x) => x.type === "IMAGE");
  if (!f) return undefined;
  if (f.imageRef && assetByRef.has(f.imageRef)) return assetByRef.get(f.imageRef);
  return undefined;
}
function classFor(n: DesignNode): string { return `n-${slugify(n.name).slice(0, 24) || "node"}-${n.id.replace(/[^a-z0-9]/gi, "").slice(0, 8)}`; }

export function generateSite(doc: DesignDocument, mappings: PageMapping[], opts: { inferredResponsive: boolean } = { inferredResponsive: true }): GeneratedSite {
  const warnings: string[] = [];
  const files = new Map<string, string | Buffer>();
  const plans = planAssets(doc);
  const assetByRef = new Map<string, string>();
  const assetByNode = new Map<string, string>();
  plans.forEach((p) => { assetByRef.set(p.asset.id, p.outputPath); if (p.asset.nodeId) assetByNode.set(p.asset.nodeId, p.outputPath); });
  const included = mappings.filter((m) => m.include);
  const routeToFile = (r: string) => (r === "/" ? "index.html" : r.replace(/^\//, ""));
  const navLinks = included.map((m) => `<a href="${m.route === "/" ? "index.html" : m.route.replace(/^\//, "")}">${esc(m.title)}</a>`).join("\n        ");

  const renderNode = (n: DesignNode, depth: number, parent: DesignNode | null): string => {
    if (n.visible === false) return "";
    const cls = classFor(n);
    const img = imageFill(n, assetByRef) ?? assetByNode.get(n.id);
    const bg = solidFill(n);
    if ((n.fills ?? []).some(f => f.type === "IMAGE") && !img) warnings.push(`Missing image fill on "${n.name}"`);
    if ((n.fills ?? []).some(f => f.type === "GRADIENT" || f.type === "UNKNOWN")) warnings.push(`Unsupported fill on "${n.name}"`);
    const kids = n.children ?? [];
    const layout = detectLayout(n);
    const style: string[] = [];
    if (parent && detectLayout(parent) === "absolute") {
      style.push(`position:absolute;left:${Math.round(n.x - parent.x)}px;top:${Math.round(n.y - parent.y)}px`);
    }
    if (n.width) style.push(`width:${Math.round(n.width)}px`);
    if (n.height) style.push(`height:${Math.round(n.height)}px`);
    if (bg && !img) style.push(`background:${bg}`);
    if (n.cornerRadius) style.push(`border-radius:${Math.round(n.cornerRadius)}px`);
    if (n.strokes?.length && n.strokeWeight) style.push(`border:${Math.round(n.strokeWeight)}px solid ${rgbaToCss(n.strokes[0].color)}`);
    if (n.effects?.length) {
      const sh = n.effects.filter((e) => e.type === "DROP_SHADOW" && e.visible !== false).map((e) => `${Math.round(e.offset.x)}px ${Math.round(e.offset.y)}px ${Math.round(e.radius)}px ${rgbaToCss(e.color)}`).join(", ");
      if (sh) style.push(`box-shadow:${sh}`);
    }
    if (n.opacity !== undefined && n.opacity < 1) style.push(`opacity:${n.opacity}`);
    if (layout === "flex-row") style.push("display:flex;flex-direction:row");
    if (layout === "flex-column") style.push("display:flex;flex-direction:column");
    if (n.layout?.itemSpacing) style.push(`gap:${Math.round(n.layout.itemSpacing)}px`);
    if (n.layout?.padding) { const p = n.layout.padding; style.push(`padding:${Math.round(p.top)}px ${Math.round(p.right)}px ${Math.round(p.bottom)}px ${Math.round(p.left)}px`); }
    const styleAttr = style.length ? ` style="${esc(style.join(";"))}"` : "";
    const pad = "  ".repeat(depth);
    if (n.type === "TEXT" && n.text) {
      const t = n.text.style;
      const ts: string[] = [];
      if (t.fontFamily) ts.push(`font-family:'${t.fontFamily.replace(/[^a-zA-Z0-9 _-]/g, '')}',sans-serif`);
      if (t.fontSize) ts.push(`font-size:${Math.round(t.fontSize)}px`);
      if (t.fontWeight) ts.push(`font-weight:${t.fontWeight}`);
      if (t.color) ts.push(`color:${rgbaToCss(t.color)}`);
      if (t.textAlign) ts.push(`text-align:${t.textAlign.toLowerCase()}`);
      if (t.lineHeight) ts.push(`line-height:${t.lineHeight}`);
      if (t.letterSpacing) ts.push(`letter-spacing:${t.letterSpacing}px`);
      const tag = (t.fontSize ?? 16) >= 32 ? "h1" : (t.fontSize ?? 16) >= 24 ? "h2" : (t.fontSize ?? 16) >= 18 ? "h3" : "p";
      return `${pad}<${tag} class="${cls}"${ts.length ? ` style="${esc(ts.join(";"))}"` : ""}>${esc(n.text.characters)}</${tag}>`;
    }
    if (img && (n.type === "RECTANGLE" || n.type === "FRAME" || n.type === "ELLIPSE" || kids.length === 0)) {
      return `${pad}<img class="${cls}" src="${img}" alt="${esc(n.name)}"${styleAttr} loading="lazy">`;
    }
    if (["VECTOR", "BOOLEAN_OPERATION", "POLYGON", "STAR", "LINE"].includes(n.type)) {
      warnings.push(`Vector node "${n.name}" rendered as placeholder div (SVG export not available)`);
      return `${pad}<div class="${cls} vector-placeholder" data-node="${esc(n.id)}"${styleAttr} aria-label="${esc(n.name)}"></div>`;
    }
    const tag = n.type === "INSTANCE" || n.type === "COMPONENT" ? "section" : "div";
    const inner = kids.map((c) => renderNode(c, depth + 1, n)).filter(Boolean).join("\n");
    if (!inner && !img) return `${pad}<${tag} class="${cls}"${styleAttr}></${tag}>`;
    return `${pad}<${tag} class="${cls}" data-node-id="${esc(n.id)}"${styleAttr}>\n${inner}\n${pad}</${tag}>`;
  };

  const cssRules = new Set<string>();
  const collectCss = (n: DesignNode) => {
    const bg = solidFill(n);
    if (bg) cssRules.add(`.${classFor(n)}{background:${bg}}`);
    (n.children ?? []).forEach(collectCss);
  };

  for (const m of included) {
    const page = doc.pages.find((p) => p.id === m.pageId);
    let frame: DesignNode | null = null;
    if (page) for (const c of page.children) { frame = findNode(c, m.frameId); if (frame) break; }
    if (!frame) { warnings.push(`Frame "${m.title}" not found — page skipped`); continue; }
    collectCss(frame);
    const prefix = "../".repeat((routeToFile(m.route).split("/").length - 1));
    const body = renderNode(frame, 2, null).replace(/src="assets\//g, `src="${prefix}assets/`);
    const pageNav = included.map(p => `<a href="${prefix}${routeToFile(p.route)}">${esc(p.title)}</a>`).join("\n        ");
    const html = `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>${esc(m.title)}</title>\n  <link rel="stylesheet" href="${prefix}css/style.css">\n  <link rel="stylesheet" href="${prefix}css/responsive.css">\n</head>\n<body>\n  <header class="site-header"><nav>${pageNav}</nav></header>\n  <main>\n${body}\n  </main>\n  <script src="${prefix}js/main.js"></script>\n</body>\n</html>\n`;
    files.set(routeToFile(m.route), html);
  }
  const baseCss = `/* Generated by Figma2Web from "${esc(doc.source.documentName ?? "design")}" */\n*{box-sizing:border-box;margin:0;padding:0}\nbody{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#111;line-height:1.5}\n.site-header{padding:16px 24px;border-bottom:1px solid #e5e7eb}\n.site-header nav{display:flex;gap:16px;flex-wrap:wrap}\n.site-header a{color:#2563eb;text-decoration:none}\n.site-header a:hover{text-decoration:underline}\nmain{max-width:1440px;margin:0 auto;padding:24px}\nimg{max-width:100%;height:auto;display:block}\n.vector-placeholder{background:#e5e7eb;min-height:24px}\n${[...cssRules].join("\n")}\n`;
  const responsiveCss = `/* Responsive — ${opts.inferredResponsive ? "inferred from layout constraints (no mobile frame supplied)" : "baseline only; supplied responsive frames are not yet applied"} */\n@media (max-width:1024px){main{padding:16px}}\n@media (max-width:768px){.site-header nav{flex-direction:column;gap:8px}main{padding:12px}}\n@media (max-width:390px){body{font-size:15px}}\n`;
  files.set("css/style.css", baseCss);
  files.set("css/responsive.css", responsiveCss);
  files.set("js/main.js", `// Figma2Web generated site — vanilla JS, no framework required.\ndocument.addEventListener("DOMContentLoaded", () => {\n  document.querySelectorAll("a[href$='.html']").forEach((a) => a.addEventListener("click", () => {}));\n});\n`);
  files.set("README.md", `# Generated website\n\nGenerated by Figma2Web from "${doc.source.documentName ?? "design"}".\n\nOpen \`index.html\` in a browser or serve this folder with any static server.\nNo build step or framework required.\n\nPages:\n${included.map((m) => `- ${m.title} → ${m.route}`).join("\n")}\n`);
  return { files, warnings };
}
