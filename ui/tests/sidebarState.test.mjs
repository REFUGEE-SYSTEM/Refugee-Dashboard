import test from "node:test";
import assert from "node:assert/strict";
import {
  computeSidebarExpanded,
  createInitialSidebarState,
  getSidebarMode,
  loadPinnedState,
  savePinnedState,
  sidebarReducer,
} from "../src/utils/sidebarState.js";

test("sidebar state transitions: collapsed, hover-open, focus-open, select-open, pinned", () => {
  let s = createInitialSidebarState(false, false);
  assert.equal(computeSidebarExpanded(s), false);
  assert.equal(getSidebarMode(s), "collapsed");

  s = sidebarReducer(s, { type: "HOVER_ENTER" });
  assert.equal(computeSidebarExpanded(s), true);
  assert.equal(getSidebarMode(s), "hover-open");

  // Keeps open while select is open even if hover leaves
  s = sidebarReducer(s, { type: "SELECT_OPEN" });
  s = sidebarReducer(s, { type: "HOVER_LEAVE" });
  assert.equal(computeSidebarExpanded(s), true);
  assert.equal(getSidebarMode(s), "select-open");

  // Keeps open while focus is inside
  s = sidebarReducer(s, { type: "SELECT_CLOSE" });
  s = sidebarReducer(s, { type: "FOCUS_IN" });
  assert.equal(computeSidebarExpanded(s), true);
  assert.equal(getSidebarMode(s), "focus-open");

  s = sidebarReducer(s, { type: "FOCUS_OUT" });
  assert.equal(computeSidebarExpanded(s), false);
  assert.equal(getSidebarMode(s), "collapsed");

  // Pinning keeps open statically
  s = sidebarReducer(s, { type: "TOGGLE_PIN" });
  assert.equal(computeSidebarExpanded(s), true);
  assert.equal(getSidebarMode(s), "pinned");

  // Mobile disables hover-open; pin toggles mobile drawer
  s = sidebarReducer(s, { type: "TOGGLE_PIN" });
  s = sidebarReducer(s, { type: "SET_MOBILE", isMobile: true });
  s = sidebarReducer(s, { type: "HOVER_ENTER" });
  assert.equal(computeSidebarExpanded(s), false);
  s = sidebarReducer(s, { type: "TOGGLE_PIN" });
  assert.equal(computeSidebarExpanded(s), true);
});

test("localStorage pin persistence works and handles blocked storage safely", () => {
  const store = new Map();
  const mockStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  assert.equal(loadPinnedState(mockStorage), false);
  savePinnedState(true, mockStorage);
  assert.equal(loadPinnedState(mockStorage), true);

  const blockedStorage = {
    getItem: () => {
      throw new Error("SecurityError");
    },
    setItem: () => {
      throw new Error("SecurityError");
    },
  };
  assert.equal(loadPinnedState(blockedStorage), false);
  assert.doesNotThrow(() => savePinnedState(true, blockedStorage));
});
