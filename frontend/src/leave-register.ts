/** Leave register version 2: yearly workbook download, compare-then-apply sync, logged history and undo.
 * Separate from the monthly leave entry sheet and its import. */
import { downloadLeaveRegister, request, requestMultipartJSON } from "./services/api";
import { workspaceDialog } from "./member-workspace";
import { badge, esc, formatDateRange, importSummary, type Tone } from "./ui";
import { formatAuditTimestamp } from "./audit-time";

type Change = { person: string; level: string; kind: "added" | "removed" | "kept"; starts_on: string; ends_on: string; days: number; detail: string };
type Summary = {
  added_days: number; removed_days: number; kept_days: number; people_changed: number; people_unchanged: number;
  members: number; problems?: { row: number; name: string; message: string }[]; notices?: string[]; warnings?: string[];
  register_downloaded_at?: string; register_downloaded_by?: string; baseline_updated_at?: string;
};
type Sync = {
  id: string; year: number; filename: string; file_sha256: string; status: string; summary: Summary;
  uploaded_by: string; uploaded_at: string; applied_by: string | null; applied_at: string | null;
  undone_by: string | null; undone_at: string | null; operations: number; changes?: Change[];
};

const IST = "Asia/Kolkata";
const when = (value: string | null) => value ? formatAuditTimestamp(value, IST) : "—";
const STATUS: Record<string, [string, Tone]> = {
  previewed: ["Compared, not applied", "info"], applied: ["Applied", "success"], undone: ["Undone", "neutral"],
  problems: ["Has problems", "danger"], stale: ["Out of date", "warning"], expired: ["Expired", "neutral"],
};
const KIND: Record<Change["kind"], [string, Tone]> = {
  added: ["Added", "success"], removed: ["Removed", "danger"], kept: ["Software change kept", "info"],
};
const status = (value: string) => badge(...(STATUS[value] ?? [value, "neutral"] as [string, Tone]));

function changesTable(changes: Change[]): string {
  if (!changes.length) return `<p>No leave differs between this file and the software.</p>`;
  return `<div class="table-scroll"><table class="data-table"><thead><tr><th scope="col">Change</th><th scope="col">Member</th>
    <th scope="col">Level</th><th scope="col">Dates</th><th scope="col">Days</th><th scope="col">Detail</th></tr></thead><tbody>
    ${changes.map(c => `<tr><td>${badge(...KIND[c.kind])}</td><td>${esc(c.person)}</td><td>${esc(c.level || "—")}</td>
      <td>${esc(formatDateRange(c.starts_on, c.ends_on))}</td><td>${c.days}</td><td>${esc(c.detail)}</td></tr>`).join("")}
    </tbody></table></div>`;
}

function syncDetail(sync: Sync): string {
  const s = sync.summary;
  const list = (title: string, items: string[] | undefined, tone: string) => items?.length
    ? `<div class="limits-notice limits-notice--${tone}"><strong>${esc(title)}</strong><ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul></div>` : "";
  return `
    <p>${status(sync.status)} <strong>${esc(sync.filename)}</strong> · register ${sync.year}</p>
    <p>Uploaded ${esc(when(sync.uploaded_at))} by ${esc(sync.uploaded_by)}${sync.applied_at ? ` · applied ${esc(when(sync.applied_at))} by ${esc(sync.applied_by)}` : ""}${sync.undone_at ? ` · undone ${esc(when(sync.undone_at))} by ${esc(sync.undone_by)}` : ""}</p>
    <p class="muted">This file was downloaded ${esc(when(s.register_downloaded_at ?? null))} by ${esc(s.register_downloaded_by ?? "—")}; compared against its contents as of ${esc(when(s.baseline_updated_at ?? null))}. File fingerprint ${esc(sync.file_sha256.slice(0, 12))}.</p>
    ${importSummary([
      { label: "days added", count: s.added_days, tone: "success" }, { label: "days removed", count: s.removed_days },
      { label: "people changed", count: s.people_changed }, { label: "people unchanged", count: s.people_unchanged },
      { label: "software changes kept", count: s.kept_days, tone: "info" },
      { label: "problems", count: s.problems?.length ?? 0, tone: s.problems?.length ? "danger" : undefined },
    ])}
    ${list("Fix these in the file, then upload it again. Nothing was changed.", s.problems?.map(p => p.message), "error")}
    ${list("Check before applying", s.warnings, "warning")}
    ${list("Notes", s.notices, "info")}
    ${changesTable(sync.changes ?? [])}`;
}

