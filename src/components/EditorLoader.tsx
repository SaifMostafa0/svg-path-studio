"use client";

import dynamic from "next/dynamic";

/**
 * The editor reads localStorage during its first render and measures the DOM, so it is
 * rendered on the client only. The surrounding page (header, metadata) stays static.
 */
const PathEditor = dynamic(() => import("./editor/PathEditor"), {
  ssr: false,
  loading: () => (
    <div className="flex flex-1 items-center justify-center text-sm text-ink-400" role="status">
      Loading editor…
    </div>
  ),
});

export function EditorLoader() {
  return <PathEditor />;
}
