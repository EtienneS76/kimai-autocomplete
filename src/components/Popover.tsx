import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

interface Props {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  /** Largeur minimale ; par défaut, celle de l'ancre. */
  minWidth?: number;
  /** Largeur maximale (en plus de 90 % de la fenêtre). */
  maxWidth?: number;
  className?: string;
}

const MARGIN = 8;

/**
 * Panneau flottant rendu dans <body> en position fixe sous l'ancre (ou au-dessus s'il n'y a
 * pas la place), pour ne pas être coupé par un tableau ou un conteneur qui défile.
 */
export default function Popover({ anchor, open, onClose, children, minWidth = 0, maxWidth = Infinity, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null);

  const place = () => {
    if (!anchor || !ref.current) return;
    const a = anchor.getBoundingClientRect();
    const width = Math.min(Math.max(a.width, minWidth), maxWidth, window.innerWidth * 0.9, window.innerWidth - 2 * MARGIN);
    const height = ref.current.offsetHeight;
    const below = a.bottom + 4;
    const fitsBelow = below + height <= window.innerHeight - MARGIN;
    const top = fitsBelow || a.top - height - 4 < MARGIN ? below : a.top - height - 4;
    const left = Math.max(MARGIN, Math.min(a.left, window.innerWidth - width - MARGIN));
    setPos({ top: Math.max(MARGIN, top), left, width });
  };

  useLayoutEffect(() => {
    if (open) place();
    else setPos(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchor, minWidth, maxWidth]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      // Un clic dans un autre panneau flottant ouvert depuis celui-ci (ex. liste projet) ne le ferme pas.
      if (t instanceof Element && (t.closest(".popover") || t.closest(".modal-overlay"))) return;
      onClose();
    };
    const onMove = () => place();
    document.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    const ro = new ResizeObserver(onMove);
    if (ref.current) ro.observe(ref.current);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
      ro.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, anchor, onClose]);

  if (!open) return null;
  return createPortal(
    <div
      ref={ref}
      className={`popover ${className ?? ""}`}
      style={{
        top: pos?.top ?? -9999,
        left: pos?.left ?? -9999,
        width: pos?.width,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      {children}
    </div>,
    document.body,
  );
}
