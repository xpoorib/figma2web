import { useEffect, useState } from "react";
import { api } from "./api";
import Dashboard from "./pages/Dashboard";
import NewConversion from "./pages/NewConversion";
import Projects from "./pages/Projects";
import History from "./pages/History";
import FigmaConnection from "./pages/FigmaConnection";
import Settings from "./pages/Settings";
import Docs from "./pages/Docs";
import Preview from "./pages/Preview";

type Route = "dashboard" | "new" | "projects" | "history" | "figma" | "settings" | "docs" | "preview";
const NAV: [Route, string][] = [
  ["dashboard", "Dashboard"], ["new", "New Conversion"], ["projects", "Projects"],
  ["history", "Conversion History"], ["figma", "Figma Connection"], ["settings", "Settings"], ["docs", "Documentation"],
];

export default function App() {
  const [route, setRoute] = useState<Route>("dashboard");
  const [theme, setTheme] = useState(() => localStorage.getItem("f2w-theme") ?? "light");
  const [previewId, setPreviewId] = useState<string | null>(null);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("f2w-theme", theme);
    api.settings().then((s) => { if (s.theme) { setTheme(s.theme); document.documentElement.dataset.theme = s.theme; } }).catch(() => {});
  }, []);
  const go = (r: Route) => setRoute(r);
  const openPreview = (id: string) => { setPreviewId(id); setRoute("preview"); };
  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="brand">Figma<span>2</span>Web</div>
        <nav>{NAV.map(([r, label]) => <button key={r} className={route === r ? "active" : ""} onClick={() => go(r)}>{label}</button>)}</nav>
        <button className="theme-btn" onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>{theme === "dark" ? "☀ Light" : "☾ Dark"}</button>
      </aside>
      <main className="content">
        {route === "dashboard" && <Dashboard go={go} openPreview={openPreview} />}
        {route === "new" && <NewConversion go={go} openPreview={openPreview} />}
        {route === "projects" && <Projects openPreview={openPreview} />}
        {route === "history" && <History />}
        {route === "figma" && <FigmaConnection />}
        {route === "settings" && <Settings />}
        {route === "docs" && <Docs />}
        {route === "preview" && previewId && <Preview projectId={previewId} go={go} />}
      </main>
    </div>
  );
}
