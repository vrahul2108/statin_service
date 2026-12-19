"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMounted } from "@/components/tasks/use-mounted";

export type DrawerLink = {
  id: string;
  label: string;
  href: string;
  icon: ReactNode;
};

function Icon({ children }: { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className="h-4 w-4 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

/**
 * Navigation that slides in from the right. Opens when the pointer reaches
 * the right edge (or the menu button is pressed), closes on leave, Escape, or
 * a click outside, so the board keeps the full window by default.
 */
export function SideDrawer({
  links,
  active,
  footer,
}: {
  links: DrawerLink[];
  active?: string;
  footer?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const mounted = useMounted();
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target))
        setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  const show = () => {
    clearTimeout(closeTimer.current);
    setOpen(true);
  };
  const hideSoon = () => {
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 250);
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="tasks-drawer"
        aria-label="Open menu"
        className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-ink-soft transition-colors hover:border-ink/30 hover:text-ink"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
        </svg>
      </button>

      {/* Rendered into <body>: the header's backdrop blur would otherwise trap "fixed" inside it. */}
      {mounted
        ? createPortal(
            <>
              {/* Hover strip on the right edge (pointer devices only). */}
              <div
                aria-hidden="true"
                onMouseEnter={show}
                className="fixed inset-y-0 right-0 z-40 hidden w-2 [@media(hover:hover)]:block"
              />

              {/* Clipping frame: keeps the closed panel from widening the page. */}
              <div className="pointer-events-none fixed inset-y-0 right-0 z-50 w-72 overflow-hidden">
                <div
                  ref={panel}
                  id="tasks-drawer"
                  role="dialog"
                  aria-label="Task Manager menu"
                  aria-hidden={!open}
                  inert={!open}
                  onMouseEnter={show}
                  onMouseLeave={hideSoon}
                  className={`tone-dark absolute inset-0 flex flex-col bg-night text-white transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    open
                      ? "pointer-events-auto translate-x-0"
                      : "translate-x-full"
                  }`}
                >
                  <div className="flex h-14 items-center justify-between border-b border-night-line px-5">
                    <span className="font-mono text-[11px] tracking-[0.16em] text-fog uppercase">
                      Task Manager
                    </span>
                    <button
                      type="button"
                      onClick={() => setOpen(false)}
                      aria-label="Close menu"
                      className="rounded-full p-1.5 text-fog hover:bg-white/10 hover:text-white"
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 16 16"
                        className="h-4 w-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      >
                        <path d="m4 4 8 8M12 4l-8 8" />
                      </svg>
                    </button>
                  </div>
                  <nav
                    aria-label="Task Manager sections"
                    className="flex flex-1 flex-col gap-1 p-3"
                  >
                    {links.map((link) => (
                      <Link
                        key={link.id}
                        href={link.href}
                        onClick={() => setOpen(false)}
                        aria-current={link.id === active ? "page" : undefined}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ${
                          link.id === active
                            ? "bg-white/10 text-white"
                            : "text-fog hover:bg-white/5 hover:text-white"
                        }`}
                      >
                        <Icon>{link.icon}</Icon>
                        {link.label}
                      </Link>
                    ))}
                  </nav>
                  {footer ? <div className="border-t border-night-line p-4">{footer}</div> : null}
                </div>
              </div>
            </>,
            document.body,
          )
        : null}
    </>
  );
}
