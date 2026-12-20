"use client";

import dynamic from "next/dynamic";

// The graph renders to canvas and touches `window`, so it only loads in the browser.
export const RadialViewLazy = dynamic(() => import("@/components/graph/radial-view").then((m) => m.RadialView), {
  ssr: false,
});
