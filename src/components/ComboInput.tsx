"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

export type ComboOption = { value: string; hint?: string | null };

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & {
  value: string;
  onValueChange: (v: string) => void;
  options: ComboOption[];
  max?: number;
};

/**
 * Text box with a suggestion list that opens right under it while typing.
 * ↑/↓ choose, Enter or Tab picks, Esc closes. Other keys go to onKeyDown (e.g. grid navigation).
 */
export function ComboInput({ value, onValueChange, options, max = 8, onKeyDown, onBlur, className, ...rest }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [rect, setRect] = useState<DOMRect | null>(null);

  const items = useMemo(() => {
    const q = value.trim().toLowerCase();
    if (!q) return options.slice(0, max);
    const score = (o: ComboOption) => {
      const v = o.value.toLowerCase();
      const h = (o.hint ?? "").toLowerCase();
      if (v === q) return 0;
      if (v.startsWith(q)) return 1;
      if (v.includes(q) || h.startsWith(q)) return 2;
      if (h.includes(q)) return 3;
      return 9;
    };
    return options
      .map((o) => ({ o, s: score(o) }))
      .filter((x) => x.s < 9)
      .sort((a, b) => a.s - b.s || a.o.value.length - b.o.value.length || a.o.value.localeCompare(b.o.value, "en", { numeric: true }))
      .slice(0, max)
      .map((x) => x.o);
  }, [value, options, max]);

  const show = open && items.length > 0 && !(items.length === 1 && items[0].value === value);

  useEffect(() => {
    if (!open) return;
    const place = () => ref.current && setRect(ref.current.getBoundingClientRect());
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  const pick = (o: ComboOption) => {
    onValueChange(o.value);
    setOpen(false);
  };

  return (
    <>
      <input
        {...rest}
        ref={ref}
        value={value}
        autoComplete="off"
        className={className}
        onChange={(e) => {
          onValueChange(e.target.value);
          setOpen(true);
          setHi(e.target.value.trim() ? 0 : -1);
        }}
        onClick={() => setOpen(true)}
        onBlur={(e) => {
          setOpen(false);
          onBlur?.(e);
        }}
        onKeyDown={(e) => {
          if (show) {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHi((h) => Math.min(h + 1, items.length - 1));
              return;
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setHi((h) => Math.max(h - 1, 0));
              return;
            }
            if (e.key === "Enter" && hi >= 0) {
              e.preventDefault();
              pick(items[hi]);
              return;
            }
            if (e.key === "Tab" && hi >= 0) pick(items[hi]); // and carry on to the next cell
            if (e.key === "Escape") {
              e.preventDefault();
              setOpen(false);
              return;
            }
          } else if (e.key === "ArrowDown" && e.altKey) {
            e.preventDefault();
            setOpen(true);
            return;
          }
          onKeyDown?.(e);
        }}
      />
      {show &&
        rect &&
        typeof document !== "undefined" &&
        createPortal(
          <ul
            className="fixed z-50 max-h-72 overflow-auto rounded-xl border border-line bg-white py-1 shadow-lg"
            style={{ top: rect.bottom + 4, left: rect.left, minWidth: Math.max(rect.width, 220) }}
          >
            {items.map((o, i) => (
              <li
                key={o.value}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                onMouseEnter={() => setHi(i)}
                className={`flex cursor-pointer items-baseline gap-2 px-3 py-2 text-sm ${i === hi ? "bg-brand-50 text-brand-800" : "text-ink"}`}
              >
                <span className="font-medium">{o.value}</span>
                {o.hint && <span className="truncate text-xs text-muted">{o.hint}</span>}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </>
  );
}
