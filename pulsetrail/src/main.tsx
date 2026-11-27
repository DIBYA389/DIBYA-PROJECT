import React, { useEffect } from "react";
import ReactDOM from "react-dom/client";
import { HashRouter, Navigate, NavLink, Route, Routes } from "react-router-dom";
import { LiveHrPill } from "./components/ui";
import { Icon } from "./components/Icon";
import { Connect } from "./pages/Connect";
import { live } from "./state/live";
import { ActivityDetail } from "./pages/ActivityDetail";
import { Devices } from "./pages/Devices";
import { Feed } from "./pages/Feed";
import { Profile } from "./pages/Profile";
import { Record } from "./pages/Record";
import { Training } from "./pages/Training";
import { Today } from "./pages/Today";
import { Explore, RouteBuilder, RouteDetail, SegmentDetail } from "./pages/Explore";
import { appData } from "./state/app";
import { rec } from "./state/recorder";
import { loadDemo } from "./pages/Feed";
import "@fontsource/barlow-condensed/latin-500.css";
import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "./fonts.css";
import "./styles.css";

const NAV = [
  { to: "/", label: "Home", ico: "home", end: true },
  { to: "/today", label: "Today", ico: "pulse" },
  { to: "/record", label: "Record", ico: "record", cls: "rec" },
  { to: "/progress", label: "Progress", ico: "chart" },
  { to: "/explore", label: "Explore", ico: "compass" },
];

function Logo() {
  return (
    <NavLink to="/" className="logo" aria-label="PulseTrail home">
      <span className="mark"><Icon name="pulse" size={20} strokeWidth={2.6} /></span>
      <span>PULSE<b>TRAIL</b></span>
    </NavLink>
  );
}

/** Watch icon with a green dot whenever any device or cloud source is connected. */
function DevicesButton() {
  const l = live.use();
  const on = l.ble.status === "connected" || l.google.status === "connected" || l.sim;
  return (
    <NavLink to="/devices" className="icon-btn" title={on ? "Devices: connected" : "Connect a device"} aria-label={on ? "Devices, connected" : "Connect a device"}>
      <Icon name="watch" size={19} />{on && <span className="badge-dot" />}
    </NavLink>
  );
}

function App() {
  useEffect(() => {
    void appData.reload().then(() => {
      // Hosted preview build opens with sample data so the first screen shows what the app does.
      // Also refresh demo-only data saved by an older version (no segments or journal yet).
      const { activities, segments } = appData.get();
      const onlyOldDemo = activities.length > 0 && activities.every((a) => a.source === "demo") && segments.length === 0;
      if (import.meta.env.VITE_AUTO_DEMO && (!activities.length || onlyOldDemo)) void loadDemo();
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
            <NavLink to="/you">You</NavLink>
          </nav>
          <div className="top-actions">
            {recording !== "idle" && <NavLink to="/record" className="pill on"><span className="dot live" /> Recording</NavLink>}
            <LiveHrPill />
            <DevicesButton />
            <NavLink to="/you" className="icon-btn mobile-only" title="You" aria-label="Your profile"><Icon name="user" size={18} /></NavLink>
            <NavLink to="/record" className="btn primary"><Icon name="record" size={12} /> Record</NavLink>
          </div>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/today" element={<Today />} />
          <Route path="/today/:tab" element={<Today />} />
          <Route path="/health" element={<Navigate to="/today" replace />} />
          <Route path="/record" element={<Record />} />
          <Route path="/progress" element={<Training />} />
          <Route path="/progress/:tab" element={<Training />} />
          <Route path="/training" element={<Navigate to="/progress" replace />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/explore/:tab" element={<Explore />} />
          <Route path="/segment/:id" element={<SegmentDetail />} />
          <Route path="/routes/new" element={<RouteBuilder />} />
          <Route path="/route/:id" element={<RouteDetail />} />
          <Route path="/you" element={<Profile />} />
          <Route path="/devices" element={<Devices />} />
          <Route path="/connect" element={<Connect />} />
          <Route path="/activity/:id" element={<ActivityDetail />} />
          <Route path="*" element={<Feed />} />
        </Routes>
      </main>
      <nav className="bottomnav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={n.cls}>
            {n.cls === "rec" ? <span className="fab"><Icon name="record" size={18} /></span> : <Icon name={n.ico} size={22} />}{n.label}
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
