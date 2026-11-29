/** Calendar colours describe the existing day status, never duty eligibility. */
const states = [
  ["rota-day-empty", "No generated slots"],
  ["rota-day-ready", "Open slots; no flagged review"],
  ["rota-day-assigned", "All slots have assignments"],
  ["rota-day-review", "Needs review"],
  ["rota-day-hard", "Contains a hard block"],
] as const;

export function rotaCalendarStatusLabel(className: string): string {
  return states.find(([name]) => name === className)?.[1] ?? "Status not reported";
}

export function rotaCalendarKey(): string {
  return `<aside class="rota-calendar-key" aria-label="Rota calendar colour key">
    <p><strong>Day colours show status.</strong> Duty types and call levels are written on the cards. An assigned day still needs the usual safety review.</p>
    <ul>${states.map(([name, label]) => `<li><span class="rota-calendar-key__swatch ${name}" aria-hidden="true"></span>${label}</li>`).join("")}</ul>
  </aside>`;
}
