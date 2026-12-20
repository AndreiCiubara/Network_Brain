"use client";

import dynamic from "next/dynamic";

// Canvas graph touches `window`, so it only loads in the browser.
export const ClusterGraphLazy = dynamic(() => import("@/components/graph/cluster-graph").then((m) => m.ClusterGraph), {
  ssr: false,
});
