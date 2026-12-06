import { createRequire } from "node:module";
import type { DatabaseSync as DatabaseSyncType } from "node:sqlite";
const DatabaseSync = createRequire(import.meta.url)("node:sqlite").DatabaseSync as typeof DatabaseSyncType;
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function openDb(path: string) {
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'created',
      source_kind TEXT NOT NULL, source_ref TEXT, report TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversions (
      id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      status TEXT NOT NULL, report TEXT, output_path TEXT, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS figma_tokens (id INTEGER PRIMARY KEY CHECK (id=1), access_token TEXT NOT NULL, refresh_token TEXT, expires_at INTEGER, scope TEXT, created_at TEXT NOT NULL);
  `);
  return db;
}
export type Db = ReturnType<typeof openDb>;
export function getSetting(db: Db, key: string): string | null {
  const row = db.prepare("SELECT value FROM settings WHERE key=?").get(key) as any;
  return row?.value ?? null;
}
export function setSetting(db: Db, key: string, value: string) {
  db.prepare("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, value);
}
