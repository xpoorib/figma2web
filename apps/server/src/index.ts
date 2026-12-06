import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
loadEnv({ path: resolve(process.cwd(), "../../.env"), quiet: true });
import express from "express";
import cors from "cors";
import { openDb } from "./database/db.js";
import { Storage } from "./storage/store.js";
import { buildRouter } from "./api/routes.js";
import { mkdirSync } from "node:fs";

const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? "0.0.0.0";
const DB_PATH = process.env.DATABASE_PATH ?? "./data/figma2web.db";
const STORAGE_PATH = process.env.STORAGE_PATH ?? "./storage";
mkdirSync("./data", { recursive: true });
const db = openDb(DB_PATH);
const storage = new Storage(STORAGE_PATH);
const app = express();
// Same-origin API only. This service is a local single-user prototype, not a hosted multi-user service.
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({error:"Cross-origin request rejected"}); }
    catch { return res.status(403).json({error:"Invalid origin"}); }
  }
  next();
});
app.use(express.json({ limit: "2mb" }));
// Basic rate limiting (per-IP, in-memory)
const hits = new Map<string, number[]>();
app.use((req, res, next) => {
  const ip = req.ip ?? "unknown";
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < 60000);
  if (arr.length > 300) return res.status(429).json({ error: "Too many requests — slow down" });
  arr.push(now); hits.set(ip, arr);
  next();
});
app.use("/api", buildRouter({ db, storage, env: process.env, tmpDir: "./tmp" }));
app.use((err: any, _req: any, res: any, _next: any) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});
app.listen(PORT, HOST, () => console.log(`Figma2Web server listening on http://${HOST}:${PORT}`));
