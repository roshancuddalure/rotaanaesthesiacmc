/** Presentation-only preferences. No API calls, saved form values or allocation state. */
export const TABLE_DENSITY_KEY = "duty_rota_table_density";
export type TableDensity = "comfortable" | "compact";

export function tableDensity(value: unknown): TableDensity {
  return value === "compact" ? "compact" : "comfortable";
}

/** Installs once for a document and follows the application's asynchronous page renders. */
export function installInterfaceExperience(doc: Document = document): () => void {
  const existing = installed.get(doc);
  if (existing) return existing;
  const win = doc.defaultView;
  if (!win) return () => {};
  let density: TableDensity = "comfortable";
  try { density = tableDensity(win.localStorage.getItem(TABLE_DENSITY_KEY)); } catch { /* Storage is optional. */ }
  const applyDensity = () => { doc.documentElement.dataset.tableDensity = density; };
  applyDensity();
  let frame = 0;
  const refresh = () => {
    const view = doc.getElementById("view-root");
    if (view) {
      const hasTable = !!view.querySelector("table");
      let tools = view.querySelector<HTMLElement>("[data-interface-display]");
      if (!hasTable) tools?.remove();
      else if (!tools) {
        tools = doc.createElement("div");
        tools.className = "interface-display-tools";
        tools.dataset.interfaceDisplay = "";
        tools.innerHTML = `<span>Table spacing</span><div role="group" aria-label="Table spacing"><button type="button" data-table-density="comfortable">Comfortable</button><button type="button" data-table-density="compact">Compact</button></div><span class="visually-hidden" role="status" data-density-status></span>`;
        view.prepend(tools);
      }
      tools?.querySelectorAll<HTMLButtonElement>("[data-table-density]").forEach(button => {
        const pressed = String(button.dataset.tableDensity === density);
        if (button.getAttribute("aria-pressed") !== pressed) button.setAttribute("aria-pressed", pressed);
      });
    }
    doc.querySelectorAll<HTMLElement>("[data-required-indicator]").forEach(marker => {
      const label = marker.closest("label");
      if (!label?.control?.hasAttribute("required")) marker.remove();
    });
    // Native `required` remains the source of truth. Do not infer application validation.
    doc.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>("input[required], select[required], textarea[required]").forEach(field => {
      // Wrapped native labels are associated without an id (as in member and
      // posting editors). `labels` covers both those and explicit `for` labels.
      if (field.type === "hidden") return;
      const label = [...(field.labels ?? [])].find(item => !item.querySelector("[data-required-indicator]"));
      if (!label || /\*|\brequired\b/i.test(label.textContent ?? "")) return;
      const indicator = doc.createElement("span");
      indicator.dataset.requiredIndicator = "";
      indicator.className = "field-required-indicator";
      indicator.textContent = " (required)";
      // The native required property is already announced by assistive technology.
      indicator.setAttribute("aria-hidden", "true");
      label.append(indicator);
    });
    // Read-only is an actual browser state. Never infer optional fields or
    // permission rules from missing `required` or from a disabled action.
    doc.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea").forEach(field => {
      if (field.type === "hidden") return;
      const label = field.labels?.[0];
      if (!label) return;
      const marker = label.querySelector<HTMLElement>("[data-readonly-indicator]");
      if (!field.readOnly) { marker?.remove(); return; }
      if (marker || /\bread[ -]?only\b/i.test(label.textContent ?? "")) return;
      const indicator = doc.createElement("span");
      indicator.dataset.readonlyIndicator = "";
      indicator.className = "field-required-indicator";
      indicator.textContent = " (read only)";
      indicator.setAttribute("aria-hidden", "true");
      label.append(indicator);
    });
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); });
  };
  const onClick = (event: Event) => {
    const target = event.target instanceof win.Element ? event.target.closest<HTMLButtonElement>("[data-table-density]") : null;
    if (!target || !target.closest("[data-interface-display]")) return;
    density = tableDensity(target.dataset.tableDensity);
    applyDensity();
    try { win.localStorage.setItem(TABLE_DENSITY_KEY, density); } catch { /* Preference still works in memory. */ }
    refresh();
    const status = target.closest("[data-interface-display]")?.querySelector("[data-density-status]");
    if (status) status.textContent = `${density === "compact" ? "Compact" : "Comfortable"} table spacing selected. Data and assignments are unchanged.`;
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== TABLE_DENSITY_KEY) return;
    density = tableDensity(event.newValue); applyDensity(); refresh();
  };
  const observer = new win.MutationObserver(schedule);
  observer.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["readonly", "required"] });
  doc.addEventListener("click", onClick);
  win.addEventListener("storage", onStorage);
  refresh();
  const dispose = () => {
    observer.disconnect();
    win.cancelAnimationFrame(frame);
    doc.removeEventListener("click", onClick);
    win.removeEventListener("storage", onStorage);
    doc.querySelectorAll("[data-interface-display], [data-required-indicator], [data-readonly-indicator]").forEach(item => item.remove());
    installed.delete(doc);
  };
  installed.set(doc, dispose);
  return dispose;
}

const installed = new WeakMap<Document, () => void>();
