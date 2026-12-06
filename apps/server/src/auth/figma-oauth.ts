// Figma OAuth (authorization code flow). Tokens stored server-side only.
export function figmaAuthUrl(clientId: string, redirectUri: string, scopes: string): string {
  const u = new URL("https://www.figma.com/oauth");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", scopes);
  u.searchParams.set("state", Buffer.from(JSON.stringify({ t: Date.now() })).toString("base64url"));
  return u.toString();
}
export async function exchangeCode(code: string, clientId: string, clientSecret: string, redirectUri: string): Promise<{ access_token: string; refresh_token?: string; expires_in?: number; scope?: string }> {
  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  const res = await fetch("https://api.figma.com/v1/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!res.ok) throw new Error(`Figma OAuth token exchange failed (${res.status})`);
  return res.json();
}
export async function refreshToken(refresh: string, clientId: string, clientSecret: string): Promise<{ access_token: string; refresh_token?: string; expires_in?: number }> {
  const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refresh, grant_type: "refresh_token" });
  const res = await fetch("https://api.figma.com/v1/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!res.ok) throw new Error(`Figma token refresh failed (${res.status})`);
  return res.json();
}
