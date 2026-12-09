"use client";

import dynamic from "next/dynamic";

export type { ThemesGraphProps, ThemesPhase } from "./themes-graph";

/** Client-only themes graph; d3-force loads with it, not with the page. */
export const ThemesGraphLazy = dynamic(() => import("./themes-graph"), {
  ssr: false,
});

export default ThemesGraphLazy;
