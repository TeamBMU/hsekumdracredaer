"use client";

import { useSyncExternalStore } from "react";

/**
 * Number of columns the industry grid shows at the current screen width.
 * Must match the breakpoints in LandingIndustries.module.css.
 */
const TABLET_QUERY = "(min-width: 768px)";
const DESKTOP_QUERY = "(min-width: 1024px)";
const MOBILE_COLUMNS = 2;
const TABLET_COLUMNS = 3;
const DESKTOP_COLUMNS = 4;

function subscribe(onChange: () => void) {
  const queries = [window.matchMedia(TABLET_QUERY), window.matchMedia(DESKTOP_QUERY)];
  queries.forEach((media) => media.addEventListener("change", onChange));
  return () => queries.forEach((media) => media.removeEventListener("change", onChange));
}

function currentColumns() {
  if (window.matchMedia(DESKTOP_QUERY).matches) return DESKTOP_COLUMNS;
  if (window.matchMedia(TABLET_QUERY).matches) return TABLET_COLUMNS;
  return MOBILE_COLUMNS;
}

export function useGridColumns() {
  return useSyncExternalStore(
    subscribe,
    currentColumns,
    () => MOBILE_COLUMNS, // server render: mobile first
  );
}
