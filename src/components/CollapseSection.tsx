import type { ReactNode } from "react";
import ChevronIcon from "./ChevronIcon";

interface Props {
  title: string;
  /** Résumé discret, visible même replié (ex. « 11 projets · 6 reliés · 5 à relier »). */
  summary?: ReactNode;
  /** Élément à côté du titre, hors du bouton (ex. icône d'aide). */
  extra?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** Section repliable légère : en-tête cliquable pleine largeur (chevron ▸/▾), contenu animé. */
export default function CollapseSection({ title, summary, extra, open, onToggle, children }: Props) {
  return (
    <section className={`collapse-section${open ? " open" : ""}`}>
      <div className="collapse-head">
        <button className="collapse-toggle" aria-expanded={open} onClick={onToggle}>
          <ChevronIcon className="collapse-chevron" />
          <span className="collapse-title">{title}</span>
        </button>
        {extra}
        {summary && <span className="collapse-summary">{summary}</span>}
      </div>
      <div className="collapse-body" aria-hidden={!open}>
        <div className="collapse-inner">{children}</div>
      </div>
    </section>
  );
}
