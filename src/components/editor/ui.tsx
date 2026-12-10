import type { ButtonHTMLAttributes, ReactNode } from "react";

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

export function IconButton({
  label,
  shortcut,
  active,
  className,
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; shortcut?: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active}
      className={cx(
        "inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-ink-300 transition-colors",
        "hover:bg-ink-800 hover:text-ink-100 disabled:pointer-events-none disabled:opacity-35",
        active && "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Button({
  className,
  variant = "default",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "ghost" }) {
  return (
    <button
      type="button"
      className={cx(
        "inline-flex h-8 items-center justify-center gap-1.5 rounded-md px-3 text-[13px] font-medium transition-colors",
        "disabled:pointer-events-none disabled:opacity-40",
        variant === "primary" && "bg-accent text-ink-950 hover:bg-[#ff9d5c]",
        variant === "default" && "border border-ink-700 bg-ink-850 text-ink-100 hover:border-ink-600 hover:bg-ink-800",
        variant === "ghost" && "text-ink-300 hover:bg-ink-800 hover:text-ink-100",
        className,
      )}
      {...props}
    />
  );
}

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  const id = `section-${title.toLowerCase().replace(/\W+/g, "-")}`;
  return (
    <section aria-labelledby={id} className="border-b border-ink-800 px-5 py-4 last:border-b-0">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 id={id} className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-400">
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/** A radio group styled as a segmented control. Arrow keys move between options. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  disabled,
}: {
  label: string;
  value: T | null;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
  disabled?: boolean;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled}
      className={cx("grid gap-1 rounded-lg bg-ink-900 p-1", disabled && "opacity-40")}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((opt, i) => {
        const checked = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={checked}
            disabled={disabled}
            tabIndex={checked || (value === null && i === 0) ? 0 : -1}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => {
              const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
              if (!dir) return;
              e.preventDefault();
              e.stopPropagation();
              const next = options[(i + dir + options.length) % options.length];
              onChange(next.value);
              const sibling = e.currentTarget.parentElement?.children[(i + dir + options.length) % options.length];
              (sibling as HTMLElement | undefined)?.focus();
            }}
            className={cx(
              "flex h-8 items-center justify-center gap-1.5 rounded-md text-[13px] transition-colors",
              checked ? "bg-ink-700 text-ink-100 shadow-sm" : "text-ink-300 hover:text-ink-100",
            )}
          >
            {opt.icon}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1">
      <span className="text-[13px] text-ink-100">
        {label}
        {description && <span className="block text-xs text-ink-400">{description}</span>}
      </span>
      <span className="relative inline-flex">
        <input
          type="checkbox"
          role="switch"
          className="peer absolute inset-0 cursor-pointer opacity-0"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span
          aria-hidden="true"
          className={cx(
            "h-5 w-9 rounded-full border transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent",
            checked ? "border-accent bg-accent" : "border-ink-600 bg-ink-800",
          )}
        />
        <span
          aria-hidden="true"
          className={cx(
            "pointer-events-none absolute top-0.5 left-0.5 size-4 rounded-full bg-ink-100 transition-transform",
            checked && "translate-x-4 bg-ink-950",
          )}
        />
      </span>
    </label>
  );
}

export { cx };
