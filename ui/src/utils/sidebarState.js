/**
 * Pure state machine and localStorage helpers for the hover-rail sidebar.
 */

export const SIDEBAR_PIN_KEY = "refugee_dashboard_sidebar_pinned";

export function loadPinnedState(storage = typeof window !== "undefined" ? window.localStorage : null) {
  try {
    if (!storage) return false;
    return storage.getItem(SIDEBAR_PIN_KEY) === "true";
  } catch {
    return false;
  }
}

export function savePinnedState(pinned, storage = typeof window !== "undefined" ? window.localStorage : null) {
  try {
    if (!storage) return;
    storage.setItem(SIDEBAR_PIN_KEY, pinned ? "true" : "false");
  } catch {
    // Ignore storage errors (e.g. blocked cookies/private browsing)
  }
}

export function createInitialSidebarState(pinned = false, isMobile = false) {
  return {
    pinned: Boolean(pinned),
    hoverOpen: false,
    focusWithin: false,
    selectOpen: false,
    isMobile: Boolean(isMobile),
    suppressHoverUntilLeave: false,
  };
}

export function computeSidebarExpanded(state) {
  if (state.isMobile) {
    return Boolean(state.pinned);
  }
  return Boolean(state.pinned || state.hoverOpen || state.focusWithin || state.selectOpen);
}

export function getSidebarMode(state) {
  if (state.pinned) return "pinned";
  if (state.selectOpen) return "select-open";
  if (state.focusWithin) return "focus-open";
  if (state.hoverOpen) return "hover-open";
  return "collapsed";
}

export function sidebarReducer(state, action) {
  switch (action.type) {
    case "TOGGLE_PIN": {
      if (state.pinned) {
        // Unpinning: keyboard keeps focus-open if focus is inside; mouse click collapses immediately
        // and ignores hover-intent until pointer leaves and re-enters.
        if (action.byKeyboard) {
          return { ...state, pinned: false, hoverOpen: false };
        }
        return {
          ...state,
          pinned: false,
          hoverOpen: false,
          focusWithin: false,
          suppressHoverUntilLeave: true,
        };
      }
      return { ...state, pinned: true, suppressHoverUntilLeave: false };
    }
    case "HOVER_ENTER":
      if (state.isMobile || state.suppressHoverUntilLeave) return state;
      return { ...state, hoverOpen: true };
    case "HOVER_LEAVE":
      return { ...state, hoverOpen: false, suppressHoverUntilLeave: false };
    case "FOCUS_IN":
      if (state.isMobile || action.isKeyboard === false) return state;
      return { ...state, focusWithin: true };
    case "FOCUS_OUT":
      return { ...state, focusWithin: false };
    case "SELECT_OPEN":
      return { ...state, selectOpen: true };
    case "SELECT_CLOSE":
      return { ...state, selectOpen: false };
    case "SET_MOBILE":
      return {
        ...state,
        isMobile: Boolean(action.isMobile),
        hoverOpen: action.isMobile ? false : state.hoverOpen,
      };
    default:
      return state;
  }
}
