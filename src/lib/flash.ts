/**
 * Surligne brièvement des éléments (pulsation ≈ 2,5 s) après les avoir amenés au centre de la vue.
 * Attend qu'ils soient montés et visibles (onglet qui s'ouvre, section qui se déplie).
 */
export function flashElements(selector: string, tries = 20): void {
  const run = (left: number) => {
    const els = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getBoundingClientRect().height > 0);
    if (!els.length) {
      if (left > 0) window.setTimeout(() => run(left - 1), 60);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    els[0].scrollIntoView({ block: "center", inline: "center", behavior: reduce ? "auto" : "smooth" });
    for (const el of els) {
      el.classList.remove("nav-flash");
      void el.offsetWidth; // relance l'animation
      el.classList.add("nav-flash");
      window.setTimeout(() => el.classList.remove("nav-flash"), 2600);
    }
  };
  requestAnimationFrame(() => requestAnimationFrame(() => window.setTimeout(() => run(tries), 150)));
}