export function openLeaveRegister(initialYear: number, changed: () => void) {
  const dialog = workspaceDialog("Leave register (version 2)", "mw-import");
  let year = initialYear, busy = false, current: Sync | null = null;
  const years = [initialYear - 1, initialYear, initialYear + 1];
  dialog.innerHTML = `<header class="mw-header"><div><h2>Leave register · version 2</h2>
      <p>Yearly Excel register in the department's format. Upload it to compare with the software and apply only the edits.</p></div>
      <button type="button" data-register-close>Close</button></header>
    <div class="mw-content">
      <section aria-labelledby="register-step-1"><h3 id="register-step-1">1. Download the register</h3>
        <label>Year <select data-register-year>${years.map(y => `<option value="${y}" ${y === year ? "selected" : ""}>${y}</option>`).join("")}</select></label>
        <button type="button" class="primary" data-register-download>Download leave register</button>
        <p class="muted">Contains every active member, a Level dropdown on the Names sheet and the full-day leave already in the software for that year.</p>
      </section>
      <section aria-labelledby="register-step-2"><h3 id="register-step-2">2. Upload the filled register</h3>
        <input type="file" accept=".xlsx,.xlsm" data-register-file aria-label="Filled leave register">
        <button type="button" data-register-compare>Compare with software</button>
        <p class="muted">Every member and day is compared with what this file held when downloaded or last synced. Nothing changes until you apply.</p>
        <div data-register-result aria-live="polite"></div>
      </section>
      <section aria-labelledby="register-step-3"><h3 id="register-step-3">Sync history</h3>
        <div data-register-history></div>
      </section>
      <p role="alert" data-register-error></p>
    </div>`;
  const $ = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const error = $("[data-register-error]"), result = $("[data-register-result]"), history = $("[data-register-history]");
  const lock = (value: boolean) => { busy = value; dialog.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLSelectElement>("button,input,select").forEach(c => { c.disabled = value; }); };
  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    lock(true); error.textContent = "";
    try { await task(); } catch (caught) { error.textContent = caught instanceof Error ? caught.message : "The request failed."; }
    finally { if (dialog.isConnected) lock(false); }
  };
  const showResult = (sync: Sync) => {
    current = sync;
    const canApply = sync.status === "previewed" && (sync.summary.added_days + sync.summary.removed_days) > 0;
    result.innerHTML = `${syncDetail(sync)}${canApply ? `
      <label><input type="checkbox" data-register-confirm> I reviewed these changes. Apply ${sync.summary.added_days} added and ${sync.summary.removed_days} removed day(s).</label>
      <button type="button" class="primary" data-register-apply disabled>Apply changes</button>` : sync.status === "previewed" ? `<p>Nothing to apply: the software already matches this file.</p>` : ""}`;
    const confirm = result.querySelector<HTMLInputElement>("[data-register-confirm]");
    confirm?.addEventListener("change", () => { result.querySelector<HTMLButtonElement>("[data-register-apply]")!.disabled = !confirm.checked; });
  };
  const loadHistory = async () => {
    const rows = await request<Sync[]>(`/api/v1/leave/register/syncs?year=${year}`);
    const latestApplied = rows.find(r => r.status === "applied")?.id;
    history.innerHTML = rows.length ? `<div class="table-scroll"><table class="data-table"><thead><tr>
        <th scope="col">Uploaded (IST)</th><th scope="col">File</th><th scope="col">By</th><th scope="col">Status</th>
        <th scope="col">Added / removed days</th><th scope="col">Applied (IST)</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(when(r.uploaded_at))}</td><td>${esc(r.filename)}</td><td>${esc(r.uploaded_by)}</td><td>${status(r.status)}</td>
        <td>${r.summary.added_days} / ${r.summary.removed_days}</td>
        <td>${r.applied_at ? `${esc(when(r.applied_at))} by ${esc(r.applied_by)}` : "—"}${r.undone_at ? `<br>Undone ${esc(when(r.undone_at))} by ${esc(r.undone_by)}` : ""}</td>
        <td><button type="button" data-register-view="${esc(r.id)}">View</button>
          ${r.id === latestApplied ? `<button type="button" data-register-undo="${esc(r.id)}">Undo</button>` : ""}</td></tr>`).join("")}
      </tbody></table></div>` : `<p>No uploads for ${year} yet.</p>`;
  };
  dialog.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-register-close]")) { if (!busy) { dialog.close(); dialog.remove(); } return; }
    if (target.closest("[data-register-download]")) void run(async () => {
      const { blob, filename } = await downloadLeaveRegister(year);
      const url = URL.createObjectURL(blob), link = document.createElement("a");
      link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    if (target.closest("[data-register-compare]")) void run(async () => {
      const file = $<HTMLInputElement>("[data-register-file]").files?.[0];
      if (!file) throw new Error("Choose the filled leave register first.");
      const body = new FormData(); body.append("file", file);
      showResult(await requestMultipartJSON<Sync>("/api/v1/leave/register/preview", body));
      await loadHistory();
    });
    if (target.closest("[data-register-apply]") && current) void run(async () => {
      const applied = await request<Sync>(`/api/v1/leave/register/syncs/${current!.id}/apply`, { method: "POST" });
      showResult({ ...applied });
      result.insertAdjacentHTML("afterbegin", `<div class="limits-notice limits-notice--info" role="status">Applied ${esc(when(applied.applied_at))}. New days are pending approval; removed days were cancelled.</div>`);
      await loadHistory(); changed();
    });
    const view = target.closest<HTMLElement>("[data-register-view]");
    if (view) void run(async () => { showResult(await request<Sync>(`/api/v1/leave/register/syncs/${view.dataset.registerView}`)); result.scrollIntoView({ block: "start" }); });
    const undo = target.closest<HTMLElement>("[data-register-undo]");
    if (undo && window.confirm("Undo this sync? Leave it created is cancelled and leave it changed is restored.")) void run(async () => {
      const undone = await request<Sync>(`/api/v1/leave/register/syncs/${undo.dataset.registerUndo}/undo`, { method: "POST" });
      showResult(undone); await loadHistory(); changed();
    });
  });
  $<HTMLSelectElement>("[data-register-year]").addEventListener("change", event => {
    year = Number((event.target as HTMLSelectElement).value); result.innerHTML = ""; current = null; void run(loadHistory);
  });
  dialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.showModal();
  void run(loadHistory);
}
