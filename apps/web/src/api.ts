const BASE = "/api";
async function req(path: string, init?: RequestInit): Promise<any> {
  const res = await fetch(BASE + path, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data;
}
export const api = {
  stats: () => req("/stats"),
  projects: () => req("/projects"),
  createProject: (name: string) => req("/projects", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }),
  renameProject: (id: string, name: string) => req(`/projects/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) }),
  deleteProject: (id: string) => req(`/projects/${id}`, { method: "DELETE" }),
  conversions: (id: string) => req(`/projects/${id}/conversions`),
  analysis: (id: string) => req(`/projects/${id}/analysis`),
  mappings: (id: string) => req(`/projects/${id}/mappings`),
  generate: (id: string, mappings: any[]) => req(`/projects/${id}/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mappings }) }),
  figmaStatus: () => req("/auth/figma/status"),
  figmaLogin: () => req("/auth/figma/login"),
  figmaDisconnect: () => req("/auth/figma/disconnect", { method: "POST" }),
  figmaImport: (url: string) => req("/figma/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }),
  settings: () => req("/settings"),
  saveSettings: (s: any) => req("/settings", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(s) }),
  cleanup: () => req("/cleanup", { method: "POST" }),
  downloadUrl: (id: string) => `${BASE}/projects/${id}/download`,
  previewUrl: (id: string) => `${BASE}/projects/${id}/preview/`,
};
