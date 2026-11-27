import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { HashRouter, NavLink, Route, Routes } from "react-router-dom";
import { LiveHrPill } from "./components/ui";
import { ActivityDetail } from "./pages/ActivityDetail";
import { Devices } from "./pages/Devices";
import { Feed } from "./pages/Feed";
import { Health } from "./pages/Health";
import { Profile } from "./pages/Profile";
import { Record } from "./pages/Record";
import { Training } from "./pages/Training";
import { appData } from "./state/app";
import { rec } from "./state/recorder";
import { loadDemo } from "./pages/Feed";
import "./styles.css";

const NAV = [
  { to: "/", label: "Home", ico: "🏠", end: true },
  { to: "/health", label: "Health", ico: "❤️" },
  { to: "/record", label: "Record", ico: "●", cls: "rec" },
  { to: "/training", label: "Training", ico: "📈" },
  { to: "/you", label: "You", ico: "👤" },
];

function Logo() {
  return (
    <NavLink to="/" className="logo" aria-label="PulseTrail home">
      <svg viewBox="0 0 64 64" aria-hidden><rect width="64" height="64" rx="14" fill="currentColor" /><path d="M8 36h12l5-12 8 22 6-16 4 6h13" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /></svg>
      PULSETRAIL
    </NavLink>
  );
}

function App() {
  useEffect(() => {
    void appData.reload().then(() => {
      // Hosted preview build opens with sample data so the first screen shows what the app does.
      if (import.meta.env.VITE_AUTO_DEMO && !appData.get().activities.length) void loadDemo();
    });
  }, []);
  const recording = rec.use((s) => s.status);
  // Warn before closing the tab mid-activity.
  useEffect(() => {
    if (recording === "idle") return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [recording]);

  return (
    <HashRouter>
      <header className="topbar">
        <div className="topbar-inner">
          <Logo />
          <nav className="topnav">
            {NAV.filter((n) => n.to !== "/record").map((n) => <NavLink key={n.to} to={n.to} end={n.end}>{n.label}</NavLink>)}
          </nav>
          <div className="top-actions">
            {recording !== "idle" && <NavLink to="/record" className="pill on"><span className="dot live" /> Recording</NavLink>}
            <LiveHrPill />
            <NavLink to="/devices" className="btn ghost" title="Devices">⌚</NavLink>
            <NavLink to="/record" className="btn primary">● Record</NavLink>
          </div>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/health" element={<Health />} />
          <Route path="/record" element={<Record />} />
          <Route path="/training" element={<Training />} />
          <Route path="/you" element={<Profile />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/activity/:id" element={<ActivityDetail />} />
          <Route path="*" element={<Feed />} />
        </Routes>
      </main>
      <nav className="bottomnav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={n.cls}>
            <span className="ico">{n.ico}</span>{n.label}
          </NavLink>
        ))}
      </nav>
    </HashRouter>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
