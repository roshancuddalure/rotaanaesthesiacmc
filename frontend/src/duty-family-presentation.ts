import { esc } from "./ui";
/** Presentation only: fixed duty-family labels and accents. Never used for allocation or safety. */
export const DUTY_FAMILY_LABELS = {
  "main": "Main",
  "cb": "CB",
  "rc": "RC",
  "caesar": "Caesar",
  "pac": "PAC",
  "shift": "Shift",
  "chad": "CHAD",
  "cart": "CART",
  "schell": "Schell",
  "floating": "Floating consultant",
  "fifth_call": "5th Call",
  "ruhsa": "RUHSA",
  "paeds": "Paeds",
  "neuro": "Neuro"
} as const;
export type DutyFamily = keyof typeof DUTY_FAMILY_LABELS;
// Explicit current vocabulary: an unknown future code stays unknown rather than guessing by prefix.
const DUTY_FAMILIES: Readonly<Record<string, DutyFamily>> = {
  "MAIN_1ST_24HR": "main",
  "MAIN_1ST_CO_24HR": "main",
  "MAIN_2ND_24HR": "main",
  "MAIN_3RD_24HR": "main",
  "MAIN_4TH_24HR": "main",
  "MAIN_CO3RD_24HR": "main",
  "MAIN_CO4TH_24HR": "main",
  "CB_1ST_24HR": "cb",
  "CB_3RD_24HR": "cb",
  "CB_4TH_24HR": "cb",
  "CB_CO3RD_24HR": "cb",
  "CB_CO4TH_24HR": "cb",
  "CB_CO_12HR": "cb",
  "CB_PAEDS": "cb",
  "CAESAR_A_12HR": "caesar",
  "CAESAR_B_24HR": "caesar",
  "RC_1ST_A_24HR": "rc",
  "RC_1ST_B_24HR": "rc",
  "RC_2ND_24HR": "rc",
  "RC_3RD_24HR": "rc",
  "RC_4TH_24HR": "rc",
  "RC_CO3RD_24HR": "rc",
  "RC_CO4TH_24HR": "rc",
  "RC_12HR": "rc",
  "RC_CO_12HR": "rc",
  "SCHELL_24HR": "schell",
  "FLOATING_24HR": "floating",
  "FIFTH_CALL": "fifth_call",
  "CART": "cart",
  "PAC": "pac",
  "RC_3RD_CALL_A": "rc",
  "RC_3RD_CALL_B": "rc",
  "MAIN_PAC_PG": "pac",
  "MAIN_PAC_SR": "pac",
  "MAIN_PAC_SR_A": "pac",
  "MAIN_PAC_SR_B": "pac",
  "MAIN_PAC_3RD": "pac",
  "MAIN_PAC_SENIOR": "pac",
  "RC_PAC_SR": "pac",
  "RC_PAC_SR_A": "pac",
  "RC_PAC_SR_B": "pac",
  "RC_PAC_3RD": "pac",
  "RC_PAC_SENIOR": "pac",
  "MAIN_SHIFT": "shift",
  "RC_SHIFT": "shift",
  "PB_SHIFT": "shift",
  "SHIFT": "shift",
  "CHAD": "chad",
  "RUHSA": "ruhsa",
  "PAEDS_CALL": "paeds",
  "NEURO_DEPT": "neuro"
};
export function dutyFamily(value: unknown): DutyFamily | null {
  const raw = String(value ?? "");
  return Object.prototype.hasOwnProperty.call(DUTY_FAMILIES, raw) ? DUTY_FAMILIES[raw] : null;
}
/** The caller's returned label is always retained; unknown codes remain exact and escaped. */
export function dutyFamilyLabel(code: unknown, label?: string): string {
  const raw = String(code ?? "");
  const family = dutyFamily(raw);
  return `<span class="duty-family-label" data-duty-family="${family ?? "unknown"}">${esc(label ?? raw)}</span>`;
}
export function dutyFamilyKey(codes?: readonly string[]): string {
  const shown = codes ? new Set(codes.map(dutyFamily).filter((value): value is DutyFamily => value !== null)) : null;
  const entries = Object.entries(DUTY_FAMILY_LABELS).filter(([family]) => !shown || shown.has(family as DutyFamily));
  if (!entries.length) return "";
  return `<aside class="duty-family-key" aria-label="Duty family colour key"><p><strong>Duty family colours.</strong> Labels identify the family; these accents do not indicate eligibility, assignment or safety. Day colours and safety badges have their own status key.</p><ul>${entries.map(([family,label]) => `<li>${dutyFamilyLabel(Object.keys(DUTY_FAMILIES).find(code => DUTY_FAMILIES[code] === family),label)}</li>`).join("")}</ul></aside>`;
}
