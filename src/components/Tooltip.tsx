import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { createPortal } from "react-dom";

const MARGIN = 8;

/**
 * Infobulle riche au survol et au focus : rendue dans <body>, au-dessus de l'élément (en dessous s'il
 * n'y a pas la place), sans déborder de la fenêtre. `children` reçoit les props à poser sur le déclencheur.
 */
export default function Tooltip({
  content,
  children,
  delay = 100,
}: {
  content: ReactNode;
  delay?: number;
  children: (trigger: {
    ref: (el: HTMLElement | null) => void;
    "aria-describedby"?: string;
    onMouseEnter: () => void;
    onMouseLeave: () => void;
    onFocus: () => void;
    onBlur: () => void;
  }) => ReactElement;
}) {
  const id = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; below: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const box = useRef<HTMLDivElement>(null);

  const show = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(true), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setOpen(false);
    setPos(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && hide();
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", hide, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", hide, true);
    };
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !anchor || !box.current) return;
    const a = anchor.getBoundingClientRect();
    const b = box.current.getBoundingClientRect();
    const below = a.top - b.height - MARGIN < MARGIN;
    const top = below ? a.bottom + MARGIN : a.top - b.height - MARGIN;
    const left = Math.min(Math.max(MARGIN, a.left + a.width / 2 - b.width / 2), window.innerWidth - b.width - MARGIN);
    setPos({ top, left, below });
  }, [open, anchor]);

  return (
    <>
      {children({
        ref: setAnchor,
        "aria-describedby": open ? id : undefined,
        onMouseEnter: show,
        onMouseLeave: hide,
        onFocus: show,
        onBlur: hide,
      })}
      {open &&
        createPortal(
          <div
            ref={box}
            id={id}
            role="tooltip"
            className={`rich-tooltip${pos?.below ? " below" : ""}`}
            style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999, visibility: pos ? "visible" : "hidden" }}
          >
            {content}
          </div>,
          document.body,
        )}
    </>
  );
}
