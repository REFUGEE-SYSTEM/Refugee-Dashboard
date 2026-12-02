import React, { useEffect, useState } from "react";
import OverviewDashboard from "./components/OverviewDashboard.jsx";
import PbmsDashboard from "./components/PbmsDashboard.jsx";
import BridgeDashboard from "./components/BridgeDashboard.jsx";

export default function App() {
  const [mode, setMode] = useState(null);

  useEffect(() => {
    fetch("/config.json")
      .then((r) => (r.ok ? r.json() : { mode: "registry" }))
      .then((cfg) => {
        const m = cfg.mode === "pbms" ? "pbms" : cfg.mode === "bridge" ? "bridge" : "registry";
        setMode(m);
      })
      .catch(() => setMode("registry"));
  }, []);

  if (!mode) return null;
  if (mode === "pbms") return <PbmsDashboard />;
  if (mode === "bridge") return <BridgeDashboard />;
  return <OverviewDashboard />;
}
