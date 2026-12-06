import { Router } from "express";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import JSZip from "jszip";
import multer from "multer";
import type { Db } from "../database/db.js";
import { getSetting, setSetting } from "../database/db.js";
import { Storage, isSafeZipEntry } from "../storage/store.js";
import { figmaAuthUrl, exchangeCode, refreshToken } from "../auth/figma-oauth.js";
import {
  analyzeDocument, generateSite, validateSite, planAssets, parseFigmaUrl,
  restFileToDocument, figmaFetch, FigmaApiError, importPluginExport, isRawFigFile,
  aiEnabled, aiSuggestComponentName,
} from "@figma2web/conversion-engine";
import { validateDocument, validateMappings, type ConversionReport, type DesignDocument, type PageMapping } from "@figma2web/design-schema";

interface Ctx { db: Db; storage: Storage; env: NodeJS.ProcessEnv; tmpDir: string }
const now = () => new Date().toISOString();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * 1024 * 1024, files: 1 } });

export function buildRouter(ctx: Ctx): Router {
  const r = Router();
  const { db, storage, env } = ctx;
  r.param("id", (req, res, next, id) => {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return res.status(400).json({error:"Invalid project ID"});
    next();
  });

  r.get("/health", (_req, res) => res.json({ ok: true, service: "figma2web-server" }));

  // ---- Dashboard stats (real data only) ----
  r.get("/stats", (_req, res) => {
    const projects = (db.prepare("SELECT COUNT(*) c FROM projects").get() as any).c as number;
    const conv = db.prepare("SELECT status, COUNT(*) c FROM conversions GROUP BY status").all() as any[];
    const byStatus = Object.fromEntries(conv.map((x) => [x.status, x.c]));
    const recent = db.prepare("SELECT * FROM conversions ORDER BY created_at DESC LIMIT 10").all() as any[];
    const token = db.prepare("SELECT expires_at FROM figma_tokens WHERE id=1").get() as any;
    res.json({ projects, conversions: byStatus, recent, figmaConnected: Boolean(token), figmaExpiresAt: token?.expires_at ?? null });
  });

  // ---- Projects ----
  r.get("/projects", (_req, res) => res.json(db.prepare("SELECT * FROM projects ORDER BY created_at DESC").all()));
  r.post("/projects", (req, res) => {
    const { name, sourceKind, sourceRef } = req.body ?? {};
    if (!name || typeof name !== "string") return res.status(400).json({ error: "Project name is required" });
    const id = randomUUID();
    db.prepare("INSERT INTO projects(id,name,status,source_kind,source_ref,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
      .run(id, name, "created", sourceKind ?? "upload", sourceRef ?? null, now(), now());
    res.status(201).json(db.prepare("SELECT * FROM projects WHERE id=?").get(id));
  });
  r.patch("/projects/:id", (req, res) => {
    const { name } = req.body ?? {};
    if (!name) return res.status(400).json({ error: "name required" });
    db.prepare("UPDATE projects SET name=?, updated_at=? WHERE id=?").run(name, now(), req.params.id);
    res.json(db.prepare("SELECT * FROM projects WHERE id=?").get(req.params.id));
  });
  r.delete("/projects/:id", (req, res) => {
    db.prepare("DELETE FROM conversions WHERE project_id=?").run(req.params.id);
    db.prepare("DELETE FROM projects WHERE id=?").run(req.params.id);
    storage.remove(`projects/${req.params.id}`);
    res.json({ ok: true });
  });
  r.get("/projects/:id/conversions", (req, res) => res.json(db.prepare("SELECT * FROM conversions WHERE project_id=? ORDER BY created_at DESC").all(req.params.id)));

  // ---- Upload plugin export ZIP ----
  r.post("/upload", upload.single("file"), async (req, res) => {
    try {
      if (!req.file) return res.status(400).json({ error: "No file uploaded" });
      if (isRawFigFile(req.file.originalname)) {
        return res.status(415).json({ error: "Raw .fig files cannot be parsed outside Figma. Export the design with the Figma2Web plugin (see Documentation) and upload the resulting ZIP package instead.", code: "RAW_FIG_UNSUPPORTED" });
      }
      if (!/\.zip$/i.test(req.file.originalname)) return res.status(415).json({ error: "Only Figma2Web plugin export ZIP files are supported" });
      const zip = await JSZip.loadAsync(req.file.buffer);
      const names = Object.keys(zip.files);
      if (names.length > 5000) return res.status(400).json({error: "ZIP contains too many entries"});
      let uncompressed = 0;
      for (const entry of Object.values(zip.files)) {
        const data = (entry as any)._data;
        uncompressed += data?.uncompressedSize ?? 0;
        if (uncompressed > 200 * 1024 * 1024) return res.status(400).json({error:"ZIP expands beyond 200 MB"});
      }
      const unsafe = names.filter((n) => !isSafeZipEntry(n) || !isSafeZipEntry((zip.files[n] as any).unsafeOriginalName ?? n));
      if (unsafe.length) return res.status(400).json({ error: `ZIP contains unsafe paths: ${unsafe.slice(0, 5).join(", ")}` });
      const manifestText = await zip.file("manifest.json")?.async("string");
      const designText = await zip.file("design.json")?.async("string");
      if (!manifestText || !designText) return res.status(400).json({ error: "ZIP must contain manifest.json and design.json (Figma2Web plugin export format)" });
      let manifest: any, design: any;
      try { manifest = JSON.parse(manifestText); design = JSON.parse(designText); } catch { return res.status(400).json({ error: "manifest.json / design.json contain invalid JSON" }); }
      const { doc, errors } = importPluginExport(manifest, design);
      if (errors.length) return res.status(422).json({ error: "Invalid plugin export package", details: errors });
      // Persist assets + document
      const projectId = randomUUID();
      const dir = storage.dir(`projects/${projectId}/source`);
      mkdirSync(dir, { recursive: true });
      for (const [name, entry] of Object.entries(zip.files)) {
        if (entry.dir) continue;
        const data = await entry.async("nodebuffer");
        mkdirSync(dirname(join(dir, name)), { recursive: true });
        writeFileSync(join(dir, name), data);
      }
      writeFileSync(join(dir, "design.json"), JSON.stringify(doc));
      db.prepare("INSERT INTO projects(id,name,status,source_kind,source_ref,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
        .run(projectId, doc.source.documentName ?? "Imported design", "imported", "plugin-export", req.file.originalname, now(), now());
      const analysis = analyzeDocument(doc);
      res.status(201).json({ projectId, document: { pages: doc.pages.length, assets: doc.assets.length, name: doc.source.documentName }, analysis });
    } catch (e: any) { console.error(e); res.status(500).json({ error: "Upload processing failed", detail: process.env.NODE_ENV === "production" ? undefined : e.message }); }
  });

  // ---- Analyze ----
  r.get("/projects/:id/analysis", (req, res) => {
    const doc = loadDoc(ctx, req.params.id);
    if (!doc) return res.status(404).json({ error: "Project source not found — import a design first" });
    res.json(analyzeDocument(doc));
  });

  r.get("/projects/:id/mappings", (req, res) => {
    const path = `projects/${req.params.id}/mappings.json`;
    if (!storage.exists(path)) return res.status(404).json({error:"No generated mapping"});
    res.json(JSON.parse(storage.read(path).toString("utf8")));
  });

  // ---- Generate ----
  r.post("/projects/:id/generate", async (req, res) => {
    const started = Date.now();
    const doc = loadDoc(ctx, req.params.id);
    if (!doc) return res.status(404).json({ error: "Project source not found" });
    const mappings = (req.body?.mappings ?? analyzeDocument(doc).pages) as PageMapping[];
    const v = validateMappings(mappings);
    if (!v.ok) return res.status(422).json({ error: "Invalid page mapping", details: v.errors });
    const conversionId = randomUUID();
    const report: ConversionReport = { status: "failed", pagesGenerated: 0, assetsExported: 0, warnings: [], errors: [], generatedAt: now(), durationMs: 0, responsiveInferred: true, aiUsed: false, validation: { passed: false, checks: [] } };
    try {
      storage.remove(`projects/${req.params.id}/export.zip`);
      storage.write(`projects/${req.params.id}/mappings.json`, JSON.stringify(mappings));
      report.warnings.push("Responsive styles are inferred; supplied mobile/tablet frames are not applied.");
      const site = generateSite(doc, mappings, { inferredResponsive: report.responsiveInferred });
      report.warnings.push(...site.warnings, ...doc.warnings);
      // Write generated files + copy assets
      const outRel = `projects/${req.params.id}/output`;
      storage.remove(outRel);
      const plans = planAssets(doc);
      for (const [rel, content] of site.files) storage.write(`${outRel}/${rel}`, content);
      let copied = 0;
      for (const p of plans) {
        const srcRel = `projects/${req.params.id}/source/${p.asset.path}`;
        if (storage.exists(srcRel)) { storage.write(`${outRel}/${p.outputPath}`, storage.read(srcRel)); copied++; }
        else report.warnings.push(`Asset missing: ${p.asset.path}`);
      }
      report.assetsExported = copied;
      report.pagesGenerated = [...site.files.keys()].filter((k) => k.endsWith(".html")).length;
      // Optional AI: component naming suggestions (non-blocking, never required)
      const aiCfg = { provider: env.AI_PROVIDER, apiKey: env.AI_API_KEY, baseUrl: env.AI_BASE_URL, model: env.AI_MODEL };
      if (aiEnabled(aiCfg)) {
        const suggestion = await aiSuggestComponentName(doc.source.documentName ?? "design", aiCfg);
        if (suggestion) report.aiUsed = true;
        if (suggestion) report.warnings.push(`AI suggested root class name: ${suggestion}`);
      }
      report.validation = validateSite({ files: new Map([...site.files].map(([k, v]) => [k, v])), warnings: site.warnings }, { requireHome: true });
      // Re-validate against on-disk assets for link checking
      const diskFiles = new Map<string, string | Buffer>();
      for (const [rel, content] of site.files) diskFiles.set(rel, content);
      plans.forEach((p) => { if (storage.exists(`projects/${req.params.id}/output/${p.outputPath}`)) diskFiles.set(p.outputPath, storage.read(`projects/${req.params.id}/output/${p.outputPath}`)); });
      report.validation = validateSite({ files: diskFiles, warnings: [] }, { requireHome: true });
      if (copied !== plans.length || site.warnings.some(w => w.startsWith("Missing image fill"))) report.errors.push("One or more required image assets are missing");
      report.status = report.validation.passed && report.errors.length === 0 && report.pagesGenerated === mappings.filter(m => m.include).length ? "success" : "partial";
      if (!report.validation.passed) report.errors.push("Validation failed — see report checks");
      report.durationMs = Date.now() - started;
      // Package ZIP
      const zip = new JSZip();
      for (const [rel, content] of diskFiles) zip.file(rel, content);
      zip.file("conversion-report.json", JSON.stringify(report, null, 2));
      const zipBuf = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
      if (report.status === "success") storage.write(`projects/${req.params.id}/export.zip`, zipBuf);
      db.prepare("UPDATE projects SET status=?, updated_at=? WHERE id=?").run(report.status, now(), req.params.id);
    } catch (e: any) {
      console.error(e);
      report.errors.push(e.message ?? "Generation failed");
    }
    report.durationMs = Date.now() - started;
    db.prepare("INSERT INTO conversions(id,project_id,status,report,output_path,created_at) VALUES(?,?,?,?,?,?)")
      .run(conversionId, req.params.id, report.status, JSON.stringify(report), `projects/${req.params.id}/export.zip`, now());
    db.prepare("UPDATE projects SET report=? WHERE id=?").run(JSON.stringify(report), req.params.id);
    res.json({ conversionId, report });
  });

  // ---- Download ----
  r.get("/projects/:id/download", (req, res) => {
    const rel = `projects/${req.params.id}/export.zip`;
    if (!storage.exists(rel)) return res.status(404).json({ error: "No export available — run a conversion first" });
    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="figma2web-export.zip"`);
    res.send(storage.read(rel));
  });

  // ---- Preview (isolated, sandboxed serving) ----
  r.get("/projects/:id/preview/*", (req, res) => {
    const sub = (req.params as any)[0] as string;
    const rel = sub && sub.length ? `projects/${req.params.id}/output/${sub}` : `projects/${req.params.id}/output/index.html`;
    if (!storage.exists(rel)) return res.status(404).send("Preview not generated yet");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; sandbox allow-scripts");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const ext = rel.split(".").pop()?.toLowerCase();
    const mime: Record<string, string> = { html: "text/html", css: "text/css", js: "text/javascript", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml", json: "application/json", md: "text/plain" };
    res.setHeader("Content-Type", mime[ext ?? ""] ?? "application/octet-stream");
    res.send(storage.read(rel));
  });

  // ---- Figma OAuth ----
  r.get("/auth/figma/status", (_req, res) => {
    const t = db.prepare("SELECT expires_at, scope FROM figma_tokens WHERE id=1").get() as any;
    res.json({ connected: Boolean(t || env.FIGMA_ACCESS_TOKEN), expiresAt: t?.expires_at ?? null, scope: t?.scope ?? null, configured: Boolean(env.FIGMA_CLIENT_ID && env.FIGMA_CLIENT_SECRET) });
  });
  r.get("/auth/figma/login", (_req, res) => {
    if (!env.FIGMA_CLIENT_ID) return res.status(500).json({ error: "Figma OAuth is not configured — set FIGMA_CLIENT_ID / FIGMA_CLIENT_SECRET (see Documentation)" });
    return res.status(501).json({ error: "OAuth is not enabled in this prototype: secure state verification is not implemented. Use a local server-side FIGMA_ACCESS_TOKEN for testing." });
  });
  r.get("/auth/figma/callback", (_req, res) => res.status(501).send("OAuth is not enabled in this prototype."));
  r.post("/auth/figma/disconnect", (_req, res) => { db.prepare("DELETE FROM figma_tokens WHERE id=1").run(); res.json({ ok: true }); });

  async function getToken(): Promise<string> {
    let t = db.prepare("SELECT * FROM figma_tokens WHERE id=1").get() as any;
    if (env.FIGMA_ACCESS_TOKEN && !t) return env.FIGMA_ACCESS_TOKEN;
    if (!t) throw new Error("Figma is not connected");
    if (t.expires_at && Date.now() > t.expires_at && t.refresh_token && env.FIGMA_CLIENT_ID) {
      const refreshed = await refreshToken(t.refresh_token, env.FIGMA_CLIENT_ID, env.FIGMA_CLIENT_SECRET!);
      const expiresAt = refreshed.expires_in ? Date.now() + refreshed.expires_in * 1000 : null;
      db.prepare("UPDATE figma_tokens SET access_token=?, refresh_token=?, expires_at=? WHERE id=1").run(refreshed.access_token, refreshed.refresh_token ?? t.refresh_token, expiresAt);
      t.access_token = refreshed.access_token;
    }
    return t.access_token;
  }

  // ---- Figma URL import ----
  r.post("/figma/import", async (req, res) => {
    try {
      const parsed = parseFigmaUrl(String(req.body?.url ?? ""));
      if (!parsed) return res.status(400).json({ error: "Invalid Figma URL — expected a figma.com file/design URL" });
      const token = await getToken().catch(() => null);
      if (!token) return res.status(401).json({ error: "Figma is not connected — connect your Figma account first", code: "FIGMA_NOT_CONNECTED" });
      const file = await figmaFetch(`/files/${parsed.fileKey}`, token);
      const doc = restFileToDocument(file, parsed.fileKey);
      doc.warnings.push("Figma API image fills and vector assets are not downloaded in this prototype; use the plugin export for assets.");
      if (parsed.nodeId) doc.warnings.push("The node-id URL parameter is not applied; review frame selection manually.");
      const projectId = randomUUID();
      const dir = storage.dir(`projects/${projectId}/source`);
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "design.json"), JSON.stringify(doc));
      db.prepare("INSERT INTO projects(id,name,status,source_kind,source_ref,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
        .run(projectId, file.name ?? "Figma file", "imported", "figma-api", parsed.fileKey, now(), now());
      res.status(201).json({ projectId, document: { pages: doc.pages.length, assets: doc.assets.length, name: file.name }, analysis: analyzeDocument(doc) });
    } catch (e: any) {
      if (e instanceof FigmaApiError) return res.status(e.status).json({ error: e.message });
      console.error(e); res.status(500).json({ error: "Figma import failed", detail: process.env.NODE_ENV === "production" ? undefined : e.message });
    }
  });

  // ---- Settings ----
  r.get("/settings", (_req, res) => {
    const rows = db.prepare("SELECT key, value FROM settings").all() as any[];
    res.json(Object.fromEntries(rows.map((x) => [x.key, x.value])));
  });
  r.put("/settings", (req, res) => {
    const allowed = ["theme", "defaultBreakpoints", "maxUploadMb", "cleanupDays", "aiProvider", "aiModel"];
    for (const [k, v] of Object.entries(req.body ?? {})) if (allowed.includes(k)) setSetting(db, k, String(v));
    res.json({ ok: true });
  });

  return r;
}

function loadDoc(ctx: Ctx, projectId: string): DesignDocument | null {
  const rel = `projects/${projectId}/source/design.json`;
  if (!ctx.storage.exists(rel)) return null;
  try {
    const doc = JSON.parse(ctx.storage.read(rel).toString("utf8"));
    const v = validateDocument(doc);
    return v.ok ? (doc as DesignDocument) : null;
  } catch { return null; }
}
