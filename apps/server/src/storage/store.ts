import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";

export class Storage {
  constructor(private root: string) { mkdirSync(root, { recursive: true }); }
  dir(...parts: string[]): string {
    const p = resolve(join(this.root, ...parts));
    if (!p.startsWith(resolve(this.root) + sep) && p !== resolve(this.root)) throw new Error("Path traversal blocked");
    return p;
  }
  write(rel: string, data: string | Buffer) { const p = this.dir(rel); mkdirSync(join(p, ".."), { recursive: true }); writeFileSync(p, data); return p; }
  read(rel: string): Buffer { return readFileSync(this.dir(rel)); }
  exists(rel: string): boolean { return existsSync(this.dir(rel)); }
  remove(rel: string) { rmSync(this.dir(rel), { recursive: true, force: true }); }
}
export function isSafeZipEntry(name: string): boolean {
  if (!name || name.includes("..") || name.includes("\\") || name.startsWith("/") || /^[a-zA-Z]:/.test(name)) return false;
  return true;
}
