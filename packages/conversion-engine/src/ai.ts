// Optional AI layer — provider-independent (OpenAI-compatible HTTP).
// Deterministic tasks never go through AI. Without config, returns null (fallback).
export interface AiConfig { provider?: string; apiKey?: string; baseUrl?: string; model?: string }
export async function aiSuggestComponentName(nodeName: string, cfg: AiConfig): Promise<string | null> {
  if (!cfg.apiKey || !cfg.baseUrl || !cfg.model) return null;
  try {
    const res = await fetch(`${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ model: cfg.model, messages: [{ role: "user", content: `Suggest a short semantic HTML class name for a Figma node named "${nodeName}". Reply with only the class name.` }], max_tokens: 20 }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as any;
    const text = String(data?.choices?.[0]?.message?.content ?? "").trim().replace(/[^a-z0-9-]/gi, "-").toLowerCase();
    return text || null;
  } catch { return null; }
}
export function aiEnabled(cfg: AiConfig): boolean { return Boolean(cfg.apiKey && cfg.baseUrl && cfg.model); }
