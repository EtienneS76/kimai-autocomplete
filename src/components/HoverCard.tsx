import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

const MARGIN = 8;

/**
 * Panneau au survol (petit délai) ou au focus clavier, qui reste ouvert tant que la souris est sur le
 * déclencheur ou sur le panneau, pour pouvoir cliquer dedans. Échap ferme. Placé sous le déclencheur,
 * ou au-dessus s'il n'y a pas la place, sans déborder de la fenêtre.
 */
export default function HoverCard({
  trigger,
  children,
  width = 420,
  openDelay = 150,
  className,
  label,
}: {
  trigger: ReactNode;
  children: ReactNode;
  width?: number;
  openDelay?: number;
  className?: string;
  /** Nom accessible du déclencheur. */
  label: string;
}) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const openTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);

  const show = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    window.clearTimeout(openTimer.current);
    openTimer.current = window.setTimeout(() => setOpen(true), openDelay);
  }, [openDelay]);
  const hide = useCallback(() => {
    window.clearTimeout(openTimer.current);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      setOpen(false);
      setPos(null);
    }, 120);
  }, []);
  const keep = () => window.clearTimeout(closeTimer.current);

  useEffect(
    () => () => {
      window.clearTimeout(openTimer.current);
      window.clearTimeout(closeTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setPos(null);
        anchor.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !anchor.current || !panel.current) return;
    const a = anchor.current.getBoundingClientRect();
    const h = panel.current.offsetHeight;
    const w = Math.min(width, window.innerWidth - 2 * MARGIN);
    const below = a.bottom + MARGIN + h <= window.innerHeight - MARGIN || a.top - MARGIN - h < MARGIN;
    const top = below ? a.bottom + 4 : a.top - h - 4;
    const left = Math.min(Math.max(MARGIN, a.left), window.innerWidth - w - MARGIN);
    setPos({ top: Math.max(MARGIN, top), left });
  }, [open, width]);

  return (
    <>
      <button
        ref={anchor}
        type="button"
        className={`hovercard-trigger${className ? ` ${className}` : ""}`}
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={(e) => {
          if (!panel.current?.contains(e.relatedTarget as Node)) hide();
        }}
        onClick={() => setOpen((o) => !o)}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={panel}
            id={id}
            role="dialog"
            aria-label={label}
            className="hovercard"
            style={{ width: Math.min(width, window.innerWidth - 2 * MARGIN), top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? "visible" : "hidden" }}
            onMouseEnter={keep}
            onMouseLeave={hide}
            onBlur={(e) => {
              if (!panel.current?.contains(e.relatedTarget as Node) && e.relatedTarget !== anchor.current) hide();
            }}
          >
            {children}
          </div>,
          document.body,
        )}
    </>
  );
}
