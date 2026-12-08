import React, { useEffect, useReducer, useRef } from "react";
import DashboardHeader from "./DashboardHeader.jsx";
import DashboardSidebar from "./DashboardSidebar.jsx";
import KpiCard from "./KpiCard.jsx";
import ExpandedWindow from "./ExpandedWindow.jsx";
import {
  computeSidebarExpanded,
  createInitialSidebarState,
  loadPinnedState,
  savePinnedState,
  sidebarReducer,
} from "../../utils/sidebarState.js";

export default function DashboardShell({
  config,
  asOf,
  loading,
  error,
  activeFilterCount,
  onClearFilters,
  onRefresh,
  sidebarTopSlot = null,
  railTopSlot = null,
  filterControls,
  kpiCards,
  kpiNote = null,
  panelsGridClass = "",
  panelsContent,
  expandedPanel,
  onCloseExpanded,
  returnFocusRef,
}) {
  const [sideState, dispatchSide] = useReducer(sidebarReducer, undefined, () =>
    createInitialSidebarState(
      loadPinnedState(),
      typeof window !== "undefined" ? window.innerWidth < 1100 : false
    )
  );
  const shellRef = useRef(null);
  const firstSidebarMount = useRef(true);
  const sidebarExpanded = computeSidebarExpanded(sideState);

  useEffect(() => {
    document.title = config.title;
    const onResize = () => {
      dispatchSide({ type: "SET_MOBILE", isMobile: window.innerWidth < 1100 });
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [config.title]);

  useEffect(() => {
    savePinnedState(sideState.pinned);
  }, [sideState.pinned]);

  useEffect(() => {
    if (firstSidebarMount.current) {
      firstSidebarMount.current = false;
      return;
    }
    const shell = shellRef.current;
    if (typeof window !== "undefined") {
      window.__ovSidebarAnimating = true;
    }
    if (shell) shell.classList.add("is-animating");

    let settled = false;
    const settle = () => {
      if (settled) return;
      settled = true;
      if (typeof window !== "undefined") {
        window.__ovSidebarAnimating = false;
      }
      if (shell) shell.classList.remove("is-animating");
      requestAnimationFrame(() => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("ov:sidebar-settled"));
        }
      });
    };

    const onEnd = (e) => {
      if (e.target === shell && e.propertyName === "grid-template-columns") {
        settle();
      }
    };
    if (shell) shell.addEventListener("transitionend", onEnd);
    const fallback = setTimeout(settle, 210);
    return () => {
      clearTimeout(fallback);
      if (shell) shell.removeEventListener("transitionend", onEnd);
    };
  }, [sidebarExpanded]);

  return (
    <div
      ref={shellRef}
      className={`ov-shell ov-shell--${config.id} ${sidebarExpanded ? "is-side-open" : "is-side-rail"}`}
    >
      <DashboardSidebar
        brandTitle={config.brandTitle}
        brandSub={config.brandSub}
        filtersAriaLabel={config.filtersAriaLabel}
        sideCardText={config.sideCardText}
        roleChip={config.roleChip}
        asOf={asOf}
        sideState={sideState}
        sidebarExpanded={sidebarExpanded}
        activeFilterCount={activeFilterCount}
        dispatchSide={dispatchSide}
        onClearFilters={onClearFilters}
        onRefresh={onRefresh}
        sidebarTopSlot={sidebarTopSlot}
        railTopSlot={railTopSlot}
      >
        {typeof filterControls === "function" ? filterControls(dispatchSide) : filterControls}
      </DashboardSidebar>

      <div className="ov-main-wrap">
        <DashboardHeader title={config.title} subtitle={config.subtitle} />

        <main className="ov-content">
          {error && (
            <div className="ov-error" role="alert">
              {error}
            </div>
          )}

          <section className="ov-kpi-grid" aria-label="Key Performance Indicators">
            {kpiCards.map((c) => (
              <KpiCard key={c.label} {...c} loading={loading} />
            ))}
          </section>

          {kpiNote}

          <div className={`ov-rows-grid ${panelsGridClass}`.trim()}>{panelsContent}</div>

          <footer className="ov-footer">
            {config.footerGoal} · Data as of {asOf}
          </footer>
        </main>
      </div>

      <ExpandedWindow
        panel={expandedPanel}
        onClose={onCloseExpanded}
        returnFocusRef={returnFocusRef}
      />
    </div>
  );
}
