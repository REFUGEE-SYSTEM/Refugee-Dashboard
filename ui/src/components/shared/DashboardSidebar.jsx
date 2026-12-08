import React, { useRef } from "react";
import { UGANDA_SILHOUETTE_PATH } from "../../config/ugandaSilhouette.js";

export default function DashboardSidebar({
  brandTitle,
  brandSub,
  filtersAriaLabel,
  sideCardText,
  roleChip,
  asOf,
  sideState,
  sidebarExpanded,
  activeFilterCount,
  dispatchSide,
  onClearFilters,
  onRefresh,
  sidebarTopSlot = null,
  railTopSlot = null,
  children,
}) {
  const hoverOpenTimer = useRef(null);
  const hoverCloseTimer = useRef(null);
  const pointerDownInsideSide = useRef(false);

  const handleSideMouseEnter = () => {
    if (sideState.isMobile) return;
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    hoverOpenTimer.current = setTimeout(() => {
      dispatchSide({ type: "HOVER_ENTER" });
    }, 60);
  };

  const handleSideMouseLeave = () => {
    if (sideState.isMobile) return;
    if (hoverOpenTimer.current) clearTimeout(hoverOpenTimer.current);
    if (pointerDownInsideSide.current || sideState.selectOpen) return;
    hoverCloseTimer.current = setTimeout(() => {
      dispatchSide({ type: "HOVER_LEAVE" });
    }, 150);
  };

  const handleTogglePin = (e) => {
    if (hoverOpenTimer.current) clearTimeout(hoverOpenTimer.current);
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    const byKeyboard = e?.detail === 0;
    dispatchSide({ type: "TOGGLE_PIN", byKeyboard });
  };

  return (
    <aside
      className={`ov-sidebar ${sidebarExpanded ? "is-expanded" : "is-collapsed"}`}
      aria-label={filtersAriaLabel}
      onMouseEnter={handleSideMouseEnter}
      onMouseLeave={handleSideMouseLeave}
      onMouseDown={() => {
        pointerDownInsideSide.current = true;
      }}
      onMouseUp={() => {
        pointerDownInsideSide.current = false;
      }}
      onFocus={(e) => {
        const isKeyboard = Boolean(e.target?.matches?.(":focus-visible"));
        if (isKeyboard) dispatchSide({ type: "FOCUS_IN", isKeyboard: true });
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          dispatchSide({ type: "FOCUS_OUT" });
          dispatchSide({ type: "SELECT_CLOSE" });
        }
      }}
    >
      <div className="ov-sidebar-clip">
        <div className="ov-sidebar-inner">
          <div className="ov-side-top">
            <div className="ov-side-brand">
              <img src="/uganda-flag.png" alt="Uganda flag mark" width="38" height="19" className="ov-side-flag" />
              <div className="ov-side-brand-text">
                <div className="ov-side-title">{brandTitle}</div>
                <div className="ov-side-sub">{brandSub}</div>
              </div>
            </div>
            <button
              type="button"
              className="ov-menu-toggle"
              aria-expanded={sidebarExpanded}
              aria-controls="ov-sidebar-filters"
              onClick={() => dispatchSide({ type: "TOGGLE_PIN" })}
            >
              {sidebarExpanded ? "Close" : `Filters (${activeFilterCount})`}
            </button>
          </div>

          <div className="ov-rail-indicator" aria-hidden={sidebarExpanded}>
            {railTopSlot}
            <svg viewBox="0 0 20 20" width="20" height="20" className="ov-rail-funnel" aria-hidden="true">
              <path fill="currentColor" d="M2 3h16l-6 7.2V16l-4 2v-7.8L2 3Z" />
            </svg>
            <span className="ov-rail-badge">{activeFilterCount}</span>
          </div>

          {sidebarTopSlot}

          <section id="ov-sidebar-filters" className="ov-side-filters" aria-label={filtersAriaLabel}>
            <div className="ov-side-filters-head">
              <h2 className="ov-side-filters-title">Filters</h2>
              <span className="ov-active-chip">{activeFilterCount} filters active</span>
            </div>

            <div className="ov-side-filter-stack">{children}</div>

            <div className="ov-side-filter-actions">
              <button type="button" className="ov-btn-side-clear" onClick={onClearFilters}>
                Clear
              </button>
              <button type="button" className="ov-btn-primary" onClick={onRefresh}>
                Refresh
              </button>
            </div>
          </section>

          <div className="ov-side-bottom">
            <div className="ov-side-card">
              <svg viewBox="0 0 64 68" className="ov-uganda-svg" aria-hidden="true">
                <path d={UGANDA_SILHOUETTE_PATH} fill="currentColor" />
              </svg>
              <div className="ov-side-card-text">{sideCardText}</div>
            </div>
            <div className="ov-side-meta">Data as of {asOf} · Fictional demo data</div>
            <span className="ov-role-chip">{roleChip}</span>
          </div>
        </div>
      </div>

      <button
        type="button"
        className="ov-pin-btn"
        aria-pressed={sideState.pinned}
        title={sideState.pinned ? "Unpin sidebar" : "Pin sidebar open"}
        aria-label={sideState.pinned ? "Unpin sidebar" : "Pin sidebar open"}
        onClick={handleTogglePin}
      >
        {sideState.pinned ? (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path fill="currentColor" d="M10.5 3.5 6 8l4.5 4.5-1.1 1.1L3.8 8l5.6-5.6 1.1 1.1Z" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path fill="currentColor" d="M5.5 3.5 10 8l-4.5 4.5 1.1 1.1L12.2 8 6.6 2.4 5.5 3.5Z" />
          </svg>
        )}
      </button>
    </aside>
  );
}

export function SidebarSelect({
  id,
  label,
  value,
  options,
  formatOption,
  includeAll = true,
  allLabel = "All",
  onChange,
  onSelectOpen,
  onSelectClose,
}) {
  return (
    <div className="ov-filter-field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        onMouseDown={onSelectOpen}
        onFocus={onSelectOpen}
        onBlur={onSelectClose}
        onChange={(e) => {
          onChange(e.target.value);
          if (onSelectClose) onSelectClose();
        }}
      >
        {includeAll && <option value="">{allLabel}</option>}
        {options.map((opt) => {
          const val = typeof opt === "object" && opt !== null ? opt.value : opt;
          const text =
            typeof opt === "object" && opt !== null
              ? opt.label
              : formatOption
                ? formatOption(opt)
                : opt;
          return (
            <option key={val} value={val}>
              {text}
            </option>
          );
        })}
      </select>
    </div>
  );
}
