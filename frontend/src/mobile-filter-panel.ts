/** Responsive disclosure for existing filters. Moves nodes; never recreates controls. */
const filterGroups = [
  { selector: ".unit-board-filters__controls", label: "Filter unit postings" },
  { selector: ".mapping-filters > .segmented", label: "Filter mapping types" },
  { selector: ".rota-review-filters", label: "Filter review items" },
] as const;

const installed = new WeakMap<Document, () => void>();

export function installMobileFilterPanels(doc: Document = document): () => void {
  const existing = installed.get(doc);
  if (existing) return existing;
  const win = doc.defaultView;
  if (!win) return () => {};
  const media = win.matchMedia("(max-width: 767px)");
  const expanded = new Map<string, boolean>();
  let frame = 0;
  const unwrap = (panel: HTMLDetailsElement) => {
    const summary = panel.querySelector("summary");
    const content = panel.querySelector<HTMLElement>("[data-mobile-filter-content]");
    if (!content || !panel.parentNode) return;
    const activeControl = content.contains(doc.activeElement) ? doc.activeElement as HTMLElement : null;
    const focusedSummary = doc.activeElement === summary;
    content.removeAttribute("data-mobile-filter-content");
    panel.replaceWith(content);
    activeControl?.focus({ preventScroll: true });
    if (focusedSummary) content.querySelector<HTMLElement>("input, select, button, [tabindex='0']")?.focus();
  };
  const refresh = () => {
    if (!media.matches) {
      doc.querySelectorAll<HTMLDetailsElement>("details[data-mobile-filter-panel]").forEach(unwrap);
      return;
    }
    for (const group of filterGroups) {
      doc.querySelectorAll<HTMLElement>(group.selector).forEach(content => {
        if (content.closest("details[data-mobile-filter-panel]")) return;
        const panel = doc.createElement("details");
        panel.className = "mobile-filter-panel";
        panel.dataset.mobileFilterPanel = group.label;
        const summary = doc.createElement("summary");
        summary.textContent = group.label;
        panel.append(summary);
        const activeControl = content.contains(doc.activeElement) ? doc.activeElement as HTMLElement : null;
        panel.open = !!activeControl || (expanded.get(group.label) ?? false);
        panel.addEventListener("toggle", () => { expanded.set(group.label, panel.open); });
        content.replaceWith(panel);
        content.dataset.mobileFilterContent = "";
        panel.append(content);
        activeControl?.focus({ preventScroll: true });
      });
    }
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); });
  };
  const observer = new win.MutationObserver(schedule);
  observer.observe(doc.body, { childList: true, subtree: true });
  media.addEventListener("change", schedule);
  // An application restoring focus to a filter must not leave it in a closed panel.
  const revealFocused = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof win.Element) || target.tagName === "SUMMARY") return;
    const panel = target.closest<HTMLDetailsElement>("details[data-mobile-filter-panel]");
    if (panel && !panel.open) panel.open = true;
  };
  doc.addEventListener("focusin", revealFocused);
  refresh();
  const dispose = () => {
    observer.disconnect();
    win.cancelAnimationFrame(frame);
    media.removeEventListener("change", schedule);
    doc.removeEventListener("focusin", revealFocused);
    doc.querySelectorAll<HTMLDetailsElement>("details[data-mobile-filter-panel]").forEach(unwrap);
    installed.delete(doc);
  };
  installed.set(doc, dispose);
  return dispose;
}
