import { EditorLoader } from "@/components/EditorLoader";
import { GitHubIcon } from "@/components/editor/icons";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-ink-800 px-4">
        <svg viewBox="0 0 32 32" width="22" height="22" aria-hidden="true">
          <path d="M7 24 C 9 8, 23 24, 25 8" fill="none" stroke="var(--ink-100)" strokeWidth="2.4" strokeLinecap="round" />
          <rect x="4.5" y="21.5" width="5" height="5" rx="1" fill="var(--accent)" />
          <rect x="22.5" y="5.5" width="5" height="5" rx="1" fill="var(--accent)" />
        </svg>
        <h1 className="text-[15px] font-semibold tracking-tight">Path Studio</h1>
        <p className="hidden text-[13px] text-ink-400 sm:block">A visual editor for SVG path data</p>
        <a
          href="https://github.com/SaifMostafa0/svg-path-studio"
          className="ml-auto inline-flex items-center gap-2 rounded-md px-2 py-1 text-[13px] text-ink-300 transition-colors hover:bg-ink-800 hover:text-ink-100"
        >
          <GitHubIcon />
          <span className="hidden sm:inline">Source</span>
        </a>
      </header>
      <main className="flex min-h-0 flex-1 flex-col">
        <EditorLoader />
      </main>
    </div>
  );
}
