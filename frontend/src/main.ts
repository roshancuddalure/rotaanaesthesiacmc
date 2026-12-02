import {monthlyStatisticsPlaceholder, mountMonthlyStatistics} from "./monthly-duty-statistics";
import { installInterfaceExperience } from "./interface-experience";
import { installWorkspaceOrientation } from "./workspace-orientation";
import { installMobileFilterPanels } from "./mobile-filter-panel";
import { dutyFamilyLabel, dutyFamilyKey } from "./duty-family-presentation";
import "./duty-family-presentation.css";
import { rotaCalendarKey, rotaCalendarStatusLabel } from "./rota-calendar-key";
import { reviewState, reportedSafetyCount, reviewStatusKey, unitDistribution } from './review-presentation';
import { installReviewSlotAccessibility } from './review-slot-accessibility';
import { installListPagination } from "./list-pagination";
import { installTableReadability } from "./table-readability";
import { dutyImpacts, otImpact } from "./leave-impact-view";
import { createMappingReferenceDetails } from "./mapping-reference-details";
import { saveUnitSettingsWithRecovery } from "./unit-settings-recovery";
import { bindUnitModalAccessibility } from "./unit-modal-accessibility";
import { bindLeaveCalendarFocus } from "./leave-calendar-focus";
import { leaveSessionLabel } from "./leave-session-label";
import { installLeaveDaySelection } from "./leave-day-selection";
import { renderLeaveCoverage, renderUnitLeaveBasis, renderLeaveAttributionWarnings, renderUnitLeaveOverview } from "./leave-counting-basis";
import { decorativeIcon } from "./decorative-icons";
import { bindConnectionStatus } from './connection-status';
import { shareableDiagnostics } from './diagnostics-summary';
import { announceToast } from './ui-feedback';
import { formatAuditTimestamp } from './audit-time';
import { bindUnitBoardFilters, refreshUnitBoardFilters } from './unit-board-filters';
import { resetUnitMemberLists, unitMemberList, filterUnitMemberLists, activateUnitMemberList } from './unit-member-lists';
import { renderAnalysisBars, installDeferredAnalysisCharts } from './analysis-charts';
import { installManualScrollRestoration, routeFromHash, guideSectionFromHash, writeRoute, restoreViewScroll } from './navigation-history';
import { installShellOverlayAccessibility } from './shell-accessibility';
import { installFrontendRuntime, markFrontendReady, safeLocalStorage, isValidWorkingMonth, frontendBuildIdentity } from './frontend-runtime';
import { openRotaCompute, openAutoassign, renderComputeSettings } from "./rota-compute";
import { renderOtCalendar, otCalendarHasUnsavedChanges, otCalendarIsSaving, disposeOtCalendarPage } from "./ot-calendar";
import { openMonthlyLeaveApproval } from "./leave-approval";
import { openLeaveRegister } from "./leave-register";
import { openExtraDuty, openFillAll, overLimitTable, auditReportLinks, renderUnitFallbacks, prepareUnitFallbackReadback } from "./extra-duty";
import { balanceStageHtml, openBalanceDuties } from "./balance-duties";
import { installSuperadminActions, superadminSlotAction, publishAnywayControl, publishOverrideNotice, openPublishAnyway } from "./superadmin";
import { preference as computePreference } from "./compute-device";
import { openRecordEditor } from "./record-workspace";
import { openOperationalImport, type NestedReferenceChange } from "./operational-import";
import { openUnitRegistry, openReferenceCatalog, openMappingCreator } from "./reference-workspace";
import { openMemberWorkspace, openMemberCsvImport, type ProfileParentLifecycle } from "./member-workspace";
/**
 * Duty Rota single-page app (framework-free TypeScript + Vite).
 *
 * Architecture in one paragraph: all UI lives in this file. Module-level `let` variables hold
 * the state for every screen (selected month, loaded API payloads, filters, modal ids). Each
 * screen has an async `renderXxx()` that fetches what it needs through `./services/api` and
 * rebuilds `#view-root` with `innerHTML` template strings. User actions are handled by a few
 * delegated listeners registered in `bindViewEvents()` (submit / click / change / input on
 * `viewRoot`, plus some on `document`), which dispatch on element ids and `data-*` attributes.
 *
 * Map of the file (search for the function names):
 * - UX helpers: toast, sidebar, focus/viewport preservation, `confirmAction`.
 * - Global state block (after `const app = appRoot`).
 * - Navigation: `NAV_ITEMS`, `navigateToView()` and permitted hash routes restored on refresh.
 * - Shell & auth: `renderShell`, `renderLogin`, `renderSignInForm`, `renderForgotForm`.
 * - Screens: renderOverview, renderAnalysis (+ tab renderers), renderMembers, renderLeave,
 *   renderUnitManagement (+ unit import), renderRotaRules, renderCallClusters,
 *   renderRotaSetup, renderRotaTemplate (+ day modal, statistics), renderRotaReview,
 *   renderRotaPublish, renderAccounts, renderDiagnostics, renderUserGuide, renderMappings,
 *   renderImports.
 * - Event wiring: `bindViewEvents()` (very large, grouped by form id / data attribute).
 * - Startup: `boot()` -> `bootApp()`.
 *
 * Rule for contributors: every server-provided string interpolated into HTML must go through
 * `escapeHtml()` - several places currently do not (handbook S5).
 */
import "./styles.css";
import "./premium-theme.css";
import "./interface-upgrade.css";
import "./mobile-filter-panel.css";
import "./members-premium.css";
import { mountMemberImport, resetMemberImport } from "./member-import";
import { onDataChange } from "./data-sync";
import { mountWorkflowImportHistory } from "./workflow-import-history";
import { mountMemberImportHistory } from "./member-import-history";
import { badge, callLevelDisplayLabel, codeLabel, emptyState, formatDate, formatDateRange, formatMonth, nextStep, pageSkeleton, retainActionFocus } from "./ui";
import { mountPastDuties } from "./past-duties";
import { reviewAndApply } from "./admin-preview";
import { openArchiveAll } from "./member-bulk";
import { confirmAdminDelete } from "./admin-delete";
import { openMemberProfile } from "./member-profile";
import { renderRotaRulesPage, rotaRulesHasUnsavedChanges, disposeRotaRulesPage } from "./rota-rules";
import { renderLimitsPage, limitsHasUnsavedChanges, disposeLimitsPage, limitsSpreadDebrief, UNEVEN_DUTIES_WARNING } from "./limits";
import {
  type AdminMapping,
  type AnalysisDashboard,
  type AnalysisManualReview,
  type AnalysisPerson,
  type AnalysisPreflight,
  type CallCluster,
  type DepartmentMember,
  type CleanupMembersResult,
  type CallLevelPrefillResult,
  type RosterReconciliationResult,
  type HistoricalImportStatus,
  type InvalidMembersResult,
  type LeaveCalendar,
  type LeaveDayEntry,
  type LeaveImportPreview,
  type LeavePressure,
  type LeaveRequest,
  type MappingOptions,
  type MappingType,
  type MemberAudit,
  type RotaAutoFillMonth,
  type RotaAssignmentOption,
  type RotaCandidate,
  type RotaCandidateMonth,
  type RotaCandidateSlot,
  type RotaPublishChecklistItem,
  type RotaPublishMonth,
  type RotaReviewMonth,
  type RotaSafetyPerson,
  type RotaSafetyMonth,
  type RotaSetupMonth,
  type RotaSlotAssignment,
  type RotaTemplateAllocationStatistics,
  type RotaTemplateMonth,
  type UnitAssignment,
  type UnitAssignmentImportPreview,
  type UnitImportResolution,
  type UnitCallMinimum,
  type UnitManagementMonth,
  type UnitRead,
  type UserAccount,
  archiveMember,
  addMemberDesignation,
  addMemberAlias,
  acceptRotaReviewIssue,
  approveRotaExchange,
  assignRotaSlot,
  clearRotaTemplateCache,
  cleanupInvalidMembers,
  clearRotaAssignment,
  clearAuthToken,
  cancelLeaveRequest,
  changePassword,
  clonePreviousRotaSetupScope,
  createCallCluster,
  createMember,
  createMapping,
  createLeaveRequest,
  createUnitAssignment,
  createUserAccount,
  downloadRotaExport,
  downloadRotaReviewExport,
  downloadElectiveMembersExport,
  downloadLeaveEntrySheet,
  downloadRotaTemplateCallWiseExport,
  downloadRotaTemplateEagleEyeExport,
  forgotPassword,
  issueAccountRecoveryCode,
  downloadPreviewIssues,
  getAnalysisDashboard,
  getAnalysisManualReview,
  getAnalysisPreflight,
  getCallClusterMembers,
  getCallClusters,
  getCurrentUser,
  getDiagnosticsSummary,
  getInvalidMembers,
  getLeaveCalendar,
  getLeavePressure,
  getLeaveRequests,
  getMappingOptions,
  getMappings,
  getRotaAutoFillMonth,
  getRotaCandidateMonth,
  getRotaSlotCandidates,
  getRotaPublishMonth,
  getRotaReviewMonth,
  getRotaSafetyMonth,
  getRotaSetupMonth,
  getRotaTemplateAllocationStatistics,
  getRotaTemplateMonth,
  getHistoricalImportStatus,
  getMemberAudit,
  getMembers,
  getUnitManagementMonth,
  listUserAccounts,
  prefillCallLevels,
  previewLeaveImport,
  previewUnitAssignmentImport,
  resetPassword,
  reconcileTrustedRoster,
  restoreMember,
  runHistoricalImport,
  scanHistoricalMappings,
  signIn,
  updateLeaveRequest,
  updateCallCluster,
  updateCallClusterMembers,
  updateCurrentUserProfile,
  updateMapping,
  updateMember,
  updateRotaSetupScope,
  updateUnitSettings,
  updateUnitAssignment,
  applyLeaveImport,
  applyUnitAssignmentImport,
  generateRotaTemplate,
  publishRotaMonth,
  rejectRotaExchange,
  requestRotaExchange,
} from "./services/api";

function computeEngineLabel() {
  const p = computePreference();
  if (!p.enabled || p.mode === "server") return "Compute: Server · change";
  return p.mode === "local_gpu" ? "Compute: this GPU (pilot) · change" : "Compute: Automatic · change";
}

/* ============================================================
   UX Helpers — Toast, Sidebar, Focus Preservation
   ============================================================ */

function showToast(message: string, type: "success" | "error" | "warning" | "info" = "info") {
  const recovery = document.getElementById('session-expiry-recovery');
  if (recovery && type === 'error') {
    if (![...recovery.querySelectorAll('[data-session-error]')].some(item => item.textContent === message)) {
      const notice = document.createElement('p');
      notice.dataset.sessionError = '';
      notice.setAttribute('role', 'alert');
      notice.textContent = message;
      recovery.querySelector('details')?.append(notice);
    }
    const disclosure = recovery.querySelector('details');
    if (disclosure) disclosure.open = true;
    return;
  }
  announceToast(message, type);
}

function setButtonLoading(button: HTMLElement | null, loading: boolean, originalText?: string) {
  if (!button) return;
  if (loading) {
    button.setAttribute("data-original-text", button.textContent || "");
    button.innerHTML = '<span class="spinner"></span> Loading…';
    button.setAttribute("disabled", "true");
  } else {
    button.textContent = originalText || button.getAttribute("data-original-text") || "Done";
    button.removeAttribute("disabled");
  }
}

function resetButton(button: HTMLElement | null) {
  if (!button) return;
  const original = button.getAttribute("data-original-text");
  if (original) button.textContent = original;
  button.removeAttribute("disabled");
}

let sidebarOpen = false;

function toggleSidebar(force?: boolean) {
  const sidebar = document.querySelector<HTMLElement>(".sidebar");
  const overlay = document.querySelector<HTMLElement>(".sidebar-overlay");
  const focusWasInSidebar = sidebar?.contains(document.activeElement);
  const wasOpen = sidebarOpen;
  const mobile = window.innerWidth <= 768;
  sidebarOpen = mobile && (force !== undefined ? force : !sidebarOpen);
  sidebar?.classList.toggle("open", sidebarOpen);
  overlay?.classList.toggle("active", sidebarOpen);
  document.body.style.overflow = sidebarOpen ? "hidden" : "";
  document.getElementById('sidebar-toggle')?.setAttribute('aria-expanded', String(sidebarOpen));
  const modalSidebar = sidebarOpen;
  if (sidebar) sidebar.inert = mobile && !sidebarOpen;
  document.querySelectorAll<HTMLElement>('.content, .mobile-bottom-nav').forEach((region) => { region.inert = modalSidebar; });
  if (modalSidebar) {
    sidebar?.setAttribute('role', 'dialog');
    sidebar?.setAttribute('aria-modal', 'true');
    sidebar?.setAttribute('aria-label', 'Main navigation');
  } else {
    sidebar?.removeAttribute('role');
    sidebar?.removeAttribute('aria-modal');
    sidebar?.removeAttribute('aria-label');
  }
  if (sidebarOpen && !wasOpen) sidebar?.querySelector<HTMLElement>('button, a[href]')?.focus();
  else if (mobile && !sidebarOpen && focusWasInSidebar) document.getElementById('sidebar-toggle')?.focus();
}

function closeSidebarOnMobile() {
  if (window.innerWidth <= 768) toggleSidebar(false);
}

let lastFocusedId = "";

function saveFocus() {
  const el = document.activeElement as HTMLElement | null;
  if (el?.id) lastFocusedId = el.id;
}

function restoreFocus() {
  if (!lastFocusedId) return;
  const el = document.getElementById(lastFocusedId);
  if (el) el.focus();
}

type ViewportSnapshot = {
  scrollX: number;
  scrollY: number;
  focusedId: string;
};

function captureViewport(): ViewportSnapshot {
  const el = document.activeElement as HTMLElement | null;
  return {
    scrollX: window.scrollX,
    scrollY: window.scrollY,
    focusedId: el?.id ?? "",
  };
}

function restoreViewport(snapshot: ViewportSnapshot): void {
  window.requestAnimationFrame(() => {
    window.scrollTo(snapshot.scrollX, snapshot.scrollY);
    if (snapshot.focusedId) {
      document.getElementById(snapshot.focusedId)?.focus({ preventScroll: true });
    }
  });
}

async function preserveViewport<T>(work: () => Promise<T> | T): Promise<T> {
  const snapshot = captureViewport();
  try {
    return await work();
  } finally {
    restoreViewport(snapshot);
  }
}

function confirmAction(message: string): boolean {
  return window.confirm(message);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      reject(new Error(`${label} took too long to load. This screen stopped waiting; the server may still be processing the read. No saved duties were changed by this read. Refresh this view to try again.`));
    }, ms);
    promise
      .then((value) => {
        window.clearTimeout(timeout);
        resolve(value);
      })
      .catch((error: unknown) => {
        window.clearTimeout(timeout);
        reject(error);
      });
  });
}

installFrontendRuntime();
installManualScrollRestoration();
installShellOverlayAccessibility();
// Superadmin allocation buttons (docs/superadmin_override_contract.md §3); refresh the page they were on.
installSuperadminActions({
  role: () => currentUser?.role,
  onAllocated: () => {
    closeRotaDayModal();
    closeRotaReviewSlotModal();
    if (activeView === "rota-review") void renderRotaReview().finally(() => void refreshWorkflowTracker());
    else if (activeView === "rota-template") void renderRotaTemplate().finally(() => void refreshWorkflowTracker());
  },
  publishContext: () => (rotaPublish ? { month: rotaPublishMonth, checklist: rotaPublish } : null),
  onPublished: (result) => {
    rotaPublish = result;
    if (activeView === "rota-publish") void renderRotaPublish().finally(() => void refreshWorkflowTracker());
  },
});

const appRoot = document.querySelector<HTMLDivElement>("#app");

if (!appRoot) {
  throw new Error("App root not found");
}

const app = appRoot;

/* ---- Global UI state (one block per screen). Months are "YYYY-MM" strings; note that
   `new Date().toISOString()` is UTC, so in IST the default month flips 5.5h late (handbook D4). ---- */
let mappings: AdminMapping[] = [];
let options: MappingOptions = { duty_types: [], mapping_types: [] };
let activeMappingType: MappingType | "all" = "all";
let mappingSearch = "";
let mappingReferenceDetails: ReturnType<typeof createMappingReferenceDetails> | null = null;
let mappingReferenceOwnerCurrent: (() => boolean) | null = null;
let mappingReferenceRetrying = false;
let mappingLoadSequence = 0;
let mappingLoadError = '';
const mappingDraftIds = new Set<string>();
let mappingScanPending = false;
let mappingScanSequence = 0;
let mappingScanConfirmed = false;
const mappingScanControls = new Map<HTMLInputElement | HTMLSelectElement | HTMLButtonElement, boolean>();
const mappingSavePending = new Map<string, {token: symbol; controls: Map<HTMLInputElement | HTMLSelectElement | HTMLButtonElement, boolean>}>();
let analysis: AnalysisDashboard | null = null;
let analysisManualReview: AnalysisManualReview | null = null;
let analysisPreflight: AnalysisPreflight | null = null;
let members: DepartmentMember[] = [];
let invalidMembers: InvalidMembersResult = { count: 0, people: [] };
let memberAudit: MemberAudit | null = null;
let memberSearch = "";
let memberStatusFilter: "all" | "active" | "historical" | "archived" | "inactive" = "active";
let memberPositionFilter = "all";
let memberCallLevelFilter = "all";
let memberFilterPanelOpen: boolean | null = null;
let memberAddPanelOpen: boolean | null = null;
let memberAddDraft = "";
let memberCreatePending: { name: string } | null = null;
let memberSort = "name";
let memberSortDirection: "asc" | "desc" = "asc";
let leaveMonth = storedWorkingMonth();
let leaveCalendar: LeaveCalendar | null = null;
let leaveCalendarView: "month" | "list" = "month";
let leaveRequests: LeaveRequest[] = [];
let leavePressure: LeavePressure | null = null;
let leaveImportPreview: LeaveImportPreview | null = null;
let leaveImportFile: File | null = null;
let unitMonth = storedWorkingMonth();
let unitManagement: UnitManagementMonth | null = null;
let unitImportPreview: UnitAssignmentImportPreview | null = null;
let unitImportFile: File | null = null;
let unitImportReplaceExisting = false;
type UnitImportFilter =
  | "all"
  | "matched"
  | "auto_assignable"
  | "auto_resolved"
  | "review_suggested"
  | "needs_review"
  | "unresolved_member"
  | "unresolved_unit";
let unitImportFilter: UnitImportFilter = "all";
let unitBoardSearch = "";
let unitBoardCampus = "";
let unitBoardPostingsPage = 0;
let unitImportSearch = "";
let unitImportResolutions: Record<string, UnitImportResolution> = {};
let unitImportCorrectionRowKey: string | null = null;
let unitImportSearchDebounce: ReturnType<typeof window.setTimeout> | null = null;
let unitManagementLoadedMonth: string | null = null;
let unitManagementConfirmedAt: number | null = null;
let unitManagementRefreshError = "";
let units: UnitRead[] = [];
let unitAssignments: UnitAssignment[] = [];
let unitModalUnitId: string | null = null;
let unitModalSpecialPostingType: string | null = null;
let unitEditingAssignmentId: string | null = null;
let rotaSetupMonth = storedWorkingMonth();
let rotaSetup: RotaSetupMonth | null = null;
let rotaTemplateMonth = storedWorkingMonth();
let rotaTemplate: RotaTemplateMonth | null = null;
let rotaTemplateStats: RotaTemplateAllocationStatistics | null = null;
let rotaSafety: RotaSafetyMonth | null = null;
let rotaCandidates: RotaCandidateMonth | null = null;
let rotaAutoFill: RotaAutoFillMonth | null = null;
let rotaTemplateFastMode = safeLocalStorage.getItem("duty_rota_template_fast_mode") === "1";
type RotaTemplateOverviewMode = "calendar" | "short" | "statistics" | "detailed";
let rotaTemplateOverviewMode = (
  safeLocalStorage.getItem("duty_rota_template_overview_mode") as RotaTemplateOverviewMode | null
) ?? "calendar";
if (!["calendar", "short", "statistics", "detailed"].includes(rotaTemplateOverviewMode)) {
  rotaTemplateOverviewMode = "calendar";
}
type RotaDayModalViewMode = "full" | "compact" | "eagle";
let rotaDayModalViewMode = (
  safeLocalStorage.getItem("duty_rota_day_modal_view_mode") as RotaDayModalViewMode | null
) ?? "full";
if (!["full", "compact", "eagle"].includes(rotaDayModalViewMode)) {
  rotaDayModalViewMode = "full";
}
let rotaSuggestionsExpanded = safeLocalStorage.getItem("duty_rota_suggestions_expanded") === "1";
let rotaReviewMonth = storedWorkingMonth();
let rotaReview: RotaReviewMonth | null = null;
type RotaReviewFilter = "all" | "hard" | "open" | "warning" | "override";
let rotaReviewFilter: RotaReviewFilter = "all";
const reviewCandidateSlots = new Map<string, RotaCandidateSlot>();
const loadingReviewCandidateSlots = new Set<string>();
let exchangeSelectedAssignmentId = "";
const failedExchangeCandidateSlots = new Set<string>();
let rotaPublishMonth = storedWorkingMonth();
let rotaPublish: RotaPublishMonth | null = null;
const rejectedRotaCandidates = new Set<string>();
const loadingRotaCandidateSlots = new Set<string>();
const loadingRotaCandidateRequests = new Map<string, symbol>();
let currentUser: UserAccount | null = null;
let sessionRecoveryObserver: MutationObserver | undefined;
let accounts: UserAccount[] = [];
let callClusters: CallCluster[] = [];
let activeCallCluster: CallCluster | null = null;
// Bind surviving controls to immutable record IDs before their source cache is invalidated.
// Weak keys release the snapshot when a route replaces its rendered controls.
const renderedAnalysisPeople = new WeakMap<HTMLButtonElement, { id: string; ids: string[] }>();

onDataChange(() => {
  workflowStatus.delete(rotaPublishMonth);
  workflowFreshness.delete(rotaPublishMonth);
  workflowReadSeq++;
  if (analysis) {
    const byName = new Map<string, string>();
    analysis.people.forEach(person => {
      if (!byName.has(person.name)) byName.set(person.name, person.person_id);
    });
    const ids = analysis.people.map(person => person.person_id);
    document.querySelectorAll<HTMLButtonElement>('[data-analysis-person]').forEach(button => {
      const id = byName.get(button.dataset.analysisPerson ?? '');
      if (id) renderedAnalysisPeople.set(button, {id, ids});
    });
  }
  analysis = null;
  analysisManualReview = null;
  analysisPreflight = null;
  members = [];
  memberAudit = null;
  invalidateUnitManagementCache();
  rotaSetup = null;
  rotaTemplate = null;
  rotaTemplateStats = null;
  rotaSafety = null;
  rotaCandidates = null;
  rotaAutoFill = null;
  rotaReview = null;
  rotaPublish = null;
  reviewCandidateSlots.clear();
  failedExchangeCandidateSlots.clear();
  rejectedRotaCandidates.clear();
  // Refresh only after every dependent cache, including the old checklist, is invalidated.
  void refreshWorkflowTracker();
  void refreshChangedAnalysis();
});

const DUTY_CALL_LEVELS = [
  { key: "1ST_CALL", label: "1st Call" },
  { key: "2ND_CALL", label: "2nd Call" },
  { key: "3RD_CALL", label: "3rd Call" },
  { key: "4TH_CALL", label: "4th Call" },
  { key: "CO_4TH_CALL", label: callLevelDisplayLabel("CO_4TH_CALL") },
  { key: "5TH_CALL", label: "5th Call" },
];

const UNIT_IMPORT_POSTING_OPTIONS = [
  ...DUTY_CALL_LEVELS,
  { key: "CO_1ST_CALL", label: callLevelDisplayLabel("CO_1ST_CALL") },
  { key: "PAC", label: "PAC" },
  { key: "PAIN", label: "Pain" },
  { key: "SICU", label: "SICU / ICU" },
  { key: "DRP", label: "DRP" },
  { key: "NEURO_ICU", label: "Neuro ICU" },
  { key: "OTHER_SPECIAL", label: "Other special" },
];

const DUTY_TEMPLATE_GROUP_ORDER = [
  "main",
  "rc",
  "cb",
  "caesar",
  "pac",
  "shift",
  "chad",
  "cart",
  "schell",
  "floating",
  "fifth_call",
  "ruhsa",
  "paeds",
  "neuro",
];

const DUTY_TEMPLATE_GROUP_LABELS: Record<string, string> = {
  main: "Main Duties",
  rc: "RC Duties",
  cb: "CB Duties",
  caesar: "Caesar Duties",
  pac: "PAC Duties",
  shift: "Shift Duties",
  chad: "CHAD Duties",
  cart: "CART Duties",
  schell: "Schell Duties",
  floating: "Floating Duties",
  fifth_call: "5th Call Duties",
  ruhsa: "RUHSA Duties",
  paeds: "Paeds Duties",
  neuro: "Neuro Duties",
};

/** UI-only gate for admin navigation. The backend does not enforce admin on every admin route (handbook S3). */
function isAdminUser(): boolean {
  return currentUser?.role === "computer_admin" || currentUser?.role === "superadmin";
}

type NavItem = {
  view: string;
  label: string;
  shortLabel?: string;
  group: "Workflow" | "Admin Tools";
  adminOnly?: boolean;
  /** Limits: only a superadmin sees it (docs/limits_callevel_fairness_contract.md §4). */
  superadminOnly?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { view: "overview", label: "Overview", group: "Workflow" },
  { view: "analysis", label: "Duty Analysis", shortLabel: "Analysis", group: "Workflow" },
  { view: "members", label: "Department Members", shortLabel: "Members", group: "Workflow" },
  { view: "leave", label: "Leave", group: "Workflow" },
  { view: "units", label: "Unit Management", shortLabel: "Units", group: "Workflow" },
  { view: "rota-setup", label: "Rota Setup", group: "Workflow" },
  { view: "rota-template", label: "Rota Template", shortLabel: "Rota", group: "Workflow" },
  { view: "rota-review", label: "Rota Review", group: "Workflow" },
  { view: "rota-publish", label: "Publish & Export", shortLabel: "Publish", group: "Workflow" },
  { view: "user-guide", label: "User Guide", group: "Workflow" },
  { view: "rota-rules", label: "Rota Rules", group: "Admin Tools", adminOnly: true },
  { view: "limits", label: "Limits", group: "Admin Tools", adminOnly: true, superadminOnly: true },
  { view: "call-clusters", label: "Eligibility Groups", group: "Admin Tools", adminOnly: true },
  { view: "mappings", label: "Mappings", group: "Admin Tools", adminOnly: true },
  { view: "imports", label: "Past Duties", group: "Admin Tools", adminOnly: true },
  { view: "accounts", label: "Login Accounts", group: "Admin Tools", adminOnly: true },
  { view: "diagnostics", label: "Diagnostics", group: "Admin Tools", adminOnly: true },
  { view: "compute-settings", label: "Compute Settings", group: "Admin Tools", adminOnly: true },
  { view: "ot-calendars", label: "Unit OT Calendars", group: "Admin Tools", adminOnly: true },
  { view: "recycle-bin", label: "Recycle bin", group: "Admin Tools", adminOnly: true },
];

const MOBILE_PRIMARY_VIEWS = ["overview", "leave", "units", "rota-template"];

function visibleNavItems(): NavItem[] {
  return NAV_ITEMS.filter((item) => (!item.adminOnly || isAdminUser()) && (!item.superadminOnly || currentUser?.role === "superadmin"));
}

function navItemButton(item: NavItem, extraAttributes = ""): string {
  return `<button data-view="${escapeHtml(item.view)}" ${extraAttributes}>${escapeHtml(item.label)}</button>`;
}

let activeView = "overview";
// Bumped on every navigation or month change; renders started earlier must not paint.
let viewSeq = 0;
let renderSeq = 0;
const viewScrollPositions = new Map<string, {x: number; y: number}>();
let cancelScrollRestore: (() => void) | undefined;

/** Returns a check that stays true only while the screen this render started for is current. */
function renderTicket(): () => boolean {
  const seq = viewSeq;
  const render = ++renderSeq;
  return () => seq === viewSeq && render === renderSeq;
}

const WORKING_MONTH_KEY = "duty_rota_working_month";
const MONTH_VIEWS = new Set(["analysis", "leave", "units", "rota-setup", "rota-template", "rota-review", "rota-publish"]);
const WORKFLOW_STEPS = [
  { id: "setup", view: "rota-setup", label: "Setup" },
  { id: "template", view: "rota-template", label: "Build template" },
  { id: "assignment", view: "rota-template", label: "Assign members" },
  { id: "review", view: "rota-review", label: "Review" },
  { id: "publish", view: "rota-publish", label: "Publish" },
] as const;

function storedWorkingMonth(): string {
  try {
    const saved = safeLocalStorage.getItem("duty_rota_working_month");
    if (isValidWorkingMonth(saved)) return saved;
  } catch {
    // Storage can be unavailable; fall back to the current month.
  }
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;
}

/** One month drives every month-based section; switching it clears month-specific drafts. */
function applyWorkingMonth(month: string): boolean {
  if (!isValidWorkingMonth(month)) return false;
  const changed = [leaveMonth, unitMonth, rotaSetupMonth, rotaTemplateMonth, rotaReviewMonth, rotaPublishMonth]
    .some((value) => value !== month);
  if (changed && (leaveImportFile || unitImportFile || leaveImportPreview || unitImportPreview)
      && !window.confirm('Changing the working month will discard the selected leave or unit import and its unsaved review. Keep this month unless you are ready to discard that work. Continue?')) {
    document.querySelectorAll<HTMLInputElement>('#working-month, #leave-month, #unit-month, #rota-setup-month, #rota-template-month, #rota-review-month, #rota-publish-month')
      .forEach(picker => { picker.value = leaveMonth; });
    return false;
  }
  if (changed) interruptWorkflowRead();
  leaveMonth = unitMonth = rotaSetupMonth = rotaTemplateMonth = rotaReviewMonth = rotaPublishMonth = month;
  try {
    safeLocalStorage.setItem(WORKING_MONTH_KEY, month);
  } catch {
    // The month still applies for this session.
  }
  const picker = document.querySelector<HTMLInputElement>("#working-month");
  if (picker && picker.value !== month) picker.value = month;
  if (changed) {
    viewSeq++;
    leaveImportPreview = null;
    leaveImportFile = null;
    unitImportPreview = null;
    unitImportFile = null;
    unitImportFilter = "all";
    unitImportSearch = "";
    unitImportResolutions = {};
    unitEditingAssignmentId = null;
    invalidateUnitManagementCache();
    rejectedRotaCandidates.clear();
    exchangeSelectedAssignmentId = "";
    // Repaint from cache only; the page reload that follows refreshes the tracker safely.
    paintWorkflowTracker();
  }
  return changed;
}

type WorkflowState = "done" | "blocked" | "pending" | "unknown";
type WorkflowFreshness = "checking" | "current" | "unavailable" | "interrupted";
const workflowStatus = new Map<string, Record<string, WorkflowState>>();
const workflowFreshness = new Map<string, WorkflowFreshness>();
let workflowReadSeq = 0;

function workflowStateFrom(publish: RotaPublishMonth): Record<string, WorkflowState> {
  const blocked = new Set(publish.blockers.map((item) => item.title));
  const scopeDone = !blocked.has("Monthly unit scope");
  const templateDone = !blocked.has("Generated slots");
  const reviewDone = scopeDone && templateDone && publish.blockers.length === 0;
  const { total_slots: total, assigned_slots: assigned, open_slots: open } = publish.summary;
  const countsKnown = [total, assigned, open].every(value => typeof value === "number" && Number.isInteger(value) && value >= 0)
    && assigned + open === total;
  const assignment: WorkflowState = !countsKnown ? "unknown" : !total ? "pending"
    : assigned === total && open === 0 && !blocked.has("Open slots") ? "done" : "blocked";
  return {
    setup: scopeDone ? "done" : "blocked",
    template: templateDone ? "done" : scopeDone ? "blocked" : "pending",
    assignment,
    review: reviewDone ? "done" : templateDone ? "blocked" : "pending",
    publish: publish.latest_publish ? "done" : reviewDone ? "blocked" : "pending",
  };
}

function workflowStateLabel(state: WorkflowState): string {
  return state === "done" ? "Done" : state === "blocked" ? "Needs action" : state === "pending" ? "Not started" : "Open to check";
}

function workflowFreshnessText(): string {
  const known = workflowStatus.has(rotaPublishMonth);
  const phase = workflowFreshness.get(rotaPublishMonth);
  return phase === "checking" ? known ? "Checking checklist; showing last known progress." : "Checking checklist."
    : phase === "unavailable" ? known ? "Checklist unavailable; showing last known progress." : "Checklist unavailable; progress unknown."
    : phase === "interrupted" ? known ? "Checklist check paused; showing last known progress." : "Checklist check paused; progress unknown."
    : phase === "current" ? "Checklist checked for this month." : known ? "Last known checklist progress." : "Open a rota stage to check progress.";
}

function paintWorkflowTracker() {
  const status = workflowStatus.get(rotaPublishMonth);
  const fresh = workflowFreshness.get(rotaPublishMonth) === "current";
  document.querySelectorAll<HTMLElement>("[data-workflow-month]").forEach(item => { item.textContent = formatMonth(rotaPublishMonth); });
  document.querySelectorAll<HTMLElement>("[data-workflow-freshness]").forEach(item => { item.textContent = workflowFreshnessText(); });
  WORKFLOW_STEPS.forEach((step) => {
    const state = status?.[step.id] ?? "unknown";
    const label = status && !fresh ? `Last known: ${workflowStateLabel(state)}` : workflowStateLabel(state);
    document.querySelectorAll<HTMLElement>(`[data-workflow-operation="${step.id}"]`).forEach(item => {
      item.dataset.state = fresh ? state : "unknown";
      const hidden = item.querySelector<HTMLElement>(".visually-hidden");
      if (hidden) hidden.textContent = `, ${label}`;
      const visible = item.querySelector<HTMLElement>("[data-workflow-state-text]");
      if (visible) visible.textContent = label;
    });
  });
}

/** Navigation abandons only the currently pending checklist check; no read is started here. */
function interruptWorkflowRead() {
  if (workflowFreshness.get(rotaPublishMonth) !== "checking") return;
  workflowReadSeq++;
  workflowFreshness.set(rotaPublishMonth, "interrupted");
  paintWorkflowTracker();
}

/** A read may update only the account, month, route generation and latest read that own it. */
function beginWorkflowRead() {
  const month = rotaPublishMonth, account = currentUser, view = viewSeq, read = ++workflowReadSeq;
  const current = () => month === rotaPublishMonth && account === currentUser && view === viewSeq && read === workflowReadSeq;
  workflowFreshness.set(month, "checking");
  paintWorkflowTracker();
  return {
    current,
    success(publish: RotaPublishMonth) {
      if (!current()) return;
      if (publish.month !== month) {
        workflowFreshness.set(month, "unavailable");
        paintWorkflowTracker();
        return;
      }
      workflowStatus.set(month, workflowStateFrom(publish));
      workflowFreshness.set(month, "current");
      paintWorkflowTracker();
    },
    failure() {
      if (!current()) return;
      workflowFreshness.set(month, "unavailable");
      paintWorkflowTracker();
    },
  };
}

/** Workflow pages already create the month's period; other pages use cache only. */
async function refreshWorkflowTracker() {
  if (!WORKFLOW_STEPS.some((step) => step.view === activeView) || activeView === "rota-publish") {
    // Publish's renderer records its own successful or failed read, never an old cached object.
    paintWorkflowTracker();
    return;
  }
  const month = rotaPublishMonth;
  const read = beginWorkflowRead();
  try {
    const publish = await getRotaPublishMonth(month);
    read.success(publish);
  } catch {
    read.failure();
  }
}
type ReviewAction = {
  label: string;
  kind: "navigate" | "open-unit" | "open-rota-day" | "apply-leave-import" | "apply-unit-import" | "none";
  target?: string;
  assignmentId?: string;
  month?: string;
  variant?: "primary" | "secondary";
};

type ReviewActionContext = {
  title: string;
  status: string;
  summary: string;
  parameters?: Record<string, string | number | null | undefined>;
  issues?: string[];
  actions?: ReviewAction[];
};

const reviewActionContexts = new Map<string, ReviewActionContext>();

function registerReviewContext(context: ReviewActionContext): string {
  const key = `review-${reviewActionContexts.size + 1}`;
  reviewActionContexts.set(key, context);
  return key;
}

function reviewButton(context: ReviewActionContext, label = "Review", extraClass = "review-action-link"): string {
  const key = registerReviewContext(context);
  return `<button class="${extraClass}" type="button" data-open-review-action="${key}">${escapeHtml(label)}</button>`;
}

function renderReviewActionModal(context: ReviewActionContext): string {
  const params = Object.entries(context.parameters ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `
      <div class="review-param-row">
        <span>${escapeHtml(leaveTypeLabel(key))}</span>
        <strong>${escapeHtml(String(value))}</strong>
      </div>
    `).join("");
  const issues = (context.issues ?? []).map((issue) => `<li>${escapeHtml(issue)}</li>`).join("");
  const actions = (context.actions ?? [{ label: "Close", kind: "none" }]).map((action) => `
    <button
      class="${action.variant === "primary" ? "primary" : "icon-button"}"
      type="button"
      data-review-action-kind="${escapeHtml(action.kind)}"
      data-review-action-target="${escapeHtml(action.target ?? "")}"
      data-review-action-assignment="${escapeHtml(action.assignmentId ?? "")}"
      data-review-action-month="${escapeHtml(action.month ?? "")}"
    >${escapeHtml(action.label)}</button>
  `).join("");
  return `
    <div class="modal-backdrop" id="review-action-modal">
      <section class="person-modal review-action-modal" role="dialog" aria-modal="true" aria-labelledby="review-action-title">
        <header class="person-modal-header">
          <div>
            <h3 id="review-action-title">${escapeHtml(context.title)}</h3>
            <p>${escapeHtml(context.status)}</p>
          </div>
          <button class="modal-close" data-close-review-action aria-label="Close">x</button>
        </header>
        <div class="person-modal-body">
          <p class="review-action-summary">${escapeHtml(context.summary)}</p>
          ${params ? `<div class="review-param-grid">${params}</div>` : ""}
          ${issues ? `<ul class="quality-list review-action-issues">${issues}</ul>` : ""}
          <div class="review-action-buttons">${actions}</div>
        </div>
      </section>
    </div>
  `;
}

function openReviewActionModal(key: string) {
  const context = reviewActionContexts.get(key);
  if (!context) return;
  document.querySelector("#review-action-modal")?.remove();
  document.body.insertAdjacentHTML("beforeend", renderReviewActionModal(context));
}

function closeReviewActionModal() {
  document.querySelector("#review-action-modal")?.remove();
}

function renderChangePasswordModal(): string {
  return `
    <div class="modal-backdrop" id="change-password-modal">
      <section class="person-modal change-password-modal" role="dialog" aria-modal="true" aria-labelledby="change-password-title">
        <header class="person-modal-header">
          <div>
            <h3 id="change-password-title">Change Password</h3>
            <p>${escapeHtml(currentUser?.display_name ?? "Signed in user")}</p>
          </div>
          <button class="modal-close" data-close-change-password aria-label="Close">x</button>
        </header>
        <div class="person-modal-body">
          <form id="change-password-form" class="change-password-form">
            <label for="current-password">Current password</label>
            <input id="current-password" type="password" autocomplete="current-password" />
            <label for="new-password">New password</label>
            <input id="new-password" type="password" autocomplete="new-password" />
            <label for="confirm-password">Confirm new password</label>
            <input id="confirm-password" type="password" autocomplete="new-password" />
            <p class="form-message" id="change-password-message" role="status" aria-live="polite" aria-atomic="true"></p>
            <div class="modal-form-actions">
              <button class="icon-button" type="button" data-close-change-password>Cancel</button>
              <button class="primary" type="submit" id="change-password-submit">Save Password</button>
            </div>
          </form>
        </div>
      </section>
    </div>
  `;
}

function openChangePasswordModal() {
  document.querySelector("#change-password-modal")?.remove();
  document.body.insertAdjacentHTML("beforeend", renderChangePasswordModal());
  document.querySelector<HTMLInputElement>("#current-password")?.focus();
}

function closeChangePasswordModal() {
  document.querySelector("#change-password-modal")?.remove();
}

function renderProfileModal(): string {
  return `
    <div class="modal-backdrop" id="profile-modal">
      <section class="person-modal change-password-modal" role="dialog" aria-modal="true" aria-labelledby="profile-title">
        <header class="person-modal-header">
          <div>
            <h3 id="profile-title">Profile</h3>
            <p>${escapeHtml(currentUser?.role_label ?? "Rota team member")}</p>
          </div>
          <button class="modal-close" data-close-profile aria-label="Close">x</button>
        </header>
        <div class="person-modal-body">
          <form id="profile-form" class="change-password-form">
            <label for="profile-username">Username</label>
            <input id="profile-username" value="${escapeHtml(currentUser?.username ?? "")}" readonly />
            <label for="profile-display-name">Display name</label>
            <input id="profile-display-name" value="${escapeHtml(currentUser?.display_name ?? "")}" autocomplete="name" />
            <label for="profile-email">Email</label>
            <input id="profile-email" type="email" value="${escapeHtml(currentUser?.email ?? "")}" autocomplete="email" />
            <p class="form-message" id="profile-message"></p>
            <div class="modal-form-actions">
              <button class="icon-button" type="button" data-close-profile>Cancel</button>
              <button class="primary" type="submit" id="profile-submit">Save Profile</button>
            </div>
          </form>
        </div>
      </section>
    </div>
  `;
}

function openProfileModal() {
  document.querySelector("#profile-modal")?.remove();
  document.body.insertAdjacentHTML("beforeend", renderProfileModal());
  document.querySelector<HTMLInputElement>("#profile-display-name")?.focus();
}

function closeProfileModal() {
  document.querySelector("#profile-modal")?.remove();
}

function renderMobileMoreMenu(): string {
  const groups = ["Workflow", "Admin Tools"] as const;
  const primaryViews = new Set(MOBILE_PRIMARY_VIEWS);
  const sections = groups.map((group) => {
    const items = visibleNavItems().filter((item) => item.group === group && !primaryViews.has(item.view));
    if (!items.length) return "";
    return `
      <section class="mobile-more-section">
        <h3>${escapeHtml(group)}</h3>
        <div class="mobile-more-grid">
          ${items.map((item) => `
            <button
              type="button"
              data-mobile-more-view="${escapeHtml(item.view)}"
              class="${item.view === activeView ? "active" : ""}"
            >${escapeHtml(item.label)}</button>
          `).join("")}
        </div>
      </section>
    `;
  }).join("");
  return `
    <div class="mobile-more-backdrop" id="mobile-more-menu">
      <section class="mobile-more-sheet" role="dialog" aria-modal="true" aria-labelledby="mobile-more-title">
        <header>
          <div>
            <h2 id="mobile-more-title">More</h2>
            <p>${escapeHtml(currentUser?.role_label ?? "Rota team")}</p>
          </div>
          <button class="modal-close" type="button" data-close-mobile-more aria-label="Close">x</button>
        </header>
        <div class="mobile-more-body">
          ${sections}
        </div>
      </section>
    </div>
  `;
}

function openMobileMoreMenu() {
  document.querySelector("#mobile-more-menu")?.remove();
  document.body.insertAdjacentHTML("beforeend", renderMobileMoreMenu());
  document.getElementById("mobile-more")?.setAttribute("aria-expanded", "true");
}

function closeMobileMoreMenu() {
  document.querySelector("#mobile-more-menu")?.remove();
  document.getElementById("mobile-more")?.setAttribute("aria-expanded", "false");
}

async function runReviewAction(action: HTMLElement) {
  const kind = action.dataset.reviewActionKind as ReviewAction["kind"] | undefined;
  const target = action.dataset.reviewActionTarget ?? "";
  const assignmentId = action.dataset.reviewActionAssignment ?? "";
  const month = action.dataset.reviewActionMonth ?? "";
  if (kind === "navigate" && !document.querySelector<HTMLButtonElement>(`[data-view="${CSS.escape(target)}"]`)) {
    showToast("This destination is unavailable here. Close this review or try again when navigation is available.", "warning");
    return;
  }
  closeReviewActionModal();
  if (!kind || kind === "none") return;
  if (kind === "navigate") {
    document.querySelector<HTMLButtonElement>(`[data-view="${target}"]`)?.click();
    return;
  }
  if (kind === "open-unit") {
    if (month) applyWorkingMonth(month);
    invalidateUnitManagementCache();
    showView("units");
    await renderUnitManagement();
    if (activeView !== "units") return;
    if (unitManagementLoadedMonth !== unitMonth || unitManagementRefreshError) return;
    if (target && units.some(unit => unit.id === target)) openUnitModal(target, assignmentId || undefined);
    else if (target) showToast("The affected unit is not available in this month's returned unit list. Review the unit board or refresh postings.", "warning");
    return;
  }
  if (kind === "open-rota-day") {
    if (month) applyWorkingMonth(month);
    showView("rota-template");
    await renderRotaTemplate();
    if (target) openRotaDayModal(target);
    return;
  }
  if (kind === "apply-leave-import") {
    document.querySelector<HTMLButtonElement>("#apply-leave-import")?.click();
    return;
  }
  if (kind === "apply-unit-import") {
    document.querySelector<HTMLButtonElement>("#apply-unit-import")?.click();
  }
}

function workflowStepButton(item: typeof WORKFLOW_STEPS[number], index: number): string {
  return `<button data-view="${escapeHtml(item.view)}" data-workflow-step="${escapeHtml(item.view)}" data-workflow-operation="${item.id}" data-state="unknown" class="nav-step">
    <span class="nav-step__num" aria-hidden="true">${index + 1}</span>
    <span class="nav-step__label">${escapeHtml(item.label)}</span>
    <span class="nav-step__state" aria-hidden="true"></span><span class="visually-hidden"></span>
  </button>`;
}

function accountInitials(): string {
  const name = currentUser?.display_name || currentUser?.username || "";
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join("") || "?";
}

function renderShell() {
  sidebarOpen = false;
  activeView = "overview";
  const stepViews = WORKFLOW_STEPS.map((step) => step.view as string);
  const workflowItems = visibleNavItems().filter((item) => item.group === "Workflow");
  const stepItems = WORKFLOW_STEPS.filter(step => workflowItems.some(item => item.view === step.view));
  const workflowNav = workflowItems
    .map((item) => {
      if (!stepViews.includes(item.view)) {
        return navItemButton(item, item.view === "overview" ? 'class="active" aria-current="page"' : "");
      }
      if (item.view !== stepViews[0]) return "";
      return `<div class="nav-workflow" id="workflow-tracker" role="group" aria-labelledby="workflow-tracker-label">
        <div class="nav-section-label" id="workflow-tracker-label">Monthly rota · <span data-workflow-month>${escapeHtml(formatMonth(rotaPublishMonth))}</span></div>
        ${stepItems.map(workflowStepButton).join("")}
        <p class="workflow-freshness" data-workflow-freshness role="status">${escapeHtml(workflowFreshnessText())}</p>
      </div>`;
    })
    .join("");
  const adminNavItems = visibleNavItems().filter((item) => item.group === "Admin Tools");
  const adminNav = adminNavItems.length
    ? `
        <div class="nav-section-label">Admin tools</div>
        ${adminNavItems.map((item) => navItemButton(item)).join("")}
      `
    : "";
  const mobilePrimaryNav = MOBILE_PRIMARY_VIEWS
    .map((view) => visibleNavItems().find((item) => item.view === view))
    .filter((item): item is NavItem => Boolean(item))
    .map((item) => `<button data-view="${escapeHtml(item.view)}" ${item.view === "overview" ? 'class="active" aria-current="page"' : ""}>${escapeHtml(item.shortLabel ?? item.label)}</button>`)
    .join("");
  app.innerHTML = `
  <a href="#view-root" class="skip-link">Skip to content</a>
  <div class="sidebar-overlay" id="sidebar-overlay"></div>
  <main class="shell">
    <aside class="sidebar" id="sidebar">
      <div class="brand">
        <span class="brand-mark">DR</span>
        <div>
          <h1>Duty Rota</h1>
          <p>Rota board</p>
        </div>
        <button class="sidebar-close" id="sidebar-close" aria-label="Close menu">
          ${decorativeIcon("close")}
        </button>
      </div>
      <nav class="nav" aria-label="Main navigation">
        ${workflowNav}
        ${adminNav}
      </nav>
    </aside>
    <section class="content">
      <header class="topbar">
        <div class="topbar-actions">
          <button class="sidebar-toggle" id="sidebar-toggle" aria-label="Open menu" aria-expanded="false">
            ${decorativeIcon("menu")}
          </button>
          <div>
            <p class="eyebrow" id="section-eyebrow">Overview</p>
            <h2 id="section-title">CMC Anaesthesia rota board</h2>
          </div>
        </div>
        <div class="topbar-tools">
          <a class="icon-button context-help-link" id="section-help" target="_blank" rel="noopener noreferrer" hidden>Section help</a>
          <label class="working-month" id="working-month-field" hidden>
            <span>Month</span>
            <input type="month" id="working-month" value="${escapeHtml(rotaPublishMonth)}" aria-label="Working month for leave, units and the monthly rota" />
          </label>
          <details class="connection-checker" id="connection-checker">
            <summary><span id="api-status" class="api-dot" aria-hidden="true"></span><span>Server</span></summary>
            <div class="connection-checker-panel"><strong>Server connection</strong><p data-connection-message role="status">Waiting for the first server check.</p><p data-connection-detail class="muted-text"></p><button type="button" class="primary" data-check-connection disabled>Check server</button></div>
          </details>
          <div class="account-menu">
            <button type="button" class="account-button" id="account-menu-button" aria-label="Account: ${escapeHtml(currentUser?.display_name || currentUser?.username || "signed in")}" aria-haspopup="menu" aria-expanded="false" aria-controls="account-menu">
              <span class="account-avatar" aria-hidden="true">${escapeHtml(accountInitials())}</span>
              <span class="account-name">${escapeHtml(currentUser?.display_name || currentUser?.username || "Account")}</span>
            </button>
            <div class="account-menu__list" id="account-menu" role="menu" aria-labelledby="account-menu-button" hidden>
              <p class="account-menu__who">${escapeHtml(currentUser?.role_label ?? "")}</p>
              <button type="button" role="menuitem" id="profile">Profile</button>
              <button type="button" role="menuitem" id="change-password">Change password</button>
              <button type="button" role="menuitem" id="sign-out">Sign out</button>
            </div>
          </div>
        </div>
      </header>
      <div id="route-availability-notice" hidden></div>
      <div id="view-root"></div>
    </section>
    <nav class="mobile-bottom-nav" aria-label="Mobile section navigation">
      ${mobilePrimaryNav}
      <button type="button" id="mobile-more" aria-haspopup="dialog" aria-expanded="false">More</button>
    </nav>
  </main>
`;
  toggleSidebar(false);
  document.getElementById("sidebar-toggle")?.addEventListener("click", () => {
    const btn = document.getElementById("sidebar-toggle");
    toggleSidebar();
    if (btn) btn.setAttribute("aria-expanded", String(sidebarOpen));
  });
  document.getElementById("sidebar-close")?.addEventListener("click", () => {
    toggleSidebar(false);
    const btn = document.getElementById("sidebar-toggle");
    if (btn) btn.setAttribute("aria-expanded", "false");
    btn?.focus({ preventScroll: true });
  });
  document.getElementById("sidebar-overlay")?.addEventListener("click", () => {
    toggleSidebar(false);
    const btn = document.getElementById("sidebar-toggle");
    if (btn) btn.setAttribute("aria-expanded", "false");
    btn?.focus({ preventScroll: true });
  });
  document.getElementById("sign-out")?.addEventListener("click", () => {
    clearAuthToken();
    resetPrivateSessionView();
    showToast("Signed out", "info");
  });
  document.getElementById("change-password")?.addEventListener("click", () => {
    openChangePasswordModal();
  });
  document.getElementById("profile")?.addEventListener("click", () => {
    openProfileModal();
  });
  document.getElementById("mobile-more")?.addEventListener("click", () => {
    openMobileMoreMenu();
  });
  bindAccountMenu();
  document.getElementById("working-month")?.addEventListener("change", (event) => {
    const value = (event.target as HTMLInputElement).value;
    if (applyWorkingMonth(value) && MONTH_VIEWS.has(activeView)) navigateToView(activeView);
  });
  paintWorkflowTracker();
}

let accountMenuEvents: AbortController | undefined;
function bindAccountMenu() {
  accountMenuEvents?.abort();
  accountMenuEvents = new AbortController();
  const button = document.getElementById("account-menu-button");
  const menu = document.getElementById("account-menu");
  if (!button || !menu) return;
  const items = () => [...menu.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
  const setOpen = (open: boolean, focus: "first" | "button" | "none" = "none") => {
    menu.hidden = !open;
    button.setAttribute("aria-expanded", String(open));
    if (open && focus === "first") items()[0]?.focus();
    if (!open && focus === "button") button.focus();
  };
  button.addEventListener("click", () => setOpen(menu.hidden, "first"));
  button.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true, "first");
    }
  });
  menu.addEventListener("keydown", (event) => {
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false, "button");
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      list[(index + step + list.length) % list.length]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  });
  menu.addEventListener("click", (event) => {
    if ((event.target as HTMLElement).closest("[role=menuitem]")) setOpen(false);
  });
  document.addEventListener("click", (event) => {
    if (!menu.hidden && !(event.target as HTMLElement).closest(".account-menu")) setOpen(false);
  }, { signal: accountMenuEvents.signal });
}

function renderLogin() {
  connectionStatus?.dispose();
  connectionStatus = null;
  viewEventController?.abort();
  accountMenuEvents?.abort();
  toggleSidebar(false);
  closeMobileMoreMenu();
  document.querySelectorAll('body > .modal-backdrop').forEach((overlay) => overlay.remove());
  app.innerHTML = `
    <main class="auth-shell">
      <section class="auth-panel">
        <div class="brand login-brand">
          <span class="brand-mark">DR</span>
          <div>
            <h1>Duty Rota</h1>
            <p>Rota team sign in</p>
          </div>
        </div>
        <div class="auth-tabs">
          <button class="selected" data-auth-tab="signin">Sign In</button>
          <button data-auth-tab="forgot">Forgot Password</button>
        </div>
        <div id="auth-root"></div>
      </section>
    </main>
  `;
  renderSignInForm();
  app.querySelectorAll<HTMLButtonElement>("[data-auth-tab]").forEach((button) => {
    button.addEventListener("click", () => {
      app.querySelectorAll<HTMLButtonElement>("[data-auth-tab]").forEach((item) => item.classList.remove("selected"));
      button.classList.add("selected");
      if (button.dataset.authTab === "forgot") renderForgotForm();
      else renderSignInForm();
    });
  });
}

function renderSignInForm() {
  const root = document.querySelector<HTMLDivElement>("#auth-root");
  if (!root) return;
  root.innerHTML = `
    <form id="login-form">
      <label for="login-username">Username</label>
      <input id="login-username" autocomplete="username" placeholder="Enter username" />
      <label for="login-password">Password</label>
      <input id="login-password" type="password" autocomplete="current-password" placeholder="Enter password" />
      <button class="primary full-width" type="submit" id="login-submit">Sign In</button>
      <p class="form-message" id="login-message" role="status" aria-live="polite" aria-atomic="true"></p>
    </form>
  `;
  const form = root.querySelector<HTMLFormElement>("#login-form");
  const operator = currentUser;
  const alive = () => root.isConnected && form?.isConnected && document.querySelector("#auth-root") === root && root.querySelector("#login-form") === form && currentUser === operator;
  let busy = false;
  form?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy || !alive()) return;
    const username = root.querySelector<HTMLInputElement>("#login-username")?.value ?? "";
    const password = root.querySelector<HTMLInputElement>("#login-password")?.value ?? "";
    const submitBtn = root.querySelector<HTMLButtonElement>("#login-submit");
    if (!username || !password) {
      const message = root.querySelector<HTMLParagraphElement>("#login-message");
      if (message) message.textContent = "Please enter username and password.";
      return;
    }
    busy = true;
    setButtonLoading(submitBtn, true, "Sign In");
    try {
      const response = await signIn(username, password, () => Boolean(alive()));
      if (!alive()) return;
      currentUser = response.user;
      await bootApp();
    } catch (error) {
      if (!alive()) return;
      const message = root.querySelector<HTMLParagraphElement>("#login-message");
      if (message) message.textContent = error instanceof Error ? error.message : "Sign in failed";
      resetButton(submitBtn);
    } finally {
      busy = false;
    }
  });
}

/**
 * Recovery instructions and administrator-provided reset codes. Recovery responses never
 * populate the reset-code field; the user supplies that code explicitly.
 */
function renderForgotForm() {
  const root = document.querySelector<HTMLDivElement>("#auth-root");
  if (!root) return;
  root.innerHTML = `
    <form id="forgot-form">
      <label for="forgot-username">Username</label>
      <input id="forgot-username" autocomplete="username" placeholder="Enter username" />
      <button class="primary full-width" type="submit" id="forgot-submit">Recovery Instructions</button>
      <p class="form-message" id="forgot-message" role="status" aria-live="polite" aria-atomic="true"></p>
    </form>
    <form id="reset-form" style="margin-top:12px;">
      <label for="reset-token">Recovery code from your administrator</label>
      <input id="reset-token" autocomplete="off" required />
      <label for="reset-password">New Password</label>
      <input id="reset-password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required placeholder="8–128 characters" />
      <button class="primary full-width" type="submit" id="reset-submit">Reset Password</button>
      <p class="form-message" id="reset-message" role="status" aria-live="polite" aria-atomic="true"></p>
    </form>
  `;
  const forgotForm = root.querySelector<HTMLFormElement>("#forgot-form");
  const resetForm = root.querySelector<HTMLFormElement>("#reset-form");
  const operator = currentUser;
  const alive = () => !currentUser && currentUser === operator && root.isConnected && document.querySelector("#auth-root") === root && forgotForm?.isConnected && resetForm?.isConnected && root.querySelector("#forgot-form") === forgotForm && root.querySelector("#reset-form") === resetForm;
  let recoveryBusy = false;
  let resetBusy = false;
  forgotForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (recoveryBusy || !alive()) return;
    const username = root.querySelector<HTMLInputElement>("#forgot-username")?.value ?? "";
    const btn = root.querySelector<HTMLButtonElement>("#forgot-submit");
    if (!username) {
      const message = root.querySelector<HTMLParagraphElement>("#forgot-message");
      if (message) message.textContent = "Please enter a username.";
      return;
    }
    recoveryBusy = true;
    setButtonLoading(btn, true, "Recovery Instructions");
    try {
      const result = await forgotPassword(username);
      if (!alive()) return;
      const message = root.querySelector<HTMLParagraphElement>("#forgot-message");
      if (message) message.textContent = result.message;
    } catch (error) {
      if (!alive()) return;
      const message = root.querySelector<HTMLParagraphElement>("#forgot-message");
      if (message) message.textContent = error instanceof Error ? error.message : "Failed to create token";
      showToast("Unable to load recovery instructions", "error");
    } finally {
      recoveryBusy = false;
      if (alive()) resetButton(btn);
    }
  });
  resetForm?.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (resetBusy || !alive()) return;
    const token = root.querySelector<HTMLInputElement>("#reset-token")?.value ?? "";
    const password = root.querySelector<HTMLInputElement>("#reset-password")?.value ?? "";
    const btn = root.querySelector<HTMLButtonElement>("#reset-submit");
    if (!token || !password) {
      const message = root.querySelector<HTMLParagraphElement>("#reset-message");
      if (message) message.textContent = "Please enter token and new password.";
      return;
    }
    resetBusy = true;
    const pendingMessage = root.querySelector<HTMLParagraphElement>("#reset-message");
    pendingMessage?.classList.remove("success");
    setButtonLoading(btn, true, "Reset Password");
    try {
      await resetPassword(token, password);
      if (!alive()) return;
      const message = root.querySelector<HTMLParagraphElement>("#reset-message");
      if (message) {
        message.textContent = "Password reset. You can sign in now.";
        message.classList.add("success");
      }
      showToast("Password reset successfully", "success");
      setTimeout(() => {
        if (!alive()) return;
        renderSignInForm();
        document.querySelectorAll<HTMLButtonElement>("[data-auth-tab]").forEach((item) => item.classList.remove("selected"));
        document.querySelector<HTMLButtonElement>("[data-auth-tab='signin']")?.classList.add("selected");
      }, 1500);
    } catch (error) {
      if (!alive()) return;
      resetBusy = false;
      const message = root.querySelector<HTMLParagraphElement>("#reset-message");
      if (message) message.textContent = error instanceof Error ? error.message : "Reset failed";
      showToast("Password reset failed", "error");
      resetButton(btn);
    }
  });
}

renderShell();
installInterfaceExperience(document);
installWorkspaceOrientation(document);
installMobileFilterPanels(document);
installDeferredAnalysisCharts(document);
installReviewSlotAccessibility(document);
installLeaveDaySelection(document);

let connectionStatus: ReturnType<typeof bindConnectionStatus> | null = null;
let viewRoot = document.querySelector<HTMLDivElement>("#view-root");
let sectionEyebrow = document.querySelector<HTMLParagraphElement>("#section-eyebrow");
let sectionTitle = document.querySelector<HTMLHeadingElement>("#section-title");

function refreshShellRefs() {
  viewRoot = document.querySelector<HTMLDivElement>("#view-root");
  sectionEyebrow = document.querySelector<HTMLParagraphElement>("#section-eyebrow");
  sectionTitle = document.querySelector<HTMLHeadingElement>("#section-title");
}

function setHeader(eyebrow: string, title: string) {
  if (sectionEyebrow) sectionEyebrow.textContent = eyebrow;
  if (sectionTitle) sectionTitle.textContent = title;
  const help = document.querySelector<HTMLAnchorElement>('#section-help');
  if (help) {
    const section = guideSectionFromHash(`#view=user-guide&section=guide-${activeView}`);
    help.hidden = !section;
    if (section) {
      const destination = new URL(window.location.href);
      destination.search = '';
      destination.hash = `view=user-guide&section=${section}`;
      help.href = destination.href;
      help.setAttribute('aria-label', `Section help for ${NAV_ITEMS.find(item => item.view === activeView)?.label ?? title}. Opens in a new tab.`);
    } else {
      help.removeAttribute('href');
      help.removeAttribute('aria-label');
    }
  }
}

function mappingTypeLabel(type: string): string {
  return type.replace("_", " ").replace(/\b\w/g, (char) => char.toUpperCase());
}

function targetLabelForKey(key: string | null): string | null {
  if (!key) return null;
  return options.duty_types.find((dutyType) => dutyType.key === key)?.label ?? key;
}

function filteredMappings(): AdminMapping[] {
  const search = mappingSearch.trim().toLowerCase();
  return mappings.filter((mapping) => {
    const matchesType = activeMappingType === "all" || mapping.mapping_type === activeMappingType;
    const matchesSearch = !search || mapping.source_label.toLowerCase().includes(search);
    return matchesType && matchesSearch;
  });
}

function updateLocalMapping(id: string, patch: Partial<AdminMapping>, markDraft = true) {
  mappingLoadSequence++;
  if (markDraft) mappingDraftIds.add(id);
  else mappingDraftIds.delete(id);
  mappings = mappings.map((mapping) => (mapping.id === id ? { ...mapping, ...patch } : mapping));
}

function lockMappingScanControls(locked: boolean) {
  if (locked) {
    viewRoot?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('.mapping-editor input, .mapping-editor select, .mapping-editor button, #scan-mappings, [data-create-import-mapping], [data-manage-reference-catalog], [data-retry-mappings]').forEach(control => {
      if (!mappingScanControls.has(control)) mappingScanControls.set(control, control.disabled);
      control.disabled = true;
    });
  } else {
    mappingScanControls.forEach((disabled, control) => { if (control.isConnected) control.disabled = disabled; });
    mappingScanControls.clear();
  }
}

function lockPendingMappingSaves() {
  mappingSavePending.forEach(operation => {
    viewRoot?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>('.mapping-editor input, .mapping-editor select, .mapping-editor button').forEach(control => {
      const id = control.dataset.id || control.dataset.save;
      if (!id || mappingSavePending.get(id) !== operation) return;
      if (!operation.controls.has(control)) operation.controls.set(control, control.disabled);
      control.disabled = true;
    });
  });
  const scan = viewRoot?.querySelector<HTMLButtonElement>('#scan-mappings');
  if (scan) scan.disabled = mappingScanPending || mappingSavePending.size > 0;
}

/** Home-page summary of the monthly rota steps, using the tracker's last known state. */
function overviewMonthPanel(): string {
  const status = workflowStatus.get(rotaPublishMonth);
  const fresh = workflowFreshness.get(rotaPublishMonth) === "current";
  const nextView = WORKFLOW_STEPS.find((step) => status?.[step.id] !== "done")?.view ?? "rota-publish";
  return `<section class="panel overview-month" aria-labelledby="overview-month-title">
    <div class="overview-month__head">
      <div>
        <p class="eyebrow">This month</p>
        <h3 id="overview-month-title">${escapeHtml(formatMonth(rotaPublishMonth))} rota</h3>
      </div>
      <button type="button" class="primary" data-view-shortcut="${nextView}">${status ? "Continue" : "Open Rota Setup"}</button>
    </div>
    <p class="workflow-freshness" data-workflow-freshness role="status">${escapeHtml(workflowFreshnessText())}</p>
    <ol class="overview-steps">
      ${WORKFLOW_STEPS.map((step, index) => {
        const state = status?.[step.id] ?? "unknown";
        return `<li class="overview-step" data-workflow-operation="${step.id}" data-state="${fresh ? state : "unknown"}">
          <button type="button" data-view-shortcut="${step.view}">
            <span class="overview-step__num" aria-hidden="true">${index + 1}</span>
            <span class="overview-step__label">${escapeHtml(step.label)}</span>
            <span class="overview-step__state" data-workflow-state-text>${status && !fresh ? `Last known: ${workflowStateLabel(state)}` : workflowStateLabel(state)}</span>
          </button>
        </li>`;
      }).join("")}
    </ol>
  </section>`;
}

async function renderOverview() {
  const current = renderTicket();
  setHeader("Overview", "CMC Anaesthesia rota board");
  if (!viewRoot) return;
  viewRoot.innerHTML = overviewMonthPanel() + pageSkeleton("overview");
  try {
    // Reuse the loaded dashboard; any data change clears it (see onDataChange).
    if (!analysis) {
      const result = await getAnalysisDashboard();
      if (!current()) return;
      analysis = result;
    }
  } catch (error) {
    if (!current()) return;
    viewRoot.innerHTML = overviewMonthPanel() + emptyState({ title: "Duty analysis could not load", body: error instanceof Error ? error.message : "Unable to load duty analysis.", tone: "danger", actionHtml: `<button class="primary" type="button" data-view-shortcut="overview">Try again</button>` });
    return;
  }
  const topTotal = topPeople("total_24hr", 6);
  const topWeekend = topPeople("total_weekend_24hr", 6);
  const firstMonth = analysis.months[0];
  const lastMonth = analysis.months[analysis.months.length - 1];
  const periodLabel = [analysis.month_labels[firstMonth], analysis.month_labels[lastMonth]]
    .filter(Boolean)
    .join(" to ");
  const totalLeader = topTotal[0];
  const weekendLeader = topWeekend[0];
  if (!current()) return;
  viewRoot.innerHTML = `
    ${overviewMonthPanel()}
    <section class="board-hero">
      <div>
        <span class="board-kicker">${escapeHtml(periodLabel || "No analysed months available")}</span>
        <h3>Duty workload at a glance</h3>
        <p>${analysis.months.length ? "Review the main 24hr duty load, weekend burden, and people who may need balancing attention. These figures cover the analysis period shown above." : "No historical duty analysis is available. The zero values below do not confirm that the selected month has no scheduled duties. Open Review to inspect its saved rota."}</p>
      </div>
      <div class="board-hero-actions">
        <button class="icon-button" data-view-shortcut="analysis">Open Duty Analysis</button>
        <button class="icon-button" data-view-shortcut="members">Find Member</button>
      </div>
    </section>
    <section class="summary-grid four-col board-metrics">
      ${metricCard(metricNumber(analysis.summary.total_24hr), "Total 24hr duties", undefined, "metric-primary")}
      ${metricCard(metricNumber(analysis.summary.total_weekend_24hr), "Weekend 24hr", undefined, "metric-weekend")}
      ${metricCard(Number.isFinite(analysis.summary.weekend_percent) ? `${analysis.summary.weekend_percent}%` : undefined, "Weekend share")}
      ${metricCard(analysis.summary.avg_24hr_per_active_person, "Avg per active person")}
    </section>
    <section class="board-insight-grid">
      <article class="board-insight">
        <span>Highest total load</span>
        <button class="person-link" data-analysis-person="${escapeHtml(totalLeader?.name ?? "")}">${escapeHtml(totalLeader?.name ?? "No data")}</button>
        <strong>${totalLeader?.total_24hr ?? 0} duties</strong>
      </article>
      <article class="board-insight">
        <span>Highest weekend load</span>
        <button class="person-link" data-analysis-person="${escapeHtml(weekendLeader?.name ?? "")}">${escapeHtml(weekendLeader?.name ?? "No data")}</button>
        <strong>${weekendLeader?.total_weekend_24hr ?? 0} duties</strong>
      </article>
      <article class="board-insight">
        <span>People active</span>
        <strong>${analysis.summary.active_personnel} of ${analysis.summary.personnel}</strong>
        <small>${analysis.summary.months} months reviewed</small>
      </article>
    </section>
    <section class="analytics-grid">
      <article class="panel">
        <h3>Highest 24hr Duty Load</h3>
        ${renderMiniRank(topTotal, "total_24hr")}
      </article>
      <article class="panel">
        <h3>Highest Weekend Load</h3>
        ${renderMiniRank(topWeekend, "total_weekend_24hr")}
      </article>
    </section>
  `;
}

// ── Analysis dashboard state ─────────────────────────────────────────────────
let analysisTab: string = "overview";
let analysisPersonSearch: string = "";
let analysisPersonSort: keyof AnalysisPerson = "total_24hr";
let analysisPersonSortDir: "asc" | "desc" = "desc";

// Pagination state — one page index per table, keyed by a stable table id
const PAGE_SIZE = 10;
const tablePageSizes: Record<string, number> = {};
function getPageSize(tableId: string): number { return tablePageSizes[tableId] ?? PAGE_SIZE; }
const UNIT_IMPORT_PAGE_SIZE = 10;
const UNIT_IMPORT_TABLE_ID = "unit-import-preview";
const analysisPagination: Record<string, number> = {};

function getPage(tableId: string): number {
  return analysisPagination[tableId] ?? 0;
}

function setPage(tableId: string, page: number): void {
  analysisPagination[tableId] = page;
}

function resetPages(): void {
  for (const key of Object.keys(analysisPagination)) {
    analysisPagination[key] = 0;
  }
}

function paginate<T>(items: T[], tableId: string, _pageSize = PAGE_SIZE): T[] {
  const pageSize = getPageSize(tableId);
  const page = Math.max(0, Math.min(getPage(tableId), Math.ceil(items.length / pageSize) - 1));
  setPage(tableId, page);
  return items.slice(page * pageSize, (page + 1) * pageSize);
}

function renderPaginator(tableId: string, totalItems: number, _pageSize = PAGE_SIZE): string {
  const pageSize = getPageSize(tableId);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = getPage(tableId);
  const start = totalItems ? page * pageSize + 1 : 0;
  const end = Math.min((page + 1) * pageSize, totalItems);
  const prev = page > 0
    ? `<button type="button" class="page-btn" data-set-page="${tableId}:${page - 1}">&#8592; Prev</button>`
    : `<button type="button" class="page-btn" disabled>&#8592; Prev</button>`;
  const next = page < totalPages - 1
    ? `<button type="button" class="page-btn" data-set-page="${tableId}:${page + 1}">Next &#8594;</button>`
    : `<button type="button" class="page-btn" disabled>Next &#8594;</button>`;
  return `
    <div class="paginator" data-table-paginator="${tableId}">
      <label>Rows per page <select data-page-size="${tableId}" aria-label="Rows per page">${[10, 20, 30, 50, 100].map(size => `<option value="${size}" ${size === pageSize ? "selected" : ""}>${size}</option>`).join("")}</select></label>
      <span class="page-label">Page ${page + 1} of ${totalPages}</span>
      <div class="paginator-controls">
        <button type="button" class="page-btn" data-set-page="${tableId}:0" ${page === 0 ? "disabled" : ""}>First</button>
        ${prev}
        <span class="page-info">${start}–${end} of ${totalItems}</span>
        ${next}
        <button type="button" class="page-btn" data-set-page="${tableId}:${totalPages - 1}" ${page >= totalPages - 1 ? "disabled" : ""}>Last</button>
      </div>
    </div>`;
}

function topPeople(key: keyof AnalysisPerson, limit = 8): AnalysisPerson[] {
  if (!analysis) return [];
  return [...analysis.people]
    .filter((person) => Number(person[key]) > 0)
    .sort((a, b) => Number(b[key]) - Number(a[key]))
    .slice(0, limit);
}

function analysisShiftTotal(person: AnalysisPerson): number {
  return person.shift + person.main_shift + person.rc_shift + person.pb_shift;
}

function categoryLabel(key: string): string {
  return (
    ({
      main_24hr: "Main 24hr",
      cb_24hr: "CB 24hr",
      rc_24hr: "RC 24hr",
      schell: "Schell",
      floating: "Floating",
      fifth_call: "5th Call",
      cart: "CART",
      pac: "PAC",
      shift: "Legacy Shifts",
      main_shift: "Main Shift",
      rc_shift: "RC Shift",
      pb_shift: "PB Shift",
      caesar_a: "Caesar A",
      caesar_b: "Caesar B",
      rc12hr: "RC 12hr",
      cb_co12hr: "CB Co 12hr",
      chad: "CHAD",
      ruhsa: "RUHSA",
      neuro_dept: "Neuro",
    } as Record<string, string>)[key] ?? key
  );
}

/** Escape text for safe use inside `innerHTML` templates and attribute values. */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const CANCELLED = "cancelled";

/**
 * Create a member, but if the name is close to an existing member (server 409
 * near_duplicate) ask the admin first; only an explicit "different person" creates it.
 */
async function createMemberChecked(name: string, confirmationIsRelevant: () => boolean = () => true) {
  try {
    return await createMember(name);
  } catch (error) {
    const err = error as Error & { status?: number; detail?: { code?: string; existing?: { name?: string; canonical_name?: string; status?: string }[] } };
    if (err.status !== 409 || err.detail?.code !== "near_duplicate") throw error;
    if (!confirmationIsRelevant()) throw new Error(CANCELLED);
    const existing = (err.detail.existing ?? []).map((p) => `• ${p.name ?? p.canonical_name} (${p.status ?? "member"})`).join("\n");
    if (!confirmAction(`"${name}" looks like an existing member:\n${existing}\n\nCreate "${name}" as a different person anyway?`)) {
      throw new Error(CANCELLED);
    }
    return createMember(name, "active", true);
  }
}

/** Compact actions menu for a row or card; items are buttons with the usual data attributes. */
function rowMenu(label: string, itemsHtml: string): string {
  return `<details class="row-menu">
    <summary class="quiet-button row-menu__toggle" aria-label="${escapeHtml(label)}"><span aria-hidden="true">⋯</span></summary>
    <div class="row-menu__list" role="menu">${itemsHtml}</div>
  </details>`;
}

// One open row menu at a time; Escape or an outside click closes it, choosing an item too.
document.addEventListener("toggle", (event) => {
  const menu = event.target as HTMLDetailsElement;
  if (!(menu instanceof HTMLDetailsElement) || !menu.classList.contains("row-menu") || !menu.open) return;
  document.querySelectorAll<HTMLDetailsElement>("details.row-menu[open]").forEach((other) => {
    if (other !== menu) other.open = false;
  });
  menu.querySelector<HTMLElement>("[role=menuitem]")?.focus();
}, true);
document.addEventListener("click", (event) => {
  const target = event.target as HTMLElement;
  document.querySelectorAll<HTMLDetailsElement>("details.row-menu[open]").forEach((menu) => {
    if (!menu.contains(target) || target.closest("[role=menuitem]")) menu.open = false;
  });
});
document.addEventListener("keydown", (event) => {
  const menu = (event.target as HTMLElement).closest?.("details.row-menu[open]") as HTMLDetailsElement | null;
  if (!menu) return;
  const items = [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")];
  const index = items.indexOf(document.activeElement as HTMLElement);
  if (event.key === "Escape") {
    event.preventDefault();
    menu.open = false;
    menu.querySelector("summary")?.focus();
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    items[(index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
  }
});

const STAT_HELP: Record<string, string> = {
  "Total 24hr duties": "All 24-hour duty assignments counted in the selected historical period.",
  "Weekend 24hr": "24-hour duties that happened on Saturdays or Sundays.",
  "Weekend share": "The percentage of all 24-hour duties that fell on weekends.",
  "Avg per active person": "Average 24-hour duty load among people active in the analysed period.",
  "Personnel in list": "Total department members currently included in the database.",
  "Active personnel": "Members marked active and expected to be considered for planning.",
  "Months analysed": "Historical months included in this analysis.",
  "Assignments reviewed": "Duty assignment records read from the imported historical rota data.",
  People: "Department members stored in the system.",
  "Duty assignments": "Imported or saved records linking a person to a duty slot.",
  "Unit postings": "Records linking members to units or call levels for a month.",
  "Duty slots": "Duty positions stored in the system before a person is assigned.",
  "Import batches": "Historical import runs saved by the software.",
  "Import warnings": "Rows or labels that need review after import or diagnostics.",
  "Leave requests": "Leave records for the selected month, including approved and pending review leave.",
  "People on leave": "Unique department members with approved or pending leave records in this month.",
  "Total leave days": "Total calendar days covered by active leave records in this month.",
  "Highest day pressure": "The largest returned number of active leave entries on any one day in this month, including requests awaiting review.",
  "By Call Level": "Leave totals grouped by the member's department call level.",
  "By Unit": "Leave totals grouped by the unit assigned in Unit Management.",
  "Pressure By Call Level": "Generator-facing leave pressure grouped by call level.",
  "Pressure By Unit": "Generator-facing leave pressure grouped by assigned unit.",
  Assignments: "Current monthly unit assignment records.",
  "Active units": "Units currently marked active in Unit Management.",
  "Unit leave person-dates": "Distinct people on each active leave date during their dated unit-board posting. Partial dates count as touched dates, not entitlement days; conflicting units are unresolved.",
  "Errors / warnings": "Unit setup issues found before rota generation.",
  "Duty types": "Configurable duty categories available to the rota generator.",
  "Rest hours": "Minimum rest gap after a 24-hour duty.",
  "Warning threshold": "Leave pressure level where the software asks for review but still allows planning.",
  "Hard block threshold": "Leave pressure level where adjustable slots are blocked or skipped.",
  "Included units": "Units selected to participate in this month's rota generation.",
  "Excluded units": "Units deliberately excluded from this month's rota generation.",
  "Ready included": "Included units with enough basic setup to proceed.",
  "Need review": "Items that can proceed only after board review or explanation.",
  "Template slots": "Empty duty slots generated for the month before people are assigned.",
  "Ready slots": "Generated empty slots that passed the current leave-pressure checks.",
  "Blocked/skipped": "Adjustable slots skipped because rules or leave pressure made them unsafe.",
  "Safety checked": "Generated slots checked against current leave, unit membership, same-day duties, and rest rules.",
  "Safe slots": "Slots with enough eligible available members under the current rules.",
  "Needs review": "Slots that can still be planned, but have pending leave or staffing pressure that needs board review.",
  "Cannot assign": "Duties where leave, rest, staffing, or eligibility rules prevent a safe assignment.",
  "Hard blocked": "Duties where leave, rest, staffing, or eligibility rules prevent a safe assignment.",
  "Minimum available": "Lowest available eligible member count found across unit-day safety checks.",
  "Assigned slots": "Generated slots that already have a saved member assignment.",
  "Open slots": "Generated slots that still need a member assignment.",
  "Suggestion slots": "Generated slots where the software found at least one candidate from Unit Management.",
  "Safe suggestions": "Candidates with no person-specific leave, rest, or validation blocker.",
  "Review suggestions": "Candidates that may be usable but need board review or an override reason.",
  "Blocked suggestions": "Candidates with hard blockers such as approved leave, rest conflict, or rule-limit problems.",
  "Auto-filled slots": "Slots assigned automatically using only top safe suggestions with clear validation.",
  "Left open": "Slots auto-fill deliberately did not assign, usually because they need review or have no safe candidate.",
  "Review left open": "Slots left open because the best candidate still needs board review.",
  "Blocked left open": "Slots left open because no safe candidate was available.",
  "Review items": "Open slots, warning slots, hard-blocked slots, and override assignments needing board attention.",
  "Hard-blocked items": "Review items with hard safety blockers under the current rule and leave data.",
  "Override assignments": "Saved assignments that include a board override reason.",
  "Exchange requests": "Requested member swaps recorded for this rota month.",
  "Pending exchanges": "Exchange requests still waiting for approval or override review.",
  "People assigned": "People who currently have at least one saved duty assignment in this rota month.",
  "Checklist blockers": "Publish checklist items that must be fixed before final approval.",
  "Checklist warnings": "Remaining warnings that can be published only with board confirmation.",
  "Invalid member names": "Member names that still need cleanup before reliable matching.",
  "Login accounts": "User accounts that can sign in to this website.",
  total: "People with leave recorded on this date.",
  approved: "Leave already marked approved.",
  "requested/review": "Leave requested or imported and still needing review.",
  "call groups": "Number of call-level groups represented in this day's leave list.",
};

function helpIcon(help: string): string {
  return `<button type="button" class="help-icon" data-help="${escapeHtml(help)}" aria-label="Explain this metric" aria-expanded="false">?</button>`;
}

function statLabel(label: string, help?: string): string {
  const description = help ?? STAT_HELP[label];
  return `<span class="stat-label">${escapeHtml(label)}${description ? helpIcon(description) : ""}</span>`;
}

function metricNumber(value: number | null | undefined): string | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value.toLocaleString() : undefined;
}

function metricCard(value: string | number | null | undefined, label: string, help?: string, className = ""): string {
  const classes = `metric${className ? ` ${className}` : ""}`;
  const missing = value == null || (typeof value === "number" && !Number.isFinite(value)) || (typeof value === "string" && !value.trim());
  return `<article class="${classes}"><span${missing ? ' class="is-missing"' : ""}>${escapeHtml(missing ? "Not reported" : String(value))}</span><p>${statLabel(label, help)}</p></article>`;
}

function analysisCallLevelLabel(key: string): string {
  return (
    ({
      CO_1ST_CALL: "Co 1st Call",
      "1ST_CALL": "1st Call",
      "2ND_CALL": "2nd Call",
      "3RD_CALL": "3rd Call",
      CO_4TH_CALL: "Co 4th Call",
      "4TH_CALL": "4th Call",
      "5TH_CALL": "5th Call",
    } as Record<string, string>)[key] ?? key
  );
}

function renderMiniRank(people: AnalysisPerson[], key: keyof AnalysisPerson): string {
  if (!people.length) return `<p class="empty-state">No data</p>`;
  return people
    .map(
      (person, index) => `
        <div class="rank-row">
          <button class="person-link" data-analysis-person="${escapeHtml(person.name)}">${index + 1}. ${escapeHtml(person.name)}</button>
          <strong>${Number(person[key])}</strong>
        </div>
      `,
    )
    .join("");
}

function renderMiniRankValue(people: AnalysisPerson[], valueFor: (person: AnalysisPerson) => number): string {
  if (!people.length) return `<p class="empty-state">No data</p>`;
  return people
    .map(
      (person, index) => `
        <div class="rank-row">
          <button class="person-link" data-analysis-person="${escapeHtml(person.name)}">${index + 1}. ${escapeHtml(person.name)}</button>
          <strong>${valueFor(person)}</strong>
        </div>
      `,
    )
    .join("");
}

function renderAnalysisDataCard(
  title: string,
  rows: Array<[string, string | number]>,
  personName?: string,
): string {
  const heading = personName
    ? `<button class="person-link" data-analysis-person="${escapeHtml(personName)}">${escapeHtml(title)}</button>`
    : escapeHtml(title);
  return `
    <article class="data-card analysis-data-card">
      <div class="data-card-title">${heading}</div>
      ${rows
        .map(
          ([label, value]) => `
            <div class="data-card-row">
              <span class="data-card-label">${escapeHtml(label)}</span>
              <span class="data-card-value">${value}</span>
            </div>
          `,
        )
        .join("")}
    </article>
  `;
}

function renderBarChart(
  entries: Array<{ label: string; total: number; weekend?: number; title?: string }>,
  title: string,
): string {
  return renderAnalysisBars(entries, title);
}

function renderMonthBars(): string {
  if (!analysis) return "";
  return renderBarChart(
    analysis.months.map((month) => ({
      label: analysis!.month_labels[month],
      total: analysis!.month_stats[month].total_24hr,
      weekend: analysis!.month_stats[month].weekend_24hr,
    })),
    "Monthly 24hr Load",
  );
}

function renderDayBars(): string {
  if (!analysis) return "";
  const totals = Object.fromEntries(analysis.days.map((day) => [day, 0]));
  analysis.people.forEach((person) => {
    analysis!.days.forEach((day) => {
      totals[day] += person.day_breakdown[day] ?? 0;
    });
  });
  return renderBarChart(
    analysis.days.map((day) => ({
      label: day.slice(0, 3),
      title: day,
      total: totals[day],
      weekend: day === "Saturday" || day === "Sunday" ? totals[day] : 0,
    })),
    "Day of Week Pattern",
  );
}

// ── Tab: Overview ─────────────────────────────────────────────────────────────
function renderAnalysisOverviewTab(): string {
  if (!analysis) return "";
  const categories = Object.entries(analysis.duty_category_totals)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([key, value]) => `
        <div class="category-pill">
          <span>${categoryLabel(key)}</span>
          <strong>${value}</strong>
        </div>
      `,
    )
    .join("");
  const monthPersonEntries = analysis.months.map((month) => ({
    label: analysis!.month_labels[month],
    total: analysis!.month_stats[month].persons,
  }));
  return `
    <div class="summary-grid four-col board-metrics">
      ${metricCard(metricNumber(analysis.summary.total_24hr), "Total 24hr duties", undefined, "metric-primary")}
      ${metricCard(metricNumber(analysis.summary.total_weekend_24hr), "Weekend 24hr", undefined, "metric-weekend")}
      ${metricCard(Number.isFinite(analysis.summary.weekend_percent) ? `${analysis.summary.weekend_percent}%` : undefined, "Weekend share")}
      ${metricCard(analysis.summary.avg_24hr_per_active_person, "Avg per active person")}
    </div>
    <div class="summary-grid four-col">
      ${metricCard(analysis.summary.personnel, "Personnel in list")}
      ${metricCard(analysis.summary.active_personnel, "Active personnel")}
      ${metricCard(analysis.summary.months, "Months analysed")}
      ${metricCard(metricNumber(analysis.summary.total_records), "Assignments reviewed")}
    </div>
    <div class="analytics-grid">
      <article class="panel chart-panel">
        <h3>Monthly 24hr Load</h3>
        ${renderMonthBars()}
      </article>
      <article class="panel chart-panel">
        <h3>Day of Week Pattern</h3>
        ${renderDayBars()}
      </article>
    </div>
    <div class="analytics-grid">
      <article class="panel chart-panel">
        <h3>People Active by Month</h3>
        ${renderBarChart(monthPersonEntries, "People Active by Month")}
      </article>
      <article class="panel">
        <h3>Duty Mix</h3>
        <div class="category-grid">${categories}</div>
      </article>
    </div>
    <div class="analytics-grid">
      <article class="panel">
        <h3>Top Total 24hr</h3>
        ${renderMiniRank(topPeople("total_24hr"), "total_24hr")}
      </article>
      <article class="panel">
        <h3>Top Weekend 24hr</h3>
        ${renderMiniRank(topPeople("total_weekend_24hr"), "total_weekend_24hr")}
      </article>
    </div>
  `;
}

// ── Tab: Personnel ────────────────────────────────────────────────────────────
function filteredSortedPeople(): AnalysisPerson[] {
  if (!analysis) return [];
  const q = analysisPersonSearch.toLowerCase();
  const list = analysis.people.filter((p) => !q || p.name.toLowerCase().includes(q));
  return list.sort((a, b) => {
    const av = Number(a[analysisPersonSort]);
    const bv = Number(b[analysisPersonSort]);
    if (bv !== av) return analysisPersonSortDir === "desc" ? bv - av : av - bv;
    return a.name.localeCompare(b.name);
  });
}

function renderSortTh(label: string, key: keyof AnalysisPerson): string {
  const active = analysisPersonSort === key;
  const dir = active ? (analysisPersonSortDir === "desc" ? " ↓" : " ↑") : "";
  const sortAttr = active ? `aria-sort="${analysisPersonSortDir === "desc" ? "descending" : "ascending"}"` : 'aria-sort="none"';
  return `<th><button class="table-sort${active ? " sort-active" : ""}" data-person-sort="${key}" ${sortAttr}>${label}${dir}</button></th>`;
}

function refreshPersonnelResultsInPlace(): boolean {
  const TID = "personnel";
  const tbody = document.getElementById("analysis-person-tbody");
  const cards = document.getElementById("analysis-person-cards");
  const count = document.getElementById("analysis-person-count");
  if (!tbody || !cards || !count) return false;

  const people = filteredSortedPeople();
  const pageItems = paginate(people, TID);
  const offset = getPage(TID) * getPageSize(TID);
  const rows = pageItems.map((person, index) => `
        <tr>
          <td>
            <button class="person-link" data-analysis-person="${escapeHtml(person.name)}">${offset + index + 1}. ${escapeHtml(person.name)}</button>
            <small>${person.months_active.length} mo active${person.promotions.length ? ` · ${person.promotions.length} promo${person.promotions.length > 1 ? "s" : ""}` : ""}</small>
          </td>
          <td class="num">${person.total_24hr}</td>
          <td class="num">${person.total_weekend_24hr}</td>
          <td class="num">${person.total_weekday_24hr}</td>
          <td class="num">${person.main_24hr}</td>
          <td class="num">${person.cb_24hr}</td>
          <td class="num">${person.rc_24hr}</td>
          <td class="num">${person.schell}</td>
          <td class="num">${person.floating}</td>
          <td class="num">${person.caesar_b}</td>
          <td class="num">${person.cart}</td>
          <td class="num">${person.pac}</td>
          <td class="num">${analysisShiftTotal(person)}</td>
        </tr>
      `).join("");
  const cardHtml = pageItems.map((person, index) => `
    <article class="data-card">
      <div class="data-card-row">
        <span class="data-card-label">Name</span>
        <span class="data-card-value"><button class="person-link" data-analysis-person="${escapeHtml(person.name)}">${offset + index + 1}. ${escapeHtml(person.name)}</button></span>
      </div>
      <div class="data-card-row"><span class="data-card-label">Total 24hr</span><span class="data-card-value">${person.total_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">Weekend</span><span class="data-card-value">${person.total_weekend_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">Main</span><span class="data-card-value">${person.main_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">CB</span><span class="data-card-value">${person.cb_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">RC</span><span class="data-card-value">${person.rc_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">Schell</span><span class="data-card-value">${person.schell}</span></div>
    </article>
  `).join("");

  const paginatorHtml = renderPaginator(TID, people.length);
  tbody.innerHTML = rows || `<tr><td colspan="13" class="empty">No results.</td></tr>`;
  const tablePaginator = document.getElementById("personnel-table-paginator");
  if (tablePaginator) tablePaginator.innerHTML = paginatorHtml;
  cards.innerHTML = (cardHtml || `<p class="empty">No results.</p>`) + paginatorHtml;
  count.textContent = `${people.length} of ${analysis?.people.length ?? 0} people`;
  return true;
}

function renderAnalysisPersonnelTab(): string {
  const TID = "personnel";
  const people = filteredSortedPeople();
  const pageItems = paginate(people, TID);
  const offset = getPage(TID) * getPageSize(TID);
  const rows = pageItems
    .map(
      (person, index) => `
        <tr>
          <td>
            <button class="person-link" data-analysis-person="${escapeHtml(person.name)}">${offset + index + 1}. ${escapeHtml(person.name)}</button>
            <small>${person.months_active.length} mo active${person.promotions.length ? ` · ${person.promotions.length} promo${person.promotions.length > 1 ? "s" : ""}` : ""}</small>
          </td>
          <td class="num">${person.total_24hr}</td>
          <td class="num">${person.total_weekend_24hr}</td>
          <td class="num">${person.total_weekday_24hr}</td>
          <td class="num">${person.main_24hr}</td>
          <td class="num">${person.cb_24hr}</td>
          <td class="num">${person.rc_24hr}</td>
          <td class="num">${person.schell}</td>
          <td class="num">${person.floating}</td>
          <td class="num">${person.caesar_b}</td>
          <td class="num">${person.cart}</td>
          <td class="num">${person.pac}</td>
          <td class="num">${analysisShiftTotal(person)}</td>
        </tr>
      `,
    )
    .join("");

  const cards = paginate(people, TID).map((person, index) => `
    <article class="data-card">
      <div class="data-card-row">
        <span class="data-card-label">Name</span>
        <span class="data-card-value"><button class="person-link" data-analysis-person="${escapeHtml(person.name)}">${offset + index + 1}. ${escapeHtml(person.name)}</button></span>
      </div>
      <div class="data-card-row"><span class="data-card-label">Total 24hr</span><span class="data-card-value">${person.total_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">Weekend</span><span class="data-card-value">${person.total_weekend_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">Main</span><span class="data-card-value">${person.main_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">CB</span><span class="data-card-value">${person.cb_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">RC</span><span class="data-card-value">${person.rc_24hr}</span></div>
      <div class="data-card-row"><span class="data-card-label">Schell</span><span class="data-card-value">${person.schell}</span></div>
    </article>
  `).join("");

  return `
    <div class="analysis-toolbar">
      <label for="analysis-person-search" class="visually-hidden">Search personnel</label>
      <input id="analysis-person-search" class="analysis-search" placeholder="Search personnel…" value="${escapeHtml(analysisPersonSearch)}" aria-label="Search personnel" />
      <span id="analysis-person-count" class="analysis-count">${people.length} of ${analysis?.people.length ?? 0} people</span>
    </div>
    <section class="panel table-panel hide-mobile">
      <table class="analysis-table">
        <thead>
          <tr>
            <th>Name</th>
            ${renderSortTh("Total 24hr", "total_24hr")}
            ${renderSortTh("Weekend", "total_weekend_24hr")}
            ${renderSortTh("Weekday", "total_weekday_24hr")}
            ${renderSortTh("Main", "main_24hr")}
            ${renderSortTh("CB", "cb_24hr")}
            ${renderSortTh("RC", "rc_24hr")}
            ${renderSortTh("Schell", "schell")}
            ${renderSortTh("Float", "floating")}
            ${renderSortTh("Caesar B", "caesar_b")}
            ${renderSortTh("CART", "cart")}
            ${renderSortTh("PAC", "pac")}
            <th>Shifts</th>
          </tr>
        </thead>
        <tbody id="analysis-person-tbody">${rows || `<tr><td colspan="13" class="empty">No results.</td></tr>`}</tbody>
      </table>
      <div id="personnel-table-paginator">${renderPaginator(TID, people.length)}</div>
    </section>
    <section id="analysis-person-cards" class="card-list">
      ${cards || `<p class="empty">No results.</p>`}
      ${renderPaginator(TID, people.length)}
    </section>
  `;
}

// ── Tab: Weekend ──────────────────────────────────────────────────────────────
function renderAnalysisWeekendTab(): string {
  if (!analysis) return "";
  const TID = "weekend";
  const weekendPeople = [...analysis.people]
    .filter((p) => p.total_weekend_24hr > 0)
    .sort((a, b) => b.total_weekend_24hr - a.total_weekend_24hr);

  const topSat = [...weekendPeople]
    .sort((a, b) => (b.day_breakdown["Saturday"] ?? 0) - (a.day_breakdown["Saturday"] ?? 0))
    .slice(0, 10);
  const topSun = [...weekendPeople]
    .sort((a, b) => (b.day_breakdown["Sunday"] ?? 0) - (a.day_breakdown["Sunday"] ?? 0))
    .slice(0, 10);

  const weekendMonthEntries = analysis.months.map((month) => ({
    label: analysis!.month_labels[month],
    total: analysis!.month_stats[month].weekend_24hr,
  }));

  const pageItems = paginate(weekendPeople, TID);
  const offset = getPage(TID) * getPageSize(TID);
  const rows = pageItems
    .map(
      (p, i) => `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${offset + i + 1}. ${escapeHtml(p.name)}</button></td>
          <td class="num">${p.total_weekend_24hr}</td>
          <td class="num">${p.day_breakdown["Saturday"] ?? 0}</td>
          <td class="num">${p.day_breakdown["Sunday"] ?? 0}</td>
          <td class="num">${p.total_24hr > 0 ? Math.round((p.total_weekend_24hr / p.total_24hr) * 100) : 0}%</td>
        </tr>
      `,
    )
    .join("");
  const cards = weekendPeople
    .map((p, i) =>
      renderAnalysisDataCard(`${i + 1}. ${p.name}`, [
        ["Total Weekend", p.total_weekend_24hr],
        ["Saturdays", p.day_breakdown["Saturday"] ?? 0],
        ["Sundays", p.day_breakdown["Sunday"] ?? 0],
        ["Share of Total", `${p.total_24hr > 0 ? Math.round((p.total_weekend_24hr / p.total_24hr) * 100) : 0}%`],
      ], p.name),
    )
    .join("");

  return `
    <div class="analytics-grid">
      <article class="panel chart-panel">
        <h3>Weekend 24hr Duties per Month</h3>
        ${renderBarChart(weekendMonthEntries, "Weekend 24hr Duties per Month")}
      </article>
      <div class="weekend-rank-grid">
        <article class="panel">
          <h3>Top Saturday</h3>
          ${topSat
            .filter((p) => (p.day_breakdown["Saturday"] ?? 0) > 0)
            .map((p, i) => `<div class="rank-row"><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${i + 1}. ${escapeHtml(p.name)}</button><strong>${p.day_breakdown["Saturday"] ?? 0}</strong></div>`)
            .join("")}
        </article>
        <article class="panel">
          <h3>Top Sunday</h3>
          ${topSun
            .filter((p) => (p.day_breakdown["Sunday"] ?? 0) > 0)
            .map((p, i) => `<div class="rank-row"><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${i + 1}. ${escapeHtml(p.name)}</button><strong>${p.day_breakdown["Sunday"] ?? 0}</strong></div>`)
            .join("")}
        </article>
      </div>
    </div>
    <section class="panel table-panel hide-mobile" style="margin-top:16px">
      <table class="analysis-table">
        <thead>
          <tr>
            <th>Name</th>
            <th class="num">Total Weekend</th>
            <th class="num">Saturdays</th>
            <th class="num">Sundays</th>
            <th class="num">% of Total</th>
          </tr>
        </thead>
        <tbody>${rows || `<tr><td colspan="5" class="empty">No weekend duties.</td></tr>`}</tbody>
      </table>
      ${renderPaginator(TID, weekendPeople.length)}
    </section>
    <section class="card-list analysis-card-list">${cards || `<p class="empty">No weekend duties.</p>`}${renderPaginator(TID, weekendPeople.length)}</section>
  `;
}

// ── Tab: Duty Types ───────────────────────────────────────────────────────────
function renderAnalysisDutyTypesTab(): string {
  if (!analysis) return "";
  const TID = "duty-types";
  const dutyKeys: Array<[string, keyof AnalysisPerson]> = [
    ["Main 24hr", "main_24hr"],
    ["CB 24hr", "cb_24hr"],
    ["RC 24hr", "rc_24hr"],
    ["Schell", "schell"],
    ["Floating", "floating"],
    ["Caesar B", "caesar_b"],
  ];
  const rankSections = dutyKeys
    .map(([label, key]) => {
      const top = topPeople(key, 10);
      if (!top.length) return "";
      return `<article class="panel"><h3>${label}</h3>${renderMiniRank(top, key)}</article>`;
    })
    .join("");
  const allDutyPeople = [...analysis.people]
    .filter((p) => p.total_24hr > 0)
    .sort((a, b) => b.total_24hr - a.total_24hr);
  const pageItems = paginate(allDutyPeople, TID);
  const offset = getPage(TID) * getPageSize(TID);
  const dutyTypeRows = pageItems
    .map((p, i) => ({
      person: p,
      row: `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${offset + i + 1}. ${escapeHtml(p.name)}</button></td>
          <td class="num">${p.total_24hr}</td>
          <td class="num">${p.main_24hr}</td>
          <td class="num">${p.cb_24hr}</td>
          <td class="num">${p.rc_24hr}</td>
          <td class="num">${p.schell}</td>
          <td class="num">${p.floating}</td>
          <td class="num">${p.caesar_b}</td>
        </tr>
      `,
    }));
  const dutyTypeCards = dutyTypeRows
    .map(({ person }, i) =>
      renderAnalysisDataCard(`${offset + i + 1}. ${person.name}`, [
        ["Total 24hr", person.total_24hr],
        ["Main", person.main_24hr],
        ["CB", person.cb_24hr],
        ["RC", person.rc_24hr],
        ["Schell", person.schell],
        ["Floating", person.floating],
        ["Caesar B", person.caesar_b],
      ], person.name),
    )
    .join("");
  return `
    <div class="analysis-duty-grid">${rankSections}</div>
    <section class="panel table-panel hide-mobile" style="margin-top:16px">
      <table class="analysis-table">
        <thead>
          <tr>
            <th>Name</th>
            <th class="num">Total 24hr</th>
            <th class="num">Main</th>
            <th class="num">CB</th>
            <th class="num">RC</th>
            <th class="num">Schell</th>
            <th class="num">Floating</th>
            <th class="num">Caesar B</th>
          </tr>
        </thead>
        <tbody>${dutyTypeRows.map((item) => item.row).join("") || `<tr><td colspan="8" class="empty">No data.</td></tr>`}</tbody>
      </table>
      ${renderPaginator(TID, allDutyPeople.length)}
    </section>
    <section class="card-list analysis-card-list">${dutyTypeCards || `<p class="empty">No data.</p>`}${renderPaginator(TID, allDutyPeople.length)}</section>
  `;
}

// ── Tab: CART & Schell ────────────────────────────────────────────────────────
function renderAnalysisCartSchellTab(): string {
  if (!analysis) return "";
  const CART_TID = "cart-performers";
  const allCartPeople = [...analysis.people]
    .filter((p) => p.cart > 0)
    .sort((a, b) => b.cart - a.cart);
  const cartOffset = getPage(CART_TID) * getPageSize(CART_TID);
  const cartRows = paginate(allCartPeople, CART_TID)
    .map((p, i) => ({
      person: p,
      row: `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${cartOffset + i + 1}. ${escapeHtml(p.name)}</button></td>
          <td class="num">${p.cart}</td>
          <td class="num">${p.schell}</td>
          <td class="num">${p.floating}</td>
        </tr>
      `,
    }));
  const schellOnlyRows = [...analysis.people]
    .filter((p) => p.schell > 0 && p.cart === 0)
    .sort((a, b) => b.schell - a.schell)
    .map((p, i) => ({
      person: p,
      row: `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${i + 1}. ${escapeHtml(p.name)}</button></td>
          <td class="num">${p.schell}</td>
          <td class="num">${p.floating}</td>
        </tr>
      `,
    }));
  const cartCards = cartRows
    .map(({ person }, i) =>
      renderAnalysisDataCard(`${cartOffset + i + 1}. ${person.name}`, [
        ["CART", person.cart],
        ["Schell", person.schell],
        ["Floating", person.floating],
      ], person.name),
    )
    .join("");
  const schellCards = schellOnlyRows
    .map(({ person }, i) =>
      renderAnalysisDataCard(`${i + 1}. ${person.name}`, [
        ["Schell", person.schell],
        ["Floating", person.floating],
      ], person.name),
    )
    .join("");
  return `
    <div class="analytics-grid">
      <article class="panel">
        <h3>Top CART</h3>
        ${renderMiniRank(topPeople("cart", 12), "cart")}
      </article>
      <article class="panel">
        <h3>Top Schell</h3>
        ${renderMiniRank(topPeople("schell", 12), "schell")}
      </article>
    </div>
    <div class="analytics-grid" style="margin-top:16px">
      <section class="panel table-panel hide-mobile">
        <h3 style="padding:14px 16px 0">CART Performers</h3>
        <table class="analysis-table">
          <thead><tr><th>Name</th><th class="num">CART</th><th class="num">Schell</th><th class="num">Floating</th></tr></thead>
          <tbody>${cartRows.map((item) => item.row).join("") || `<tr><td colspan="4" class="empty">No CART duties.</td></tr>`}</tbody>
        </table>
        ${renderPaginator(CART_TID, allCartPeople.length)}
      </section>
      <section class="panel table-panel hide-mobile">
        <h3 style="padding:14px 16px 0">Schell Only (No CART)</h3>
        <table class="analysis-table">
          <thead><tr><th>Name</th><th class="num">Schell</th><th class="num">Floating</th></tr></thead>
          <tbody>${schellOnlyRows.map((item) => item.row).join("") || `<tr><td colspan="3" class="empty">No data.</td></tr>`}</tbody>
        </table>
      </section>
    </div>
    <section class="mobile-section card-list analysis-card-list">
      <h3>CART Performers</h3>
      ${cartCards || `<p class="empty">No CART duties.</p>`}
      ${renderPaginator(CART_TID, allCartPeople.length)}
    </section>
    <section class="mobile-section card-list analysis-card-list">
      <h3>Schell Only (No CART)</h3>
      ${schellCards || `<p class="empty">No data.</p>`}
    </section>
  `;
}

// ── Tab: 5th Call ─────────────────────────────────────────────────────────────
function renderAnalysisFifthCallTab(): string {
  if (!analysis) return "";
  const TID = "fifth-call";
  const fifthPeople = [...analysis.people]
    .filter((p) => p.fifth_call > 0)
    .sort((a, b) => b.fifth_call - a.fifth_call);
  const monthTotals = analysis.months.map((month) => ({
    label: analysis!.month_labels[month],
    total: analysis!.people.reduce((sum, p) => sum + (p.fifth_call_monthly[month] ?? 0), 0),
  }));
  const pageItems = paginate(fifthPeople, TID);
  const offset = getPage(TID) * getPageSize(TID);
  const rows = pageItems
    .map((p, i) => ({
      person: p,
      row: `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${offset + i + 1}. ${escapeHtml(p.name)}</button></td>
          <td class="num">${p.fifth_call}</td>
          <td class="num">${p.fifth_call_weekend}</td>
          <td class="num">${p.fifth_call - p.fifth_call_weekend}</td>
          ${analysis!.months.map((m) => `<td class="num">${p.fifth_call_monthly[m] ?? 0}</td>`).join("")}
        </tr>
      `,
    }));
  const cards = rows
    .map(({ person }, i) => {
      const activeMonths = analysis!.months
        .filter((m) => (person.fifth_call_monthly[m] ?? 0) > 0)
        .map((m) => `${analysis!.month_labels[m]}: ${person.fifth_call_monthly[m]}`)
        .join(", ");
      return renderAnalysisDataCard(`${offset + i + 1}. ${person.name}`, [
        ["Total", person.fifth_call],
        ["Weekend", person.fifth_call_weekend],
        ["Weekday", person.fifth_call - person.fifth_call_weekend],
        ["Active Months", activeMonths || "-"],
      ], person.name);
    })
    .join("");
  return `
    <div class="analytics-grid">
      <article class="panel chart-panel">
        <h3>5th Call Duties per Month</h3>
        ${renderBarChart(monthTotals, "5th Call Duties per Month")}
      </article>
      <article class="panel">
        <h3>Top 5th Call</h3>
        ${renderMiniRank(topPeople("fifth_call", 12), "fifth_call")}
      </article>
    </div>
    <section class="panel table-panel hide-mobile" style="margin-top:16px">
      <table class="analysis-table">
        <thead>
          <tr>
            <th>Name</th>
            <th class="num">Total</th>
            <th class="num">Weekend</th>
            <th class="num">Weekday</th>
            ${analysis.months.map((m) => `<th class="num">${analysis!.month_labels[m]}</th>`).join("")}
          </tr>
        </thead>
        <tbody>${rows.map((item) => item.row).join("") || `<tr><td colspan="${4 + analysis.months.length}" class="empty">No 5th call duties.</td></tr>`}</tbody>
      </table>
      ${renderPaginator(TID, fifthPeople.length)}
    </section>
    <section class="card-list analysis-card-list">${cards || `<p class="empty">No 5th call duties.</p>`}${renderPaginator(TID, fifthPeople.length)}</section>
  `;
}

// ── Tab: Shifts & PAC ─────────────────────────────────────────────────────────
function renderAnalysisShiftsPacTab(): string {
  if (!analysis) return "";
  const TID = "shifts-pac";
  const allShiftsPac = [...analysis.people]
    .filter((p) => p.pac > 0 || analysisShiftTotal(p) > 0 || p.caesar_a > 0 || p.rc12hr > 0 || p.cb_co12hr > 0)
    .sort((a, b) => b.pac + analysisShiftTotal(b) - (a.pac + analysisShiftTotal(a)));
  const pageItems = paginate(allShiftsPac, TID);
  const offset = getPage(TID) * getPageSize(TID);
  const rows = pageItems
    .map((p, i) => ({
      person: p,
      row: `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${offset + i + 1}. ${escapeHtml(p.name)}</button></td>
          <td class="num">${p.pac}</td>
          <td class="num">${analysisShiftTotal(p)}</td>
          <td class="num">${p.main_shift}</td>
          <td class="num">${p.rc_shift}</td>
          <td class="num">${p.pb_shift}</td>
          <td class="num">${p.caesar_a}</td>
          <td class="num">${p.rc12hr}</td>
          <td class="num">${p.cb_co12hr}</td>
        </tr>
      `,
    }));
  const cards = rows
    .map(({ person }, i) =>
      renderAnalysisDataCard(`${offset + i + 1}. ${person.name}`, [
        ["PAC", person.pac],
        ["Shifts", analysisShiftTotal(person)],
        ["Main Shift", person.main_shift],
        ["RC Shift", person.rc_shift],
        ["PB Shift", person.pb_shift],
        ["Caesar A", person.caesar_a],
        ["RC 12hr", person.rc12hr],
        ["CB Co 12hr", person.cb_co12hr],
      ], person.name),
    )
    .join("");
  return `
    <div class="analytics-grid">
      <article class="panel">
        <h3>Top PAC Duties</h3>
        ${renderMiniRank(topPeople("pac", 12), "pac")}
      </article>
      <article class="panel">
        <h3>Top Shifts</h3>
        ${renderMiniRankValue([...analysis.people].filter((person) => analysisShiftTotal(person) > 0).sort((a, b) => analysisShiftTotal(b) - analysisShiftTotal(a)).slice(0, 12), analysisShiftTotal)}
      </article>
    </div>
    <section class="panel table-panel hide-mobile" style="margin-top:16px">
      <table class="analysis-table">
        <thead>
          <tr>
            <th>Name</th>
            <th class="num">PAC</th>
            <th class="num">Shifts</th>
            <th class="num">Main</th>
            <th class="num">RC</th>
            <th class="num">PB</th>
            <th class="num">Caesar A</th>
            <th class="num">RC 12hr</th>
            <th class="num">CB Co 12hr</th>
          </tr>
        </thead>
        <tbody>${rows.map((item) => item.row).join("") || `<tr><td colspan="9" class="empty">No shift/PAC data.</td></tr>`}</tbody>
      </table>
      ${renderPaginator(TID, allShiftsPac.length)}
    </section>
    <section class="card-list analysis-card-list">${cards || `<p class="empty">No shift/PAC data.</p>`}${renderPaginator(TID, allShiftsPac.length)}</section>
  `;
}

// ── Tab: Postings ─────────────────────────────────────────────────────────────
function renderAnalysisPostingsTab(): string {
  if (!analysis) return "";
  const buckets: Array<[string, "pain_months" | "sicu_months" | "drp_months" | "neuro_icu_months", string]> = [
    ["Pain Call", "pain_months", "postings-pain"],
    ["SICU / ICU", "sicu_months", "postings-sicu"],
    ["DRP", "drp_months", "postings-drp"],
    ["Neuro ICU", "neuro_icu_months", "postings-neuro"],
  ];
  const sections = buckets
    .map(([label, key, tid]) => {
      const people = [...analysis!.people]
        .filter((p) => p[key].length > 0)
        .sort((a, b) => b[key].length - a[key].length);
      if (!people.length) return "";
      const pageItems = paginate(people, tid);
      const offset = getPage(tid) * getPageSize(tid);
      const rows = pageItems
        .map((p, i) => ({
          person: p,
          row: `
            <tr>
              <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${offset + i + 1}. ${escapeHtml(p.name)}</button></td>
              <td class="num">${p[key].length} mo</td>
              <td>${p[key].map((m) => analysis!.month_labels[m] ?? m).join(", ")}</td>
            </tr>
          `,
        }));
      const cards = rows
        .map(({ person }, i) =>
          renderAnalysisDataCard(`${offset + i + 1}. ${person.name}`, [
            ["Months", `${person[key].length} mo`],
            ["Period", person[key].map((m) => analysis!.month_labels[m] ?? m).join(", ")],
          ], person.name),
        )
        .join("");
      return `
        <section class="panel table-panel hide-mobile" style="margin-bottom:16px">
          <h3 style="padding:14px 16px 0">${label} <span class="posting-count">${people.length} people</span></h3>
          <table class="analysis-table">
            <thead><tr><th>Name</th><th class="num">Months</th><th>Period</th></tr></thead>
            <tbody>${rows.map((item) => item.row).join("")}</tbody>
          </table>
          ${renderPaginator(tid, people.length)}
        </section>
        <section class="mobile-section card-list analysis-card-list">
          <h3>${label} <span class="posting-count">${people.length} people</span></h3>
          ${cards}
          ${renderPaginator(tid, people.length)}
        </section>
      `;
    })
    .join("");
  return sections || `<section class="panel"><p class="empty-state">No posting data available.</p></section>`;
}

// ── Tab: Promotions ───────────────────────────────────────────────────────────
function renderAnalysisPromotionsTab(): string {
  if (!analysis) return "";
  const promoted = analysis.people
    .filter((p) => p.promotions.length > 0)
    .sort((a, b) => b.promotions.length - a.promotions.length);

  const timelineMap: Record<string, Array<{ name: string; from: string; to: string }>> = {};
  promoted.forEach((p) => {
    p.promotions.forEach((promo) => {
      const label = analysis!.month_labels[promo.month] ?? promo.month;
      if (!timelineMap[label]) timelineMap[label] = [];
      timelineMap[label].push({ name: p.name, from: promo.from, to: promo.to });
    });
  });

  const TL_TID = "promotions-timeline";
  const PP_TID = "promotions-by-person";
  const PROMO_PAGE = 15;

  const allTimelineItems = analysis.months.flatMap((m) => {
    const label = analysis!.month_labels[m];
    return (timelineMap[label] ?? []).map((c) => ({ label, c }));
  });
  const tlOffset = getPage(TL_TID) * getPageSize(TL_TID);
  const timelineRows = paginate(allTimelineItems, TL_TID, PROMO_PAGE)
    .map(({ label, c }) => `
          <tr>
            <td>${label}</td>
            <td><button class="person-link" data-analysis-person="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button></td>
            <td>${analysisCallLevelLabel(c.from)}</td>
            <td>→</td>
            <td><strong>${analysisCallLevelLabel(c.to)}</strong></td>
          </tr>
        `)
    .join("");
  const timelineCards = paginate(allTimelineItems, TL_TID, PROMO_PAGE)
    .map(({ label, c }) =>
      renderAnalysisDataCard(c.name, [
        ["Month", label],
        ["From", analysisCallLevelLabel(c.from)],
        ["To", analysisCallLevelLabel(c.to)],
      ], c.name),
    )
    .join("");

  const ppOffset = getPage(PP_TID) * getPageSize(PP_TID);
  const personRows = paginate(promoted, PP_TID, PROMO_PAGE)
    .map(
      (p, i) => `
        <tr>
          <td><button class="person-link" data-analysis-person="${escapeHtml(p.name)}">${ppOffset + i + 1}. ${escapeHtml(p.name)}</button></td>
          <td>${p.promotions.map((pr) => `${analysis!.month_labels[pr.month] ?? pr.month}: ${analysisCallLevelLabel(pr.from)} → ${analysisCallLevelLabel(pr.to)}`).join("<br>")}</td>
        </tr>
      `,
    )
    .join("");
  const personCards = paginate(promoted, PP_TID, PROMO_PAGE)
    .map((p, i) =>
      renderAnalysisDataCard(`${ppOffset + i + 1}. ${p.name}`, [
        [
          "Changes",
          p.promotions
            .map((pr) => `${analysis!.month_labels[pr.month] ?? pr.month}: ${analysisCallLevelLabel(pr.from)} -> ${analysisCallLevelLabel(pr.to)}`)
            .join("<br>"),
        ],
      ], p.name),
    )
    .join("");

  return `
    <div class="analytics-grid">
      <section class="panel table-panel hide-mobile">
        <h3 style="padding:14px 16px 0">Promotion Timeline</h3>
        <table class="analysis-table">
          <thead><tr><th>Month</th><th>Person</th><th>From</th><th></th><th>To</th></tr></thead>
          <tbody>${timelineRows || `<tr><td colspan="5" class="empty">No promotions detected.</td></tr>`}</tbody>
        </table>
        ${renderPaginator(TL_TID, allTimelineItems.length, PROMO_PAGE)}
      </section>
      <section class="panel table-panel hide-mobile">
        <h3 style="padding:14px 16px 0">Promotions by Person</h3>
        <table class="analysis-table">
          <thead><tr><th>Name</th><th>Call Level Changes</th></tr></thead>
          <tbody>${personRows || `<tr><td colspan="2" class="empty">No promotions.</td></tr>`}</tbody>
        </table>
        ${renderPaginator(PP_TID, promoted.length, PROMO_PAGE)}
      </section>
    </div>
    <section class="mobile-section card-list analysis-card-list">
      <h3>Promotion Timeline</h3>
      ${timelineCards || `<p class="empty">No promotions detected.</p>`}
      ${renderPaginator(TL_TID, allTimelineItems.length)}
    </section>
    <section class="mobile-section card-list analysis-card-list">
      <h3>Promotions by Person</h3>
      ${personCards || `<p class="empty">No promotions.</p>`}
      ${renderPaginator(PP_TID, promoted.length)}
    </section>
  `;
}

// ── Person Modal ──────────────────────────────────────────────────────────────
function openAnalysisPersonModal(button: HTMLButtonElement) {
  const rendered = renderedAnalysisPeople.get(button);
  const person = analysis?.people.find(item => item.name === button.dataset.analysisPerson);
  const id = rendered?.id ?? person?.person_id;
  if (!id) return;
  void openMemberWorkspaceWithParent(id, isAdminUser(), onMemberWorkspaceChanged, rendered?.ids ?? analysis?.people.map(p => p.person_id) ?? [], "duties");
}


// ── Preflight & Manual Review ─────────────────────────────────────────────────
function renderAnalysisPreflight(preflight: AnalysisPreflight): string {
  const issues = preflight.issues.map((issue) => {
    const lower = issue.toLowerCase();
    const target = lower.includes("mapping") || lower.includes("duty") ? "mappings" : "members";
    return `<li>${reviewButton({
      title: "Resolve Data Quality Item",
      status: "Needs Review",
      summary: issue,
      parameters: {
        periods: preflight.included_periods.length,
        invalid_members: preflight.counts.invalid_members,
        duplicate_groups: preflight.counts.duplicate_groups,
        unresolved_mappings: preflight.counts.unresolved_duty_mappings,
      },
      actions: [
        { label: target === "mappings" ? "Open Mappings" : "Open Members", kind: "navigate", target, variant: "primary" },
        { label: "Open Diagnostics", kind: "navigate", target: "diagnostics" },
      ],
    }, issue, "review-text-button")}</li>`;
  }).join("");
  const duplicateExamples = preflight.examples.duplicate_groups
    .map((group) => `${group.key}: ${group.names.join(", ")}`)
    .slice(0, 4)
    .join("<br>");
  return `
    <details class="panel quality-panel ${preflight.safe_to_publish ? "quality-ok" : "quality-warning"}">
      <summary>
        <span>Data Quality: ${preflight.safe_to_publish ? "✓ Ready" : "⚠ Needs Review"}</span>
        <span class="quality-status-badge">${preflight.included_periods.length} periods</span>
      </summary>
      <div class="quality-grid" style="margin-top:12px">
        <span><strong>${preflight.counts.invalid_members}</strong> ${reviewButton({ title: "Invalid Member Names", status: "Needs Review", summary: "Imported names look invalid and should be cleaned before analysis is trusted.", actions: [{ label: "Open Members", kind: "navigate", target: "members", variant: "primary" }] }, "invalid names", "review-inline-button")}</span>
        <span><strong>${preflight.counts.duplicate_groups}</strong> ${reviewButton({ title: "Duplicate Member Groups", status: "Needs Review", summary: "Possible duplicate members should be merged or marked intentionally separate.", actions: [{ label: "Open Members", kind: "navigate", target: "members", variant: "primary" }] }, "duplicate groups", "review-inline-button")}</span>
        <span><strong>${preflight.counts.unresolved_duty_mappings}</strong> ${reviewButton({ title: "Unresolved Duty Mappings", status: "Needs Review", summary: "Historical duty labels need target mappings before import/analysis is fully reliable.", actions: [{ label: "Open Mappings", kind: "navigate", target: "mappings", variant: "primary" }] }, "unresolved mappings", "review-inline-button")}</span>
        <span><strong>${preflight.counts.unknown_duty_types}</strong> ${reviewButton({ title: "Unknown Duty Types", status: "Needs Review", summary: "Unknown duty labels should be mapped or excluded by an admin.", actions: [{ label: "Open Mappings", kind: "navigate", target: "mappings", variant: "primary" }] }, "unknown duties", "review-inline-button")}</span>
      </div>
      ${issues ? `<ul class="quality-list">${issues}</ul>` : ""}
      ${duplicateExamples ? `<p class="quality-examples"><strong>Duplicate examples:</strong><br>${duplicateExamples}</p>` : ""}
      <p class="quality-examples"><strong>Included periods:</strong> ${preflight.included_periods.join(", ") || "None"}</p>
    </details>
  `;
}

function renderManualReview(review: AnalysisManualReview): string {
  const topRows = review.top_skipped_names
    .map(
      (row) => `
        <tr>
          <td><strong>${reviewButton({
            title: "Resolve Unresolved Name",
            status: row.status,
            summary: row.reason,
            parameters: { name: row.cleaned_person_name, rows: row.count },
            actions: [
              { label: "Open Members", kind: "navigate", target: "members", variant: "primary" },
              { label: "Open Mappings", kind: "navigate", target: "mappings" },
            ],
          }, row.cleaned_person_name, "review-text-button")}</strong><small>${row.reason}</small></td>
          <td>${row.status}</td>
          <td class="num">${row.count}</td>
        </tr>
      `,
    )
    .join("");
  const unmappedRows = review.unmapped_duty_rows
    .map(
      (row) => `
        <tr>
          <td>${row.source_file ?? ""}</td>
          <td>${reviewButton({
            title: "Resolve Unmapped Duty Label",
            status: "Needs Review",
            summary: row.message ?? "Duty label could not be mapped.",
            parameters: { file: row.source_file, sheet: row.sheet_name, row: row.row_index },
            actions: [{ label: "Open Mappings", kind: "navigate", target: "mappings", variant: "primary" }],
          }, row.message ?? "Review", "review-text-button")}</td>
        </tr>
      `,
    )
    .join("");
  const comparisonRows = review.reference_comparison
    .map(
      (row) => `
        <tr>
          <td>${row.period ?? ""}</td>
          <td class="num">${row.dry_run_24hr ?? ""}</td>
          <td class="num">${row.reference_24hr ?? ""}</td>
          <td class="num">${row.delta_24hr ?? ""}</td>
        </tr>
      `,
    )
    .join("");
  return `
    <details class="panel manual-review-panel">
      <summary>
        <span>Manual Review</span>
        <strong>${review.summary.unique_skipped_names} unresolved names</strong>
      </summary>
      <div class="review-metrics">
        <span><strong>${review.summary.skipped_names}</strong> skipped rows</span>
        <span><strong>${review.summary.unmapped_duty_warnings}</strong> unmapped duty labels</span>
        <span><strong>${review.summary.parser_warnings}</strong> parser warnings</span>
        <span><strong>${review.summary.main_24hr_gap}</strong> vs reference main 24hr</span>
      </div>
      <section class="table-panel review-comparison">
        <h3>Reference Comparison</h3>
        <table>
          <thead><tr><th>Month</th><th>Current</th><th>Reference</th><th>Delta</th></tr></thead>
          <tbody>${comparisonRows || `<tr><td colspan="4" class="empty">No reference comparison file found.</td></tr>`}</tbody>
        </table>
      </section>
      <div class="analytics-grid">
        <section class="table-panel">
          <h3>Top Unresolved Names</h3>
          <table>
            <thead><tr><th>Name</th><th>Status</th><th>Rows</th></tr></thead>
            <tbody>${topRows || `<tr><td colspan="3" class="empty">No unresolved names.</td></tr>`}</tbody>
          </table>
        </section>
        <section class="table-panel">
          <h3>Unmapped Duty Labels</h3>
          <table>
            <thead><tr><th>File</th><th>Issue</th></tr></thead>
            <tbody>${unmappedRows || `<tr><td colspan="2" class="empty">No unmapped duty labels.</td></tr>`}</tbody>
          </table>
        </section>
      </div>
    </details>
  `;
}

// ── Tab bar + main renderAnalysis ─────────────────────────────────────────────
const ANALYSIS_TABS = [
  { id: "overview", label: "Board Summary" },
  { id: "monthly-report", label: "Monthly Duty Report" },
  { id: "personnel", label: "People" },
  { id: "weekend", label: "Weekend Load" },
  { id: "duty-types", label: "Duty Mix" },
  { id: "cart-schell", label: "CART / Schell" },
  { id: "fifth-call", label: "5th Call" },
  { id: "shifts-pac", label: "PAC / Shifts" },
  { id: "postings", label: "Postings" },
  { id: "promotions", label: "Call Changes" },
] as const;

function renderAnalysisTabContent(): string {
  switch (analysisTab) {
    case "monthly-report":
      return monthlyStatisticsPlaceholder();
    case "personnel":
      return renderAnalysisPersonnelTab();
    case "weekend":
      return renderAnalysisWeekendTab();
    case "duty-types":
      return renderAnalysisDutyTypesTab();
    case "cart-schell":
      return renderAnalysisCartSchellTab();
    case "fifth-call":
      return renderAnalysisFifthCallTab();
    case "shifts-pac":
      return renderAnalysisShiftsPacTab();
    case "postings":
      return renderAnalysisPostingsTab();
    case "promotions":
      return renderAnalysisPromotionsTab();
    default:
      return renderAnalysisOverviewTab();
  }
}

let disposeMonthlyStatistics: (() => void) | undefined;
function mountMonthlyReport() {
  disposeMonthlyStatistics?.();
  const host = document.querySelector<HTMLElement>("[data-monthly-statistics]");
  disposeMonthlyStatistics = host ? mountMonthlyStatistics(host, rotaPublishMonth, month => { applyWorkingMonth(month); }) : undefined;
}

function refreshAnalysisTabContent() {
  const body = document.querySelector<HTMLDivElement>("#analysis-tab-body");
  if (!body) return;
  body.innerHTML = renderAnalysisTabContent();
  mountMonthlyReport();
  body.setAttribute("aria-labelledby", `analysis-tab-${analysisTab}`);
  document.querySelectorAll<HTMLButtonElement>("[data-analysis-tab]").forEach((btn) => {
    const selected = btn.dataset.analysisTab === analysisTab;
    btn.classList.toggle("active", selected);
    btn.setAttribute("aria-selected", String(selected));
    btn.tabIndex = selected ? 0 : -1;
  });
  revealAnalysisTab(document.querySelector<HTMLElement>(`[data-analysis-tab="${analysisTab}"]`));
}

function revealAnalysisTab(tab: HTMLElement | null) {
  const rail = tab?.closest<HTMLElement>(".analysis-tabs");
  if (!tab || !rail) return;
  const target = tab.getBoundingClientRect();
  const viewport = rail.getBoundingClientRect();
  if (target.left < viewport.left) rail.scrollLeft -= viewport.left - target.left;
  else if (target.right > viewport.right) rail.scrollLeft += target.right - viewport.right;
}

function bindAnalysisTabs() {
  const rail = document.querySelector<HTMLElement>(".analysis-tabs");
  if (!rail) return;
  rail.onkeydown = event => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-analysis-tab]");
    if (!target || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...rail.querySelectorAll<HTMLButtonElement>("[data-analysis-tab]")];
    const index = tabs.indexOf(target);
    const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1
      : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    tabs.forEach((tab, n) => { tab.tabIndex = n === next ? 0 : -1; });
    tabs[next].focus({ preventScroll: true });
    revealAnalysisTab(tabs[next]);
  };
  rail.addEventListener("focusin", event => revealAnalysisTab((event.target as HTMLElement).closest("[data-analysis-tab]")));
  revealAnalysisTab(rail.querySelector('[aria-selected="true"]'));
}

let analysisRefreshSequence = 0;
async function refreshChangedAnalysis() {
  if (activeView !== "analysis" || document.visibilityState !== "visible") return;
  const sequence = ++analysisRefreshSequence, route = viewSeq;
  const freshness = document.querySelector<HTMLElement>("[data-analysis-freshness]");
  if (freshness) freshness.textContent = "Checking saved Analysis figures...";
  try {
    const latest = await getAnalysisDashboard();
    if (sequence !== analysisRefreshSequence || activeView !== "analysis" || route !== viewSeq) return;
    analysis = latest;
    if (freshness) freshness.textContent = `Analysis checked at ${new Date().toLocaleTimeString()}. Monthly report shows its saved-rota status separately.`;
    if (analysisTab !== "monthly-report") refreshAnalysisTabContent();
  } catch {
    if (freshness && sequence === analysisRefreshSequence) freshness.textContent = "Analysis could not refresh. Previously loaded figures may be outdated; reopen Analysis to retry.";
  }
}
window.addEventListener("focus", () => { void refreshChangedAnalysis(); });
document.addEventListener("visibilitychange", () => { void refreshChangedAnalysis(); });
window.setInterval(() => { void refreshChangedAnalysis(); }, 60000);

async function renderAnalysis() {
  const current = renderTicket();
  setHeader("Analysis", "Duty workload and distribution");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("analysis");
  try {
    // Confirm current approved/history data whenever Analysis is opened.
    {
      const result = await getAnalysisDashboard();
      if (!current()) return;
      analysis = result;
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load duty analysis", "error");
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Analysis unavailable</h3><p>Duty analysis could not load. Try again when the connection is available.</p><button type="button" data-view-shortcut="analysis">Retry analysis</button></section>`;
    return;
  }

  const tabButtons = ANALYSIS_TABS.map(
    (tab) =>
      `<button type="button" role="tab" id="analysis-tab-${tab.id}" aria-controls="analysis-tab-body" aria-selected="${analysisTab === tab.id}" tabindex="${analysisTab === tab.id ? 0 : -1}" class="analysis-tab-btn${analysisTab === tab.id ? " active" : ""}" data-analysis-tab="${tab.id}">${tab.label}</button>`,
  ).join("");

  if (!current()) return;
  const months = [...analysis.months].sort();
  if (months.length) setHeader("Analysis", `Duty analysis · ${formatMonth(months[0])}${months.length > 1 ? ` – ${formatMonth(months[months.length - 1])}` : ""}`);
  viewRoot.innerHTML = `
    <p data-analysis-freshness role="status">Analysis loaded from saved data. Monthly report shows its own saved-rota status and freshness.</p>
    <p class="analysis-tabs-hint" id="analysis-tabs-hint">Choose a section. Scroll for more sections; use arrow keys to move and Enter or Space to open.</p>
    <nav class="analysis-tabs" role="tablist" aria-label="Analysis sections" aria-orientation="horizontal" aria-describedby="analysis-tabs-hint">${tabButtons}</nav>
    <div id="analysis-tab-body" role="tabpanel" tabindex="0" aria-labelledby="analysis-tab-${analysisTab}">${renderAnalysisTabContent()}</div>
  `;
  bindAnalysisTabs();
  mountMonthlyReport();
}

function renderMappingFilters() {
  const filters = ["all", ...options.mapping_types]
    .map(
      (type) => `
        <button class="${activeMappingType === type ? "selected" : ""}" data-filter="${type}">
          ${mappingTypeLabel(type)}
        </button>
      `,
    )
    .join("");

  return `<div class="segmented">${filters}</div>`;
}

function renderDutyTarget(mapping: AdminMapping): string {
  const choices = [
    `<option value="">No target selected</option>`,
    ...(mapping.target_key && !options.duty_types.some((choice) => choice.key === mapping.target_key)
      ? [`<option value="${escapeHtml(mapping.target_key)}" selected>${escapeHtml(mapping.target_label || mapping.target_key)} (${escapeHtml(mapping.target_key)}) — saved target outside current choices</option>`]
      : []),
    ...options.duty_types.map(
      (dutyType) => `
        <option value="${escapeHtml(dutyType.key)}" ${mapping.target_key === dutyType.key ? "selected" : ""}>
          ${escapeHtml(dutyType.label)}
        </option>
      `,
    ),
  ];
  return `<select data-field="target_key" data-id="${mapping.id}" aria-label="Target key for ${escapeHtml(mapping.source_label)}">${choices.join("")}</select>`;
}

function renderTextTarget(mapping: AdminMapping): string {
  return `
    <input
      data-field="target_key"
      data-id="${mapping.id}"
      aria-label="Target key for ${escapeHtml(mapping.source_label)}"
      value="${escapeHtml(mapping.target_key ?? "")}"
      placeholder="Target key"
    />
  `;
}

function resetMappingReferenceDetails() {
  mappingReferenceDetails?.dispose();
  mappingReferenceDetails = null;
  mappingReferenceOwnerCurrent = null;
  mappingReferenceRetrying = false;
}

function mappingReviewLabel(status: string): string {
  return status === "reviewed" ? "Reviewed" : status === "suggested" ? "Suggested; review needed"
    : status === "needs_review" ? "Needs review" : `Unrecognized review state: ${status || "not provided"}`;
}

function paintMappingReferenceDetails() {
  if (activeView !== "mappings" || !viewRoot?.isConnected || !isAdminUser()) return;
  const byId = new Map(mappings.map(mapping => [mapping.id, mapping]));
  for (const region of viewRoot.querySelectorAll<HTMLElement>("[data-mapping-details]")) {
    const mapping = byId.get(region.dataset.mappingDetails ?? "");
    if (!mapping) continue;
    const detail = mappingReferenceDetails?.describe(mapping.mapping_type, mapping.target_key);
    const identity = region.querySelector<HTMLElement>("[data-target-identity]");
    const activity = region.querySelector<HTMLElement>("[data-target-activity]");
    const label = region.querySelector<HTMLElement>("[data-target-label]");
    const labelText = detail?.label && detail.label !== mapping.target_key ? detail.label : "";
    if (label) { if (label.textContent !== labelText) label.textContent = labelText; label.hidden = !labelText; }
    const identityText = mapping.target_key || "No target selected";
    if (identity && identity.textContent !== identityText) identity.textContent = identityText;
    if (activity) {
      const message = detail?.message ?? (mapping.target_key ? "Target activity not loaded" : "No target selected");
      if (activity.textContent !== message) activity.textContent = message;
      if (activity.dataset.state !== (detail?.state ?? "unavailable")) activity.dataset.state = detail?.state ?? "unavailable";
    }
    const review = region.closest("tr")?.querySelector<HTMLElement>("[data-mapping-review-state]");
    if (review && review.textContent !== mappingReviewLabel(mapping.status)) review.textContent = mappingReviewLabel(mapping.status);
  }
  const failed = mappingReferenceDetails?.hasError() ?? false;
  const loading = mappingReferenceDetails?.isLoading() ?? false;
  const status = viewRoot.querySelector<HTMLElement>("[data-mapping-reference-status]");
  if (status) status.textContent = failed ? "Some target activity details could not load. Mapping edits remain available; reload only reads reference details."
    : loading ? "Reading target activity. Mapping edits remain available." : "";
  const retry = viewRoot.querySelector<HTMLButtonElement>("[data-retry-mapping-references]");
  if (retry) { retry.hidden = !failed && !mappingReferenceRetrying; retry.disabled = loading; }
}

function ensureMappingReferenceDetails() {
  if (!mappings.length || activeView !== "mappings" || !isAdminUser()) return;
  if (mappingReferenceDetails && mappingReferenceOwnerCurrent?.()) { paintMappingReferenceDetails(); return; }
  resetMappingReferenceDetails();
  const account = currentUser, view = viewSeq, root = viewRoot;
  const current = () => account === currentUser && view === viewSeq && root === viewRoot && Boolean(root?.isConnected) && activeView === "mappings";
  mappingReferenceOwnerCurrent = current;
  mappingReferenceDetails = createMappingReferenceDetails(current, paintMappingReferenceDetails);
  void mappingReferenceDetails.load();
}

function renderMappings() {
  setHeader("Mappings", "Admin mapping control");
  if (!viewRoot) return;
  if (!isAdminUser()) {
    void renderOverview();
    return;
  }
  const focused = document.activeElement instanceof HTMLElement && viewRoot.contains(document.activeElement) ? document.activeElement : null;
  const focusedId = focused?.id;
  const focusedFilter = focused?.dataset.filter;
  const searchSelection = focused instanceof HTMLInputElement && focused.id === 'mapping-search' ? [focused.selectionStart, focused.selectionEnd] : null;

  const filtered = filteredMappings();

  const rows = filtered
    .map(
      (mapping) => `
        <tr data-mapping-row="${mapping.id}" class="${mappingDraftIds.has(mapping.id) ? 'dirty' : ''}">
          <td data-label="Source label">
            <strong>${escapeHtml(mapping.source_label)}</strong>
            <small>${mappingTypeLabel(mapping.mapping_type)}</small>
          </td>
          <td data-label="Target key">
            ${mapping.mapping_type === "duty_label" ? renderDutyTarget(mapping) : renderTextTarget(mapping)}
            <div class="mapping-target-detail" data-mapping-details="${escapeHtml(mapping.id)}"><strong data-target-label hidden></strong><code data-target-identity>${escapeHtml(mapping.target_key || "No target selected")}</code><small data-target-activity>${mapping.target_key ? "Target activity not loaded" : "No target selected"}</small></div>
          </td>
          <td data-label="Display label">
            <input
              data-field="target_label"
              data-id="${mapping.id}"
              value="${escapeHtml(mapping.target_label ?? targetLabelForKey(mapping.target_key) ?? "")}"
              placeholder="Display label"
              aria-label="Target label for ${escapeHtml(mapping.source_label)}"
            />
          </td>
          <td data-label="Status">
            <select data-field="status" data-id="${mapping.id}" aria-label="Status for ${escapeHtml(mapping.source_label)}">
              ${!["needs_review", "suggested", "reviewed"].includes(mapping.status) ? `<option value="${escapeHtml(mapping.status)}" selected>${escapeHtml(mappingReviewLabel(mapping.status))}</option>` : ""}
              <option value="needs_review" ${mapping.status === "needs_review" ? "selected" : ""}>Needs review</option>
              <option value="suggested" ${mapping.status === "suggested" ? "selected" : ""}>Suggested</option>
              <option value="reviewed" ${mapping.status === "reviewed" ? "selected" : ""}>Reviewed</option>
            </select>
            <small data-mapping-review-state>${escapeHtml(mappingReviewLabel(mapping.status))}</small>
          </td>
          <td data-label="Notes">
            <input data-field="notes" data-id="${mapping.id}" value="${escapeHtml(mapping.notes ?? "")}" placeholder="Notes" aria-label="Notes for ${escapeHtml(mapping.source_label)}" />
          </td>
          <td data-label="Actions">
            <button class="icon-button" data-save="${mapping.id}" title="Save mapping">Save</button>
          </td>
        </tr>
      `,
    )
    .join("");

  viewRoot.innerHTML = `
    ${mappingLoadError ? `<section class="panel" aria-label="Mapping refresh status"><p role="alert">${mappingScanConfirmed ? 'Historical scan completed, but the refreshed mapping list could not be loaded. ' : ''}${escapeHtml(mappingLoadError)}</p><p>${mappings.length ? 'Previously loaded mappings and unsaved edits remain available. They have not been confirmed current.' : 'Mappings could not be loaded. Try again before editing.'}</p><button type="button" data-retry-mappings>Try again</button></section>` : ''}
    ${mappingDraftIds.size ? '<p class="muted" role="status">Unsaved mapping edits are kept during refreshes, including edited rows missing from the refreshed list. Save each edited row to apply its changes.</p>' : ''}
    ${mappingScanPending ? '<p role="status" data-mapping-scan-status>Scanning historical files. Mapping edits are paused until the scan and refresh finish.</p>' : ''}
    <section class="page-toolbar" aria-label="Mapping actions">
      <p class="page-toolbar__context"><strong>${mappings.length}</strong> label ${mappings.length === 1 ? "mapping" : "mappings"} used when reading imported rota files</p>
      <div class="page-toolbar__actions">
        <button type="button" class="primary" data-create-import-mapping>Add mapping</button>
        <button type="button" class="icon-button" id="scan-mappings">Scan historical files</button>
        <button type="button" class="quiet-button" data-manage-reference-catalog>Manage reference labels</button>
      </div>
    </section>
    <section class="panel mapping-filters">
      <p class="panel-note" data-mapping-reference-status role="status"></p>
      <button type="button" class="quiet-button" data-retry-mapping-references hidden>Reload target details</button>
      ${renderMappingFilters()}
      <label for="mapping-search" class="visually-hidden">Search mappings</label>
      <input id="mapping-search" type="search" placeholder="Search source label…" value="${escapeHtml(mappingSearch)}" />
    </section>
    <section class="panel table-panel mapping-editor" aria-label="Editable label mappings">
      <table class="mapping-table">
        <caption class="visually-hidden">Label mappings and their editable destinations</caption>
        <thead>
          <tr>
            <th scope="col">Source label</th>
            <th scope="col">Target key</th>
            <th scope="col">Display label</th>
            <th scope="col">Status</th>
            <th scope="col">Notes</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${
            rows ||
            (mappingLoadError ? `<tr><td colspan="6">${emptyState({title: 'Mapping list unavailable', body: 'Use Try again above to reload the mapping list.'})}</td></tr>` : '') ||
            `<tr><td colspan="6">${emptyState({ title: "No mappings yet", body: "Mappings teach the importer what labels in old rota files mean, such as “MOT 1st” → Main 1st call. Scan historical files to collect labels, or add one by hand." })}</td></tr>`
          }
        </tbody>
      </table>
    </section>
  `;
  ensureMappingReferenceDetails();
  paintMappingReferenceDetails();
  if (mappingScanPending) lockMappingScanControls(true);
  lockPendingMappingSaves();
  const replacement = focusedId ? viewRoot.querySelector<HTMLElement>(`#${CSS.escape(focusedId)}`)
    : focusedFilter ? viewRoot.querySelector<HTMLElement>(`[data-filter="${CSS.escape(focusedFilter)}"]`) : null;
  if (replacement && !replacement.matches(':disabled')) {
    replacement.focus();
    if (replacement instanceof HTMLInputElement && searchSelection) replacement.setSelectionRange(searchSelection[0], searchSelection[1]);
  }
}

async function renderImports() {
  const current = renderTicket();
  setHeader("Past Duties", "Upload, review, and use completed duties");
  if (!viewRoot) return;
  if (!isAdminUser()) {
    await renderOverview();
    return;
  }

  let status: HistoricalImportStatus;
  try {
    status = await getHistoricalImportStatus();
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load historical import status", "error");
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Import status unavailable</h3><p>Unable to load historical import status.</p></section>`;
    return;
  }
  if (!current()) return;
  viewRoot.innerHTML = `
    <div id="past-duties-host"></div>
    <section class="summary-grid">
      ${metricCard(status.people, "People")}
      ${metricCard(status.duty_assignments, "Duty assignments")}
      ${metricCard(status.postings, "Unit postings")}
    </section>
    <section class="summary-grid">
      ${metricCard(status.duty_slots, "Duty slots")}
      ${metricCard(status.import_batches, "Import batches")}
      ${metricCard(status.import_warnings, "Import warnings")}
    </section>
    <section class="panel"><p>Use the upload and review workflow above for historical duties. The legacy server-folder rebuild has been retired.</p></section>
  `;
  const pastHost = document.getElementById("past-duties-host");
  if (pastHost) await mountPastDuties(pastHost);
}

/** Validate only the response shapes consumed by the retained-parent painters.
 * This does not normalize values, constrain server labels, or establish eligibility.
 * Run before assigning any of the returned snapshots to shared state.
 */
function profileReadObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function profileReadStrings(value: Record<string, unknown>, keys: string[]): boolean {
  return keys.every(key => typeof value[key] === "string");
}
function profileReadNullableText(value: unknown): boolean {
  return value == null || typeof value === "string";
}
function profileReadNumber(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value);
}
function profileReadCounts(value: unknown): boolean {
  return profileReadObject(value) && Object.values(value).every(profileReadNumber);
}
function profileReadPerson(value: unknown): boolean {
  return profileReadObject(value) && profileReadStrings(value, ["id", "canonical_name"])
    && profileReadNullableText(value.call_level);
}
function profileReadUnit(value: unknown): boolean {
  return profileReadObject(value) && profileReadStrings(value, ["id", "name"])
    && profileReadNullableText(value.campus) && profileReadNumber(value.minimum_free_people);
}
function assertProfileUnitReadShape(value: unknown): void {
  const valid = profileReadObject(value)
    && Array.isArray(value.units) && value.units.every(profileReadUnit)
    && Array.isArray(value.assignments) && value.assignments.every(row => profileReadObject(row)
      && profileReadStrings(row, ["id", "posting_type", "starts_on"])
      && profileReadPerson(row.person) && (row.unit == null || profileReadUnit(row.unit))
      && profileReadNullableText(row.ends_on) && profileReadNullableText(row.notes)
      && profileReadNullableText(row.effective_call_level))
    && Array.isArray(value.unit_summaries) && value.unit_summaries.every(row => profileReadObject(row)
      && profileReadStrings(row, ["unit_id"])
      // Missing monthly counts have an existing explicit unavailable presentation.
      && ["assigned_members", "people_with_leave", "leave_days"].every(key => row[key] == null || profileReadNumber(row[key])))
    && Array.isArray(value.unit_call_minimums) && value.unit_call_minimums.every(row => profileReadObject(row)
      && profileReadStrings(row, ["unit_id", "call_level"])
      && ["assigned_members", "minimum_free_people", "max_allowed"].every(key => profileReadNumber(row[key])))
    && Array.isArray(value.validation_issues) && value.validation_issues.every(row => profileReadObject(row)
      && profileReadStrings(row, ["severity", "code", "message"])
      && ["person_id", "unit_id", "posting_id"].every(key => profileReadNullableText(row[key])));
  if (!valid) throw new Error("Unit information was incomplete. Refresh saved changes again.");
}
function profileReadLeaveDayEntry(value: unknown): boolean {
  return profileReadObject(value) && profileReadStrings(value, ["person_name", "status", "leave_type", "leave_slot"])
    && ["unit", "posting_type", "call_level"].every(key => profileReadNullableText(value[key]));
}
function profileReadIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function assertProfileLeaveReadShape(calendar: unknown, requests: unknown, pressure: unknown, month: string): void {
  const validCalendar = profileReadObject(calendar) && profileReadObject(calendar.summary)
    // These are the loop bounds for the existing monthly calendar. Validate them
    // before rendering so malformed dates cannot create an unbounded date loop.
    && profileReadIsoDate(calendar.summary.starts_on) && profileReadIsoDate(calendar.summary.ends_on)
    && calendar.summary.starts_on.slice(0, 7) === month && calendar.summary.ends_on.slice(0, 7) === month
    && calendar.summary.starts_on <= calendar.summary.ends_on
    && ["total_requests", "people_on_leave", "total_leave_days"].every(key => profileReadNumber((calendar.summary as Record<string, unknown>)[key]))
    && ["call_level_counts", "unit_counts"].every(key => profileReadCounts((calendar.summary as Record<string, unknown>)[key]))
    && (calendar.summary.busiest_day == null || (profileReadObject(calendar.summary.busiest_day)
      && profileReadStrings(calendar.summary.busiest_day, ["date"]) && profileReadNumber(calendar.summary.busiest_day.count)))
    && profileReadObject(calendar.days) && Object.values(calendar.days).every(rows => Array.isArray(rows) && rows.every(profileReadLeaveDayEntry));
  const validRequests = Array.isArray(requests) && requests.every(row => profileReadObject(row)
    && profileReadStrings(row, ["id", "status", "leave_type", "leave_slot", "starts_on", "ends_on"])
    && profileReadPerson(row.person) && profileReadNumber(row.days));
  const validPressure = profileReadObject(pressure)
    && profileReadCounts(pressure.unit_totals) && profileReadCounts(pressure.call_level_totals)
    && Array.isArray(pressure.days) && pressure.days.every(row => profileReadObject(row)
      && profileReadStrings(row, ["date"]) && profileReadNumber(row.total_people) && profileReadNumber(row.blocking_people));
  if (!validCalendar || !validRequests || !validPressure)
    throw new Error("Leave information was incomplete. Refresh saved changes again.");
}

let profileParentReadSequence = 0;
const profileParentReadOwners = new WeakMap<HTMLElement, number>();

/** Existing operational identity, independent of a repeated member/profile link. */
function profileParentRecordIdentity(element: HTMLElement): string | null {
  const record = element.closest<HTMLElement>("[data-unit-row-form], tr, .leave-card");
  if (!record) return null;
  if (record.dataset.unitRowForm) return `units:${record.dataset.unitRowForm}`;
  const leaveAction = record.querySelector<HTMLElement>('[data-edit-operational-record][data-record-kind="leave"]');
  return leaveAction?.dataset.editOperationalRecord ? `leave:${leaveAction.dataset.editOperationalRecord}` : null;
}

/** Paint returned data without replacing surviving draft, filter or navigation controls. */
function patchProfileParentRegion(existing: HTMLElement | null, fresh: HTMLElement | null) {
  if (!existing || !fresh) return;
  const active = document.activeElement instanceof HTMLElement && existing.contains(document.activeElement)
    ? document.activeElement : null;
  const identity = active ? { tag: active.tagName, id: active.id, value: active.getAttribute("value"),
    data: [...active.attributes].filter(a => a.name.startsWith("data-")).map(a => [a.name, a.value]), text: active.textContent,
    record: profileParentRecordIdentity(active) } : null;
  const open = existing instanceof HTMLDetailsElement && existing.open;
  const retainedNotice = existing.querySelector<HTMLElement>(":scope > [data-profile-parent-refresh]");
  existing.replaceChildren(...(retainedNotice ? [retainedNotice] : []), ...fresh.childNodes);
  if (existing instanceof HTMLDetailsElement) existing.open = open;
  if (!identity || (document.activeElement !== document.body && document.activeElement !== active)) return;
  const replacement = [...existing.querySelectorAll<HTMLElement>("button, a, input, select, summary, [tabindex]")]
    .find(e => (!identity.record || profileParentRecordIdentity(e) === identity.record)
      && e.tagName === identity.tag && (identity.id ? e.id === identity.id
      : identity.data.length ? identity.data.every(([name, value]) => e.getAttribute(name) === value) && e.getAttribute("value") === identity.value
      : e.textContent === identity.text));
  if (replacement && !replacement.matches(":disabled") && replacement.getClientRects().length)
    replacement.focus({preventScroll:true});
  else if (document.activeElement === document.body) { existing.tabIndex = -1; existing.focus({preventScroll:true}); }
}

function refreshProfileLeaveReadback(root: HTMLElement) {
  const fresh = document.createElement("template");
  fresh.innerHTML = renderLeaveSnapshot();
  for (const selector of [".page-toolbar__context", ".board-metrics", ".analytics-grid", ".leave-pressure-details",
    "#leave-month-view .leave-calendar-grid", "#leave-day-list-view", "section[aria-labelledby=leave-list-title] tbody",
    "section[aria-labelledby=leave-list-title] .table-caption__count", "section.card-list[aria-label='Leave this month']"])
    patchProfileParentRegion(root.querySelector<HTMLElement>(selector), fresh.content.querySelector<HTMLElement>(selector));
  syncAdminSelection("leave");
  const currentApproval = root.querySelector<HTMLButtonElement>("[data-approve-month-leave]");
  const nextApproval = fresh.content.querySelector<HTMLButtonElement>("[data-approve-month-leave]");
  if (currentApproval && nextApproval) {
    currentApproval.textContent = nextApproval.textContent;
    currentApproval.disabled = nextApproval.disabled;
  }
  // The selected day belongs to the existing overlay, not to the profile's selected member.
  const dayModal = document.querySelector<HTMLElement>("#leave-day-modal");
  const day = dayModal?.dataset.leaveModalDate;
  if (dayModal && day) {
    const template = document.createElement("template"); template.innerHTML = renderLeaveDayModal(day);
    patchProfileParentRegion(dayModal.querySelector(".person-modal-header > div"), template.content.querySelector(".person-modal-header > div"));
    patchProfileParentRegion(dayModal.querySelector(".leave-day-modal-body"), template.content.querySelector(".leave-day-modal-body"));
  }
}

function createDependentParentLifecycle(
  pendingMessage = "Changes saved. This view will refresh when the member profile closes.",
  prepareReferences?: () => Promise<() => void>,
): Readonly<{confirmed: () => void; closed: () => void}> | undefined {
  if (!viewRoot || !currentUser || (activeView !== "units" && activeView !== "leave")) return;
  const root = viewRoot, account = currentUser, view = activeView, viewGeneration = viewSeq, renderGeneration = renderSeq;
  const month = view === "units" ? unitMonth : leaveMonth;
  const originalUnitModal = view === "units" ? document.querySelector("#unit-management-modal") : null;
  const originalDayModal = view === "leave" ? document.querySelector("#leave-day-modal") : null;
  const unitId = unitModalUnitId, specialPosting = unitModalSpecialPostingType;
  const current = () => account === currentUser && activeView === view && viewSeq === viewGeneration
    && renderSeq === renderGeneration && viewRoot === root && root.isConnected
    && month === (view === "units" ? unitMonth : leaveMonth)
    && (view !== "units" || (originalUnitModal === document.querySelector("#unit-management-modal")
      && unitId === unitModalUnitId && specialPosting === unitModalSpecialPostingType))
    && (view !== "leave" || originalDayModal === document.querySelector("#leave-day-modal"));
  let changed = false, closed = false, busy = false, queued = false;
  const region = () => {
    const host = originalUnitModal?.querySelector<HTMLElement>(".person-modal-body")
      ?? originalDayModal?.querySelector<HTMLElement>(".person-modal-body") ?? root;
    let panel = host.querySelector<HTMLElement>(":scope > [data-profile-parent-refresh]");
    if (!panel) {
      panel = document.createElement("section"); panel.className = "panel"; panel.dataset.profileParentRefresh = "";
      const message = document.createElement("p"); message.setAttribute("role", "status"); message.tabIndex = -1;
      const retry = document.createElement("button"); retry.type = "button"; retry.className = "primary";
      retry.dataset.retryProfileParent = ""; retry.textContent = "Refresh saved changes";
      panel.append(message, retry); host.prepend(panel);
    }
    return {panel, message: panel.querySelector<HTMLElement>("[role=status]")!, retry: panel.querySelector<HTMLButtonElement>("button")!};
  };
  const refresh = async () => {
    if (!current() || busy || !changed || !closed) return;
    const generation = ++profileParentReadSequence; profileParentReadOwners.set(root, generation);
    const owned = () => current() && profileParentReadOwners.get(root) === generation;
    const {panel, message, retry} = region();
    const initiator = document.activeElement;
    let focusMoved = false;
    const trackFocus = (event: FocusEvent) => { if (event.target !== initiator && event.target !== document.body) focusMoved = true; };
    document.addEventListener("focusin", trackFocus, true);
    busy = true; retry.disabled = true; panel.setAttribute("aria-busy", "true");
    message.textContent = "Changes saved. Refreshing this view… Previously loaded information remains visible.";
    try {
      if (view === "units") {
        const readGeneration = ++unitLoadSeq;
        const [result, commitReferences] = await Promise.all([
          getUnitManagementMonth(month),
          prepareReferences?.().catch(error => () => { throw error; }),
        ]);
        if (!owned()) return;
        if (readGeneration !== unitLoadSeq) throw new Error("A newer unit refresh started. Refresh saved changes again.");
        assertProfileUnitReadShape(result);
        if (result.month !== month) throw new Error("The returned unit information belongs to another month. Refresh this month again.");
        unitManagement = result; units = result.units; unitAssignments = result.assignments;
        unitManagementLoadedMonth = month; unitManagementConfirmedAt = Date.now(); unitManagementRefreshError = "";
        const activeBeforePaint = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const parentOwnedFocus = Boolean(activeBeforePaint && root.contains(activeBeforePaint));
        refreshUnitBoardReadback();
        const form = originalUnitModal?.querySelector<HTMLFormElement>("#unit-settings-form");
        if (unitId && form) refreshUnitModalReadback(unitId, form);
        else if (specialPosting && originalUnitModal instanceof HTMLElement) {
          const template = document.createElement("template"); template.innerHTML = renderSpecialPostingModal(specialPosting);
          for (const selector of [".audit-chip-row", ".unit-modal-validation", ".unit-editor-list"])
            patchProfileParentRegion(originalUnitModal.querySelector(selector), template.content.querySelector(selector));
        }
        if (parentOwnedFocus && activeBeforePaint && !activeBeforePaint.isConnected && document.activeElement === document.body)
          message.focus({preventScroll:true});
        commitReferences?.();
      } else {
        const [calendar, requests, pressure] = await Promise.all([getLeaveCalendar(month), getLeaveRequests(month), getLeavePressure(month)]);
        if (!owned()) return;
        assertProfileLeaveReadShape(calendar, requests, pressure, month);
        if (calendar.month !== month || calendar.summary.month !== month || pressure.month !== month)
          throw new Error("The returned leave information belongs to another month. Refresh this month again.");
        if (!Array.isArray(requests)) throw new Error("Leave records were not returned. Refresh saved changes again.");
        leaveCalendar = calendar; leaveRequests = requests; leavePressure = pressure;
        refreshProfileLeaveReadback(root);
      }
      if (!owned()) return;
      changed = false; message.textContent = "Saved changes are reflected in this view.";
      retry.hidden = true; retry.style.display = "none";
      if (initiator === retry && !focusMoved && (document.activeElement === retry || document.activeElement === document.body))
        message.focus({preventScroll:true});
    } catch (error) {
      if (!owned()) return;
      message.textContent = `Changes are saved, but this view could not refresh. ${error instanceof Error ? error.message : "Try refreshing again."} Previously loaded information may be out of date.`;
      retry.hidden = false; retry.style.display = ""; retry.onclick = () => { void refresh(); };
      if (initiator === retry && !focusMoved && (document.activeElement === retry || document.activeElement === document.body))
        retry.focus({preventScroll:true});
    } finally {
      document.removeEventListener("focusin", trackFocus, true); busy = false;
      if (owned()) { retry.disabled = false; panel.setAttribute("aria-busy", "false"); }
      if (queued && current()) { queued = false; void refresh(); }
    }
  };
  return {
    confirmed() {
      if (account === currentUser) invalidateUnitManagementCache();
      if (!current()) return;
      changed = true; profileParentReadOwners.set(root, ++profileParentReadSequence);
      const {message, retry} = region();
      message.textContent = pendingMessage;
      retry.hidden = true; retry.style.display = "none";
      if (closed) { if (busy) queued = true; else void refresh(); }
    },
    closed() { closed = true; if (changed) void refresh(); },
  };
}

function createNestedReferenceParentLifecycle(pendingMessage?: string) {
  const fallbackHost = activeView === "units" ? viewRoot?.querySelector<HTMLElement>("#unit-fallbacks-host") : undefined;
  let unitReferencesChanged = false;
  const parent = createDependentParentLifecycle(pendingMessage, async () => {
    if (unitReferencesChanged && fallbackHost) return prepareUnitFallbackReadback(fallbackHost);
    return () => {};
  });
  if (!parent) return;
  return {
    confirmed: parent.confirmed,
    referenceConfirmed(change: NestedReferenceChange) {
      if (change.entity === "unit") unitReferencesChanged = true;
      parent.confirmed();
    },
    closed: parent.closed,
  };
}

function openMemberWorkspaceWithParent(id: string, admin: boolean, changed: (member: DepartmentMember) => void,
  ids: string[] = [], initialTab = "overview", proposedStatus?: string) {
  return openMemberWorkspace(id, admin, changed, ids, initialTab, proposedStatus, createNestedReferenceParentLifecycle());
}


function onMemberWorkspaceChanged(saved: DepartmentMember) {
  const index = members.findIndex(m => m.id === saved.id);
  if (index >= 0) members[index] = saved;
  void (async () => {
    try {
      members = await getMembers();
      if (isAdminUser()) memberAudit = await getMemberAudit();
      if (activeView === "members") await preserveViewport(() => renderMembersView());
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Unable to refresh the member list", "warning");
    }
  })();
}

function latestDesignation(member: DepartmentMember) {
  const today = new Date().toLocaleDateString("en-CA");
  return member.designations.filter(d => d.effective_from <= today && (!d.effective_to || d.effective_to >= today)).slice(-1)[0] ?? null;
}

function memberSortName(member: DepartmentMember): string {
  return member.canonical_name.replace(/^(dr|prof|professor)\.?\s+/i, "").trim();
}

/** Display only: "POSTGRADUATE TRAINEE" reads as "Postgraduate Trainee"; PG and SR stay capitals. */
function memberPositionLabel(member: DepartmentMember): string {
  return memberPosition(member).toLowerCase().replace(/\b([a-z])([a-z]*)/g, (word, first, rest) =>
    ["pg", "sr", "icu", "ot"].includes(word) ? word.toUpperCase() : first.toUpperCase() + rest);
}

function memberInitials(member: DepartmentMember): string {
  const words = memberSortName(member).replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "?") + (words.length > 1 ? words[words.length - 1][0] : "")).toUpperCase();
}

function memberPosition(member: DepartmentMember): string {
  return latestDesignation(member)?.designation ?? "Missing position";
}

function memberCallLevel(member: DepartmentMember): string {
  return member.call_level || "Unassigned";
}

function formatArchivedAt(value: string | null): string {
  return value ? formatAuditTimestamp(value) : "Not archived";
}

function memberStatusClass(member: DepartmentMember): string {
  if (member.active_status === "active") return "active";
  if (member.active_status === "archived") return "archived";
  return "inactive";
}

function callLevelLabel(value: string | null): string {
  return {
    "": "Unassigned",
    Unassigned: "Unassigned",
    "1ST_CALL": "1st Call",
    "1ST_CALL_PG_2025": "1st Call",
    "2ND_CALL": "2nd Call",
    "2ND_CALL_SR": "2nd Call",
    "2ND_CALL_PG_2022": "2nd Call",
    "2ND_CALL_PG_2023": "2nd Call",
    "2ND_CALL_PG_2024": "2nd Call",
    "3RD_CALL": "3rd Call",
    "3RD_CALL_SR_AP": "3rd Call",
    "3RD_CALL_PG_2023": "3rd Call",
    "DM_PDF": "3rd Call",
    "CO_4TH_CALL": "Co 4th Call",
    "4TH_CALL": "4th Call",
    "5TH_CALL": "5th Call",
    "PAIN": "Pain",
    "SICU": "SICU",
    "DRP": "DRP",
    "NEURO_ICU": "Neuro ICU",
    "PAC": "PAC",
    "OTHER_SPECIAL": "Other Special",
  }[value ?? ""] ?? callLevelDisplayLabel(value);
}

function normalizeCallLevel(value: string | null): string | null {
  if (!value) return null;
  const normalized = value.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  if (normalized.includes("1ST_CALL") || normalized.includes("1ST")) return "1ST_CALL";
  if (normalized.includes("2ND_CALL") || normalized.includes("2ND")) return "2ND_CALL";
  if (normalized.includes("3RD_CALL") || normalized.includes("3RD") || normalized === "DM_PDF") return "3RD_CALL";
  if (normalized.includes("CO_4TH") || normalized.includes("CO4TH")) return "CO_4TH_CALL";
  if (normalized.includes("4TH_CALL") || normalized.includes("4TH")) return "4TH_CALL";
  if (normalized.includes("5TH_CALL") || normalized.includes("5TH")) return "5TH_CALL";
  return value;
}

function filteredMembers(): DepartmentMember[] {
  const search = memberSearch.trim().toLocaleLowerCase();
  const direction = memberSortDirection === "asc" ? 1 : -1;
  return [...members]
    .filter((member) => {
      const position = memberPosition(member);
      const callLevel = callLevelLabel(normalizeCallLevel(member.effective_call_level ?? member.call_level));
      const haystack = `${member.canonical_name} ${member.aliases.map(a => a.alias).join(" ")} ${position} ${callLevel} ${member.active_status}`.toLocaleLowerCase();
      const matchesSearch = !search || haystack.includes(search);
      const matchesPosition = memberPositionFilter === "all" || position === memberPositionFilter;
      const matchesCallLevel = memberCallLevelFilter === "all" || callLevel === memberCallLevelFilter;
      const matchesStatus = memberStatusFilter === "all" || member.active_status === memberStatusFilter;
      return matchesSearch && matchesPosition && matchesCallLevel && matchesStatus;
    })
    .sort((a, b) => {
      let result = 0;
      if (memberSort === "position") {
        result = memberPosition(a).localeCompare(memberPosition(b));
      } else if (memberSort === "call_level") {
        result = callLevelLabel(normalizeCallLevel(a.effective_call_level ?? a.call_level)).localeCompare(callLevelLabel(normalizeCallLevel(b.effective_call_level ?? b.call_level)));
      } else if (memberSort === "status") {
        result = a.active_status.localeCompare(b.active_status);
      } else {
        result = memberSortName(a).localeCompare(memberSortName(b));
      }
      return (result || a.canonical_name.localeCompare(b.canonical_name)) * direction;
    });
}

function sortIndicator(key: string): string {
  if (memberSort !== key) return "";
  return memberSortDirection === "asc" ? " ↑" : " ↓";
}

function ariaSort(key: string): string {
  if (memberSort !== key) return 'aria-sort="none"';
  return `aria-sort="${memberSortDirection === "asc" ? "ascending" : "descending"}"`;
}

// Handbook S5: member names are user input (and creatable via the API, S3); the row and card
// builders below escape every interpolated value.
function memberStatusBadge(member: DepartmentMember): string {
  const tone = member.active_status === "active" ? "success" : member.active_status === "archived" ? "warning" : "neutral";
  return badge(codeLabel(member.active_status.toUpperCase()), tone);
}

// Admin delete (recycle bin): row selection per list, shared by Members, Leave and Units.
type AdminSelectKind = "member" | "leave" | "posting";
const adminSelection: Record<AdminSelectKind, Set<string>> = { member: new Set(), leave: new Set(), posting: new Set() };
const ADMIN_DELETE_NOUN: Record<AdminSelectKind, [string, string]> = {
  member: ["member", "members"],
  leave: ["leave record", "leave records"],
  posting: ["posting", "postings"],
};

/** Keep only selected ids that are still listed, so a hidden row is never deleted by accident. */
function pruneAdminSelection(kind: AdminSelectKind, visibleIds: string[]) {
  const visible = new Set(visibleIds);
  for (const id of [...adminSelection[kind]]) if (!visible.has(id)) adminSelection[kind].delete(id);
}

function adminSelectBox(kind: AdminSelectKind, id: string, label: string): string {
  if (!isAdminUser()) return "";
  return `<input type="checkbox" class="admin-select-box" data-admin-select="${kind}" value="${escapeHtml(id)}" ${adminSelection[kind].has(id) ? "checked" : ""} aria-label="Select ${escapeHtml(label)}" />`;
}

function adminDeleteSelectedButton(kind: AdminSelectKind): string {
  if (!isAdminUser()) return "";
  const n = adminSelection[kind].size;
  return `<button type="button" class="danger-button btn-sm admin-delete-selected" data-delete-selected="${kind}" ${n ? "" : "disabled"}>Delete selected (${n})</button>`;
}

function syncAdminSelection(kind: AdminSelectKind) {
  const n = adminSelection[kind].size;
  document.querySelectorAll<HTMLButtonElement>(`[data-delete-selected="${kind}"]`).forEach((button) => {
    button.textContent = `Delete selected (${n})`;
    button.disabled = n === 0;
  });
  document.querySelectorAll<HTMLInputElement>(`[data-admin-select="${kind}"]`).forEach((box) => {
    box.checked = adminSelection[kind].has(box.value);
  });
}

async function refreshMembersAfterDelete() {
  members = await getMembers();
  await renderMembers();
}

async function refreshUnitsAfterDelete() {
  invalidateUnitManagementCache();
  await preserveViewport(() => renderUnitManagement(true));
}

async function runAdminDelete(
  kind: AdminSelectKind,
  target: { ids?: string[]; month?: string },
  title: string,
  refresh: () => Promise<void>,
) {
  const deleteAccount = currentUser;
  const deleteView = activeView;
  const deleteSequence = viewSeq;
  const deleteRender = renderSeq;
  const deleteRoot = viewRoot;
  const deleteMonth = kind === "posting" ? unitMonth : kind === "leave" ? leaveMonth : null;
  const retainedParent = kind === "posting" || kind === "leave"
    ? createDependentParentLifecycle("Deletion confirmed. Refreshing the current view while retaining unrelated drafts and filters.")
    : undefined;
  const result = await confirmAdminDelete({ kind, ...target, title });
  if (!result || deleteAccount !== currentUser) return;
  // A confirmed posting deletion still invalidates cached data for an explicit later visit.
  if (kind === "posting") invalidateUnitManagementCache();
  if (activeView !== deleteView || viewSeq !== deleteSequence || renderSeq !== deleteRender
      || viewRoot !== deleteRoot || !deleteRoot?.isConnected
      || deleteMonth !== (kind === "posting" ? unitMonth : kind === "leave" ? leaveMonth : null)) return;
  for (const id of target.ids ?? []) adminSelection[kind].delete(id);
  if (target.month) adminSelection[kind].clear();
  if (retainedParent) syncAdminSelection(kind);
  const [one, many] = ADMIN_DELETE_NOUN[kind];
  showToast(`${result.deleted} ${result.deleted === 1 ? one : many} deleted. Restore from Recycle bin within 30 days if needed.`, "success");
  if (retainedParent) {
    if (kind === "posting" && unitEditingAssignmentId && target.ids?.includes(unitEditingAssignmentId))
      unitEditingAssignmentId = null;
    retainedParent.confirmed();
    retainedParent.closed();
  } else await refresh();
}

function memberRowActions(member: DepartmentMember): string {
  const name = escapeHtml(member.canonical_name);
  const status = !isAdminUser()
    ? ""
    : member.active_status === "archived"
      ? `<button type="button" role="menuitem" data-restore-member="${member.id}">Restore member</button>`
      : `<button type="button" role="menuitem" class="row-menu__danger" data-archive-member="${member.id}">Archive member…</button>`;
  const remove = isAdminUser()
    ? `<button type="button" role="menuitem" class="row-menu__danger" data-delete-member="${member.id}">Delete member…</button>`
    : "";
  return rowMenu(`Actions for ${member.canonical_name}`, `
    <button type="button" role="menuitem" data-open-member="${member.id}">Open profile</button>
    <button type="button" role="menuitem" data-member-profile="${member.id}">Call history and comments</button>
    ${isAdminUser() ? `<button type="button" role="menuitem" data-open-member="${member.id}" data-profile-tab="roles" aria-label="Change call level for ${name}">Change call level</button>` : ""}
    ${status}
    ${remove}
  `);
}

function renderMemberRows(rows: DepartmentMember[]): string {
  return rows
    .map((member) => {
      const position = memberPosition(member);
      const callLevel = callLevelLabel(normalizeCallLevel(member.effective_call_level ?? member.call_level));
      const archived = member.active_status === "archived" && member.archived_at
        ? `<small>Archived ${escapeHtml(formatArchivedAt(member.archived_at))}</small>`
        : "";
      return `
        <tr>
          ${isAdminUser() ? `<td class="admin-select-cell">${adminSelectBox("member", member.id, member.canonical_name)}</td>` : ""}
          <td class="member-name-cell">
            <span class="member-avatar" data-call="${escapeHtml(normalizeCallLevel(member.effective_call_level ?? member.call_level) ?? "")}" aria-hidden="true">${escapeHtml(memberInitials(member))}</span>
            <span class="member-name-stack">
              <button class="member-profile-link" type="button" data-open-member="${member.id}">${escapeHtml(member.canonical_name)}</button>
              <small>${member.aliases.length ? `${member.aliases.length} ${member.aliases.length === 1 ? "alias" : "aliases"}` : ""}</small>
            </span>
          </td>
          <td class="member-position-cell${position === "Missing position" ? " is-missing" : ""}">${escapeHtml(position === "Missing position" ? position : memberPositionLabel(member))}</td>
          <td><span class="call-level-pill${callLevel === "Unassigned" ? " is-empty" : ""}" data-call="${escapeHtml(normalizeCallLevel(member.effective_call_level ?? member.call_level) ?? "")}">${escapeHtml(callLevel)}</span></td>
          <td>${memberStatusBadge(member)}${archived}</td>
          <td class="row-actions-cell">${memberRowActions(member)}</td>
        </tr>
      `;
    })
    .join("");
}

function renderPositionOptions(): string {
  const positions = Array.from(new Set(members.map(memberPosition))).sort();
  return [
    `<option value="all">All positions</option>`,
    ...positions.map((position) => `<option value="${escapeHtml(position)}" ${memberPositionFilter === position ? "selected" : ""}>${escapeHtml(position)}</option>`),
  ].join("");
}

function renderCallLevelChoices(selected: string | null): string {
  const normalized = normalizeCallLevel(selected);
  const levels = [
    ["", "Unassigned"],
    ["1ST_CALL", "1st Call"],
    ["2ND_CALL", "2nd Call"],
    ["3RD_CALL", "3rd Call"],
    ["CO_4TH_CALL", "Co 4th Call"],
    ["4TH_CALL", "4th Call"],
    ["5TH_CALL", "5th Call"],
  ];
  if (selected && !levels.some(([value]) => value === normalized)) {
    levels.push([selected, callLevelLabel(selected)]);
  }
  return levels
    .map(([value, label]) => `<option value="${value}" ${normalized === (value || null) ? "selected" : ""}>${label}</option>`)
    .join("");
}

function callLevelOptions(): string[] {
  return Array.from(new Set(members.map((member) => callLevelLabel(normalizeCallLevel(member.effective_call_level ?? member.call_level))))).sort();
}

function renderCallLevelFilterOptions(): string {
  return [
    `<option value="all">All call levels</option>`,
    ...callLevelOptions().map((level) => `<option value="${level}" ${memberCallLevelFilter === level ? "selected" : ""}>${level}</option>`),
  ].join("");
}

function renderPositionBreakdown(): string {
  const counts = members.reduce<Record<string, number>>((acc, member) => {
    const position = memberPosition(member);
    acc[position] = (acc[position] ?? 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([position, count]) => `<div class="category-pill"><span>${escapeHtml(position)}</span><strong>${count}</strong></div>`)
    .join("");
}

function updateMemberResults() {
  saveFocus();
  const rows = filteredMembers();
  const visibleCount = document.querySelector<HTMLSpanElement>("#visible-member-count");
  const tbody = document.querySelector<HTMLTableSectionElement>("#member-table-body");
  if (visibleCount) visibleCount.textContent = String(rows.length);
  if (tbody) {
    pruneAdminSelection("member", rows.map((m) => m.id));
    tbody.innerHTML = renderMemberRows(rows) || `<tr><td colspan="${isAdminUser() ? 6 : 5}">${emptyState({ title: "No members match these filters", body: "Clear the filters or search for another name." })}</td></tr>`;
  }
  updateMemberCards(rows);
  syncAdminSelection("member");
  document.querySelectorAll<HTMLButtonElement>("[data-member-sort]").forEach(button => {
    const key = button.dataset.memberSort ?? "name";
    const labels: Record<string, string> = { name: "Member", call_level: "Call level", status: "Status" };
    button.textContent = (labels[key] ?? key) + sortIndicator(key);
    button.closest("th")?.setAttribute("aria-sort", memberSort === key ? (memberSortDirection === "asc" ? "ascending" : "descending") : "none");
  });
  const sortControl = document.querySelector<HTMLSelectElement>("#member-sort");
  if (sortControl) sortControl.value = `${memberSort}:${memberSortDirection}`;
  const filterSummary = document.querySelector('#member-active-filters');
  if (filterSummary) filterSummary.innerHTML = renderMemberFilterSummary();
  restoreFocus();
}

function renderMemberFilterSummary(): string {
  const filters = [
    { key: 'search', label: memberSearch.trim() ? `Search: ${memberSearch.trim()}` : '' },
    { key: 'status', label: memberStatusFilter !== 'active' ? `Status: ${codeLabel(memberStatusFilter)}` : '' },
    { key: 'position', label: memberPositionFilter !== 'all' ? `Position: ${memberPositionFilter}` : '' },
    { key: 'call', label: memberCallLevelFilter !== 'all' ? `Call level: ${memberCallLevelFilter}` : '' },
  ].filter(filter => filter.label);
  return `<span class="member-filter-count">${filters.length} applied ${filters.length === 1 ? 'filter' : 'filters'}</span>${filters.map(filter => `<button type="button" class="quiet-button member-filter-chip" data-remove-member-filter="${filter.key}" aria-label="Remove ${escapeHtml(filter.label)}">${escapeHtml(filter.label)} <span aria-hidden="true">×</span></button>`).join('')}`;
}

function renderMemberCards(rows: DepartmentMember[]): string {
  return rows
    .map((member) => {
      const callLevel = callLevelLabel(normalizeCallLevel(member.effective_call_level ?? member.call_level));
      return `
        <article class="member-card">
          ${adminSelectBox("member", member.id, member.canonical_name)}
          <span class="member-avatar" data-call="${escapeHtml(normalizeCallLevel(member.effective_call_level ?? member.call_level) ?? "")}" aria-hidden="true">${escapeHtml(memberInitials(member))}</span>
          <div class="member-card__main">
            <button class="member-profile-link" type="button" data-open-member="${member.id}">${escapeHtml(member.canonical_name)}</button>
            <small>${escapeHtml(memberPosition(member) === "Missing position" ? "Missing position" : memberPositionLabel(member))}</small>
            <div class="member-card__meta">
              <span class="call-level-pill${callLevel === "Unassigned" ? " is-empty" : ""}">${escapeHtml(callLevel)}</span>
              ${memberStatusBadge(member)}
            </div>
          </div>
          ${memberRowActions(member)}
        </article>
      `;
    })
    .join("");
}

function updateMemberCards(rows: DepartmentMember[]) {
  const cards = document.querySelector<HTMLDivElement>("#member-card-list");
  if (cards) {
    cards.innerHTML = renderMemberCards(rows) || emptyState({ title: "No members match these filters" });
  }
}


function addDaysIso(dateIso: string, offset: number): string {
  const [year, month, day] = dateIso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  return date.toISOString().slice(0, 10);
}

function formatIsoDay(dateIso: string): string {
  return new Date(`${dateIso}T00:00:00Z`).toLocaleDateString(undefined, {
    day: "numeric",
    timeZone: "UTC",
    weekday: "short",
  });
}

function leaveTypeLabel(value: string): string {
  return value.replace(/_/g, " ").toLowerCase().replace(/\b\w/g, (char) => char.toUpperCase());
}

function leaveStatusLabel(value: string): string {
  const labels: Record<string, string> = {
    approved: "Approved",
    requested: "Requested",
    imported_pending_review: "Imported, Pending Review",
    rejected: "Rejected",
    cancelled: "Cancelled",
    canceled: "Cancelled",
  };
  return Object.prototype.hasOwnProperty.call(labels, value) ? labels[value] : leaveTypeLabel(value);
}

function displayUnitText(value: string | null, fallback = "Unit not assigned"): string {
  if (!value) return fallback;
  const cleaned = value.replace(/_/g, " ").replace(/\bUNIT\b/gi, "Unit").replace(/\s+/g, " ").trim();
  const romanToNumber: Record<string, string> = {
    I: "1",
    II: "2",
    III: "3",
    IV: "4",
    V: "5",
    VI: "6",
    VII: "7",
    VIII: "8",
    IX: "9",
    X: "10",
  };
  return cleaned.replace(/\bUnit\s+(I|II|III|IV|V|VI|VII|VIII|IX|X)\b/gi, (_match, roman: string) => (
    `Unit ${romanToNumber[roman.toUpperCase()] ?? roman}`
  ));
}

function displayUnitName(value: string | null): string {
  return displayUnitText(value);
}

function displayRotaUnitLabel(slot: {
  unit_name: string | null;
  unit_code: string | null;
  unit_assignment_label?: string | null;
}): string {
  return slot.unit_assignment_label || displayUnitText(slot.unit_name || slot.unit_code, "Unallocated unit");
}

function displayPostingLabel(value: string | null): string {
  if (!value) return "No unit posting";
  return callLevelLabel(normalizeCallLevel(value));
}

function previewStatusLabel(value: string): string {
  return (
    ({
      matched: "Matched",
      needs_review: "Needs Review",
    } as Record<string, string>)[value] ?? leaveTypeLabel(value)
  );
}

function matchMethodLabel(value: string | null | undefined): string {
  return (
    ({
      normalized_exact: "Exact name match",
      canonical_exact: "Exact name match",
      approved_alias: "Approved alias",
      approved_rule: "Approved name form",
      context_rule: "Name rule for this call level",
      context: "Matched by call level",
      member_id: "Chosen member",
      ambiguous_exact: "Ambiguous name",
      manual_override: "Manual member",
      unit_exact: "Exact unit match",
      unit_ambiguous: "Ambiguous unit",
      unit_number_exact: "Exact unit number",
      unit_number_ambiguous: "Ambiguous unit number",
      unit_fuzzy_auto: "Auto fuzzy unit",
      unit_fuzzy_candidate: "Possible unit",
      unit_manual_override: "Manual unit",
    } as Record<string, string>)[value ?? ""] ?? leaveTypeLabel(value ?? "")
  );
}

function renderLeaveMemberOptions(selected = ""): string {
  return members
    .filter((member) => member.active_status === "active" || member.id === selected)
    .map(
      (member) =>
        `<option value="${member.id}" ${member.id === selected ? "selected" : ""}>${escapeHtml(member.canonical_name)}</option>`,
    )
    .join("");
}

function renderLeaveBreakdown(title: string, values: Record<string, number>): string {
  const rows = Object.entries(values)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([label, value]) => {
      const displayLabel = title.toLowerCase().includes("call level")
        ? callLevelLabel(normalizeCallLevel(label))
        : displayUnitName(label);
      return `<div class="category-pill"><span>${escapeHtml(displayLabel)}</span><strong>${value}</strong></div>`;
    })
    .join("");
  return `
    <article class="panel">
      <h3>${statLabel(title)}</h3>
      <div class="category-grid">${rows || `<p class="empty-state">No data.</p>`}</div>
    </article>
  `;
}

const CALL_LEVEL_ORDER = [
  "1ST_CALL",
  "2ND_CALL",
  "3RD_CALL",
  "4TH_CALL",
  "CO_4TH_CALL",
  "5TH_CALL",
  "Unassigned",
];

function callLevelSortValue(callLevel: string): number {
  const normalized = normalizeCallLevel(callLevel) ?? "Unassigned";
  const index = CALL_LEVEL_ORDER.indexOf(normalized);
  return index >= 0 ? index : CALL_LEVEL_ORDER.length;
}

function leaveDayEntries(day: string): LeaveDayEntry[] {
  return leaveCalendar?.days[day] ?? [];
}

/** Presentation counts only: preserve every returned calendar entry and its status. */
function leaveDayStatusCounts(entries: LeaveDayEntry[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry.status, (counts.get(entry.status) ?? 0) + 1);
  return [...counts];
}

function leaveDayStatusSummary(entries: LeaveDayEntry[]): string {
  if (!entries.length) return "No leave records";
  return `${entries.length} leave ${entries.length === 1 ? "record" : "records"}: ${leaveDayStatusCounts(entries).map(([status, count]) => `${count} ${leaveStatusLabel(status)}`).join(" · ")}`;
}

function renderLeaveCalendarDays(): string {
  if (!leaveCalendar) return "";
  const start = leaveCalendar.summary.starts_on;
  const end = leaveCalendar.summary.ends_on;
  const today = new Date().toLocaleDateString("en-CA");
  const days: string[] = [];
  for (let day = start; day <= end; day = addDaysIso(day, 1)) {
    days.push(day);
  }
  // Monday-first grid: pad the first week so dates line up under their weekday.
  const firstWeekday = (new Date(`${start}T00:00:00Z`).getUTCDay() + 6) % 7;
  const padding = Array.from({ length: firstWeekday }, () => `<span class="leave-day-card is-padding" aria-hidden="true"></span>`).join("");
  // Shade relative to this month's busiest day so the colours stay meaningful at any department size.
  const busiest = Math.max(0, ...days.map((day) => (leaveCalendar!.days[day] ?? []).length));
  return padding + days
    .map((day) => {
      const entries = leaveCalendar!.days[day] ?? [];
      const share = busiest ? entries.length / busiest : 0;
      const pressure = !entries.length ? "" : share >= 0.75 ? "high" : share >= 0.4 ? "watch" : "normal";
      const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
      const names = entries.slice(0, 3).map((entry) => escapeHtml(entry.person_name.split(/\s+/).slice(0, 2).join(" ")));
      return `
        <button class="leave-day-card ${pressure ? `leave-pressure-${pressure}` : ""} ${weekday === 0 || weekday === 6 ? "is-weekend" : ""} ${day === today ? "is-today" : ""}" type="button" data-leave-day="${day}" aria-label="${escapeHtml(formatDate(day))}: ${escapeHtml(leaveDayStatusSummary(entries))}">
          <span class="leave-day-card__date">${Number(day.slice(8, 10))}</span>
          ${entries.length ? `<strong class="leave-day-card__count">${entries.length}</strong>` : ""}
          ${entries.length ? `<span class="leave-day-card__statuses">${leaveDayStatusCounts(entries).map(([status, count]) => `<span>${count} ${escapeHtml(leaveStatusLabel(status))}</span>`).join("")}</span>` : ""}
          <small>${names.join("<br>")}${entries.length > 3 ? `<br>+${entries.length - 3} more` : ""}</small>
        </button>
      `;
    })
    .join("");
}

function renderLeaveDayList(): string {
  if (!leaveCalendar) return "";
  const days: string[] = [];
  for (let day = leaveCalendar.summary.starts_on; day <= leaveCalendar.summary.ends_on; day = addDaysIso(day, 1)) {
    const entries = leaveDayEntries(day);
    days.push(`<li><button type="button" class="leave-agenda-day" data-leave-day="${day}">
      <span class="leave-agenda-day__heading"><strong>${escapeHtml(formatDate(day, { weekday: true }))}</strong><span>${escapeHtml(leaveDayStatusSummary(entries))}</span></span>
      ${entries.slice(0, 3).map((entry) => `<span class="leave-agenda-day__person"><span>${escapeHtml(entry.person_name)}</span><small>${escapeHtml(leaveStatusLabel(entry.status))} · ${escapeHtml(leaveSessionLabel(entry.leave_slot))}</small></span>`).join("")}
      ${entries.length > 3 ? `<span class="leave-agenda-day__more">View ${entries.length - 3} more</span>` : ""}
    </button></li>`);
  }
  return `<ol class="leave-agenda">${days.join("")}</ol>`;
}

function renderLeaveDayCallGroups(day: string): string {
  const entries = leaveDayEntries(day);
  if (!entries.length) {
    return `<p class="empty">No leave requests recorded for this day.</p>`;
  }
  const groups = entries.reduce<Record<string, LeaveDayEntry[]>>((acc, entry) => {
    const key = entry.call_level || "Unassigned";
    acc[key] = acc[key] ?? [];
    acc[key].push(entry);
    return acc;
  }, {});
  return Object.entries(groups)
    .sort(([a], [b]) => callLevelSortValue(a) - callLevelSortValue(b) || a.localeCompare(b))
    .map(([callLevel, groupEntries]) => `
      <section class="leave-day-call-group">
        <header>
          <h4>${escapeHtml(callLevelLabel(normalizeCallLevel(callLevel)))}</h4>
          <span>${groupEntries.length}</span>
        </header>
        <div class="leave-day-person-list">
          ${groupEntries
            .sort((a, b) => a.person_name.localeCompare(b.person_name))
            .map((entry) => `
              <article class="leave-day-person">
                <strong>${escapeHtml(entry.person_name)}</strong>
                <small>${escapeHtml(displayUnitName(entry.unit))} / ${escapeHtml(displayPostingLabel(entry.posting_type))}</small>
                <small>${escapeHtml(leaveTypeLabel(entry.leave_type))} / ${escapeHtml(leaveSessionLabel(entry.leave_slot))} / ${escapeHtml(leaveStatusLabel(entry.status))}</small>
              </article>
            `)
            .join("")}
        </div>
      </section>
    `)
    .join("");
}

function renderLeaveDayModal(day: string): string {
  const entries = leaveDayEntries(day);
  return `
    <div class="modal-backdrop" id="leave-day-modal" data-leave-modal-date="${escapeHtml(day)}">
      <section class="person-modal leave-day-modal" role="dialog" aria-modal="true" aria-labelledby="leave-day-modal-title">
        <header class="person-modal-header">
          <div>
            <h3 id="leave-day-modal-title">${escapeHtml(formatDate(day))}</h3>
            <p>${escapeHtml(leaveDayStatusSummary(entries))}</p>
          </div>
          <button class="modal-close" data-close-leave-day-modal aria-label="Close">${decorativeIcon("close")}</button>
        </header>
        <div class="person-modal-body leave-day-modal-body">
          <div class="page-toolbar__actions">
            <button type="button" class="primary" data-add-operational-record="leave" data-initial-date="${escapeHtml(day)}">Add leave on this day</button>
          </div>
          ${renderLeaveDayCallGroups(day)}
        </div>
      </section>
    </div>
  `;
}

function openLeaveDayModal(day: string) {
  document.querySelector("#leave-day-modal")?.remove();
  document.body.insertAdjacentHTML("beforeend", renderLeaveDayModal(day));
}

function closeLeaveDayModal() {
  document.querySelector("#leave-day-modal")?.remove();
}

function renderLeaveRows(): string {
  return leaveRequests
    .map(
      (leave) => `
        <tr>
          ${isAdminUser() ? `<td class="admin-select-cell">${adminSelectBox("leave", leave.id, `${leave.person.canonical_name}'s leave ${formatDateRange(leave.starts_on, leave.ends_on)}`)}</td>` : ""}
          <td><button type="button" class="member-profile-link" data-open-member="${leave.person.id}" data-profile-tab="leave">${escapeHtml(leave.person.canonical_name)}</button><small>${escapeHtml(callLevelLabel(normalizeCallLevel(leave.person.call_level)))}</small></td>
          <td>${escapeHtml(formatDateRange(leave.starts_on, leave.ends_on))}</td>
          <td>${escapeHtml(leaveSessionLabel(leave.leave_slot))}</td>
          <td>${escapeHtml(leaveTypeLabel(leave.leave_type))}</td>
          <td>${leaveStatusBadge(leave.status)}</td>
          <td class="num">${leave.days}</td>
          <td class="row-actions-cell">${leaveRowActions(leave)}</td>
        </tr>
      `,
    )
    .join("");
}

function renderLeaveCards(): string {
  return leaveRequests
    .map(
      (leave) => `
        <article class="data-card leave-card">
          <div class="leave-card__head">
            ${adminSelectBox("leave", leave.id, `${leave.person.canonical_name}'s leave ${formatDateRange(leave.starts_on, leave.ends_on)}`)}
            <button type="button" class="member-profile-link" data-open-member="${leave.person.id}" data-profile-tab="leave">${escapeHtml(leave.person.canonical_name)}</button>
            ${leaveRowActions(leave)}
          </div>
          <p>${escapeHtml(formatDateRange(leave.starts_on, leave.ends_on))} · ${escapeHtml(leaveTypeLabel(leave.leave_type))} · ${escapeHtml(leaveSessionLabel(leave.leave_slot))}</p>
          ${leaveStatusBadge(leave.status)}
        </article>
      `,
    )
    .join("");
}

function renderLeavePressurePanel(): string {
  if (!leavePressure) return "";
  const busiest = [...leavePressure.days].sort((a, b) => b.total_people - a.total_people).slice(0, 7);
  const groups = (title: string, values: Record<string, number>, kind: "calls" | "units") => {
    const ordered = Object.entries(values).sort((a, b) => b[1] - a[1]);
    const rows = (entries: [string, number][]) => entries.map(([key, count]) =>
      `<div data-pressure-key="${escapeHtml(key)}"><dt>${escapeHtml(kind === "calls" ? callLevelLabel(normalizeCallLevel(key)) : displayUnitName(key))}</dt><dd>${escapeHtml(String(count))}</dd></div>`).join("");
    return `<article data-pressure-group="${kind}"><h4>${title}</h4>${ordered.length
      ? `<dl class="leave-pressure-counts">${rows(ordered.slice(0, 8))}</dl>${ordered.length > 8 ? `<details><summary>Show remaining ${ordered.length - 8} groups</summary><dl class="leave-pressure-counts">${rows(ordered.slice(8))}</dl></details>` : ""}`
      : '<p>No pressure reported for this group.</p>'}</article>`;
  };
  return `
    <section class="leave-pressure-summary">
      <h3>Reported leave pressure</h3>
      <p>In this summary, approved requests are blocking; pending requests are shown for review. Final duty validation remains authoritative.</p>
      <p>Group totals count distinct people on each recorded date. Repeated or overlapping requests do not multiply a person-date; these are not unique people for the month.</p>
      <div class="leave-pressure-groups">
        ${groups("By call level", leavePressure.call_level_totals, "calls")}
        ${groups("By unit", leavePressure.unit_totals, "units")}
      </div>
      <h4>Busiest reported dates</h4>
      <p>Up to seven dates, ranked by the reported total. Review a day to see its requests and statuses.</p>
      <ol class="leave-pressure-days">
        ${busiest.map((day) => `
          <li data-pressure-day="${escapeHtml(day.date)}">
            <time datetime="${escapeHtml(day.date)}">${escapeHtml(formatDate(day.date, {weekday:true}))}</time>
            <dl><div><dt>Reported total</dt><dd data-pressure-total>${day.total_people}</dd></div><div><dt>Blocking</dt><dd data-pressure-blocking>${day.blocking_people}</dd></div></dl>
            <button type="button" class="quiet-button" data-leave-day="${escapeHtml(day.date)}" aria-label="Review leave on ${escapeHtml(formatDate(day.date))}">Review day</button>
          </li>
        `).join("")}
      </ol>
      ${!busiest.length ? '<p>No active leave pressure reported for this month.</p>' : ""}
    </section>
  `;
}

function leaveStatusBadge(status: string): string {
  const tone = status === "approved" ? "success" : status === "cancelled" || status === "rejected" ? "neutral" : "warning";
  return badge(leaveStatusLabel(status), tone);
}

function leaveRowActions(leave: LeaveRequest): string {
  return rowMenu(`Actions for ${leave.person.canonical_name}'s leave`, `
    <button type="button" role="menuitem" data-edit-operational-record="${leave.id}" data-record-kind="leave">Edit leave</button>
    ${leave.status === "cancelled" ? "" : `<button type="button" role="menuitem" class="row-menu__danger" data-cancel-leave="${leave.id}">Cancel leave…</button>`}
    ${isAdminUser() ? `<button type="button" role="menuitem" class="row-menu__danger" data-delete-leave="${leave.id}">Delete leave…</button>` : ""}
  `);
}

/** Synchronous markup from already-committed Leave state.
 * This renderer retains the existing selection-pruning effect. It performs no
 * network reads, event binding, DOM painting, mutation requests or navigation.
 * Call only after the caller validates and commits an owned monthly snapshot.
 */
function renderLeaveSnapshot(): string {
  if (!leaveCalendar) return "";
  const summary = leaveCalendar.summary;
  const monthName = formatMonth(summary.month);
  const pendingApprovals = leaveRequests.filter(leave => ["requested", "imported_pending_review"].includes(leave.status.toLowerCase())).length;
  pruneAdminSelection("leave", leaveRequests.map((leave) => leave.id));
  const leaveSelectCol = isAdminUser() ? `<th scope="col" class="admin-select-cell"><span class="visually-hidden">Select</span></th>` : "";
  const busiest = summary.busiest_day;
  return `
    <section class="page-toolbar" aria-label="Leave actions">
      <p class="page-toolbar__context"><strong>${monthName}</strong> · ${summary.total_requests} leave ${summary.total_requests === 1 ? "record" : "records"} for ${summary.people_on_leave} ${summary.people_on_leave === 1 ? "person" : "people"}</p>
      <div class="page-toolbar__actions">
        <button type="button" class="primary" data-add-operational-record="leave">Add leave</button>
        <button type="button" class="icon-button" data-open-normalized-import="leave">Import leave CSV</button>
        <button type="button" class="icon-button" id="download-leave-entry-sheet" data-month="${escapeHtml(summary.month)}" title="Date-wise Excel calendar; name cells accept only department members">Download leave entry sheet</button>
        <button type="button" class="icon-button" id="open-leave-register" data-year="${escapeHtml(summary.month.slice(0, 4))}" title="Yearly Excel register in the department's format; upload it to compare and sync">Leave register (yearly)</button>
        ${isAdminUser() ? `<button type="button" class="icon-button" data-approve-month-leave ${pendingApprovals ? "" : "disabled"}>Approve all pending (${pendingApprovals})</button>` : ""}
        ${isAdminUser() ? `<button type="button" class="icon-button" data-leave-repairs>Review approved-leave repairs</button>` : ""}
        <details class="row-menu">
          <summary class="icon-button" aria-label="More leave tools">More</summary>
          <div class="row-menu__list" role="menu">
            ${isAdminUser() ? `<button type="button" role="menuitem" data-manage-reference-catalog>Labels and mappings</button>` : ""}
            <a role="menuitem" href="/templates/leave-records.csv" download>Download CSV template</a>
            <a role="menuitem" href="/templates/leave-records-example.csv" download>Download example CSV</a>
            ${isAdminUser() ? `<button type="button" role="menuitem" class="row-menu__danger" data-delete-month="leave">Delete all leave for ${escapeHtml(monthName)}…</button>` : ""}
          </div>
        </details>
      </div>
    </section>
    <section class="summary-grid four-col board-metrics">
      ${metricCard(summary.total_requests, "Leave requests")}
      ${metricCard(summary.people_on_leave, "People with leave records", STAT_HELP["People on leave"])}
      ${metricCard(summary.total_leave_days, "Active request-days", "Inclusive dates per active request. Overlapping and partial requests remain separate; this is not leave taken.")}
      ${metricCard(busiest?.count ?? 0, busiest?.count ? `Busiest day · ${formatDate(busiest.date, { weekday: true }).replace(/ \d{4}$/, "")}` : "Highest day pressure", STAT_HELP["Highest day pressure"], (busiest?.count ?? 0) >= 6 ? "is-warn" : "")}
    </section>
    ${renderLeaveCoverage(summary.interval_coverage)}
    ${renderLeaveAttributionWarnings(summary.attribution_warnings)}
    <section class="panel leave-calendar" aria-labelledby="leave-calendar-title">
      <div class="table-caption leave-calendar__head">
        <h3 id="leave-calendar-title">${monthName}</h3>
        <div class="leave-calendar__switch" role="group" aria-label="Leave calendar view">
          <button type="button" data-leave-calendar-view="month" aria-controls="leave-month-view" aria-pressed="${leaveCalendarView === "month"}">Month</button>
          <button type="button" data-leave-calendar-view="list" aria-controls="leave-day-list-view" aria-pressed="${leaveCalendarView === "list"}">Day list</button>
        </div>
      </div>
      <p class="leave-status-guidance">Status counts include approved records and requests awaiting review. Pending requests are not confirmed absence. Review returned blocking counts and duty safety checks before assigning; eligibility depends on the operation.</p>
      <div id="leave-month-view" ${leaveCalendarView !== "month" ? "hidden" : ""}>
        <p class="leave-calendar__legend">Compared with the busiest day: <span class="legend-swatch is-normal"></span>quieter <span class="legend-swatch is-watch"></span>busier <span class="legend-swatch is-high"></span>busiest</p>
        <p id="leave-month-scroll-help" class="leave-month-scroll-help">Scroll across the month when needed; use arrow keys while the calendar region is focused. Choose Day list for a full-width view.</p>
        <div class="leave-month-scroll" role="region" aria-label="Month calendar" aria-describedby="leave-month-scroll-help" tabindex="0">
          <div class="leave-week-header" aria-hidden="true">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<span>${d}</span>`).join("")}</div>
          <div class="leave-calendar-grid">${renderLeaveCalendarDays()}</div>
        </div>
      </div>
      <div id="leave-day-list-view" ${leaveCalendarView !== "list" ? "hidden" : ""}>
        <p class="leave-agenda-hint">Every day this month. Select a day to see all members, leave details and review status.</p>
        ${renderLeaveDayList()}
      </div>
    </section>
    <section class="analytics-grid">
      ${renderLeaveBreakdown("By Call Level", summary.call_level_counts)}
      ${renderLeaveBreakdown("By Unit", summary.unit_counts)}
    </section>
    <p>Breakdowns count active request-days using each date's posting and call level. Overlapping requests remain separate here; use interval coverage for time without double counting.</p>
    <details class="panel disclosure-panel leave-pressure-details">
      <summary>Leave pressure used by the rota generator</summary>
      ${renderLeavePressurePanel()}
    </details>
    <section class="panel table-panel hide-mobile" aria-labelledby="leave-list-title">
      <div class="table-caption"><h3 id="leave-list-title">All leave this month</h3><span class="table-caption__count">${leaveRequests.length} records</span>${adminDeleteSelectedButton("leave")}</div>
      <table aria-labelledby="leave-list-title">
        <thead><tr>${leaveSelectCol}<th scope="col">Member</th><th scope="col">Dates</th><th scope="col">Session</th><th scope="col">Type</th><th scope="col">Status</th><th scope="col" class="num">Days</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${renderLeaveRows() || `<tr><td colspan="${isAdminUser() ? 8 : 7}">${emptyState({ title: `No leave recorded for ${monthName}` })}</td></tr>`}</tbody>
      </table>
    </section>
    <section class="card-list" aria-label="Leave this month">
      ${isAdminUser() && leaveRequests.length ? `<div class="admin-select-bar">${adminDeleteSelectedButton("leave")}</div>` : ""}
      ${renderLeaveCards() || emptyState({ title: `No leave recorded for ${monthName}` })}
    </section>
    <div id="leave-history-host"></div>
  `;
}

async function renderLeave() {
  const current = renderTicket();
  setHeader("Leave", "Leave calendar and availability");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("leave");
  try {
    const requestedMonth = leaveMonth;
    if (!members.length) {
      const result = await getMembers();
      if (!current()) return;
      members = result;
    }
    const results = await Promise.all([
      getLeaveCalendar(requestedMonth),
      getLeaveRequests(requestedMonth),
      getLeavePressure(requestedMonth),
    ]);
    if (!current()) return;
    [leaveCalendar, leaveRequests, leavePressure] = results;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load leave", "error");
    if (!current()) return;
    viewRoot.innerHTML = emptyState({ title: "Leave could not load", body: "Check the connection and try again.", tone: "danger", actionHtml: `<button class="primary" type="button" data-view-shortcut="leave">Try again</button>` });
    return;
  }
  if (!current()) return;
  viewRoot.innerHTML = renderLeaveSnapshot();
  void mountWorkflowImportHistory(document.getElementById("leave-history-host")!, "leave", leaveMonth);
}

const UNIT_POSTING_TYPES = [
  ["1ST_CALL", "1st Call"],
  ["2ND_CALL", "2nd Call"],
  ["3RD_CALL", "3rd Call"],
  ["4TH_CALL", "4th Call"],
  ["CO_4TH_CALL", "Co 4th Call"],
  ["5TH_CALL", "5th Call"],
  ["PAIN", "Pain"],
  ["SICU", "SICU"],
  ["DRP", "DRP"],
  ["NEURO_ICU", "Neuro ICU"],
  ["PAC", "PAC"],
  ["OTHER_SPECIAL", "Other Special"],
];

const SPECIAL_UNIT_POSTING_CARDS = [
  ["PAIN", "Pain Calls"],
  ["SICU", "SICU"],
  ["DRP", "DRP"],
];

const SPECIAL_UNIT_POSTING_KEYS = new Set(SPECIAL_UNIT_POSTING_CARDS.map(([value]) => value));
const REGULAR_UNIT_POSTING_TYPES = UNIT_POSTING_TYPES.filter(([value]) => !SPECIAL_UNIT_POSTING_KEYS.has(value));
const UNIT_POSTING_ORDER = new Map(UNIT_POSTING_TYPES.map(([value], index) => [value, index]));

function unitPostingRank(value: string): number {
  return UNIT_POSTING_ORDER.get(value) ?? 999;
}

function sortUnitAssignmentsByHierarchy(assignments: UnitAssignment[]): UnitAssignment[] {
  return [...assignments].sort((a, b) => {
    const rankDiff = unitPostingRank(a.effective_call_level ?? a.posting_type) - unitPostingRank(b.effective_call_level ?? b.posting_type);
    if (rankDiff !== 0) return rankDiff;
    return a.person.canonical_name.localeCompare(b.person.canonical_name);
  });
}

function renderUnitOptions(selected = ""): string {
  return units
    .map((unit) => `<option value="${unit.id}" ${unit.id === selected ? "selected" : ""}>${escapeHtml(unit.name)}</option>`)
    .join("");
}

function renderUnitPostingTypeOptions(selected = ""): string {
  return UNIT_POSTING_TYPES
    .map(([value, label]) => `<option value="${value}" ${value === selected ? "selected" : ""}>${label}</option>`)
    .join("");
}

function specialUnitPostingLabel(postingType: string): string {
  return SPECIAL_UNIT_POSTING_CARDS.find(([value]) => value === postingType)?.[1] ?? callLevelLabel(postingType);
}

function unitSummary(unitId: string) {
  return unitManagement?.unit_summaries.find((summary) => summary.unit_id === unitId) ?? null;
}

function unitCallMinimumRows(unitId: string): UnitCallMinimum[] {
  const rows = unitManagement?.unit_call_minimums ?? [];
  return rows.filter((row) => row.unit_id === unitId);
}

function renderUnitCallMinimumRows(unitId: string): string {
  const rows = unitCallMinimumRows(unitId);
  if (!rows.length) {
    return `<p class="empty-state unit-call-minimum-empty">Add members to this unit before setting call-wise minimum free people.</p>`;
  }
  return rows
    .map(
      (row) => `
        <label class="unit-call-minimum-row">
          <span>
            <strong>${escapeHtml(callLevelLabel(row.call_level))}</strong>
            <small>${row.assigned_members} assigned in this unit/call</small>
          </span>
          <input
            data-unit-call-minimum="${escapeHtml(row.call_level)}"
            type="number"
            min="0"
            max="${row.max_allowed}"
            value="${row.minimum_free_people}"
            aria-label="${escapeHtml(callLevelLabel(row.call_level))} minimum free people"
          />
        </label>
      `,
    )
    .join("");
}

function unitAssignmentsFor(unitId: string): UnitAssignment[] {
  return sortUnitAssignmentsByHierarchy(
    unitAssignments.filter((assignment) => assignment.unit?.id === unitId && !SPECIAL_UNIT_POSTING_KEYS.has(assignment.posting_type)),
  );
}

function specialUnitAssignmentsFor(postingType: string): UnitAssignment[] {
  return sortUnitAssignmentsByHierarchy(unitAssignments.filter((assignment) => assignment.posting_type === postingType));
}

function validationIssuesForUnit(unitId: string) {
  const assignmentIds = new Set(unitAssignmentsFor(unitId).map((assignment) => assignment.id));
  return (unitManagement?.validation_issues ?? []).filter(
    (issue) => issue.unit_id === unitId || (issue.posting_id ? assignmentIds.has(issue.posting_id) : false),
  );
}

function validationIssuesForSpecialPosting(postingType: string) {
  const assignmentIds = new Set(specialUnitAssignmentsFor(postingType).map((assignment) => assignment.id));
  return (unitManagement?.validation_issues ?? []).filter((issue) => (issue.posting_id ? assignmentIds.has(issue.posting_id) : false));
}

function unitMemberChips(assignments: UnitAssignment[], showDates = false, key = ""): string {
  const today = new Date().toLocaleDateString("en-CA");
  const items = assignments.map(assignment => ({name: assignment.person.canonical_name, html: `
      <span class="unit-member-chip">
        <button type="button" class="member-profile-link" data-open-member="${assignment.person.id}" data-profile-tab="postings">${escapeHtml(assignment.person.canonical_name)}</button>
        ${showDates ? `<small>${escapeHtml(formatDateRange(assignment.starts_on, assignment.ends_on))}</small>` : ""}
        ${showDates ? `<small class="unit-posting-period">${assignment.starts_on > today ? "Upcoming" : assignment.ends_on && assignment.ends_on < today ? "Past" : "Current"} posting</small>` : ""}
      </span>`}));
  return key ? unitMemberList(`${unitMonth}:${key}`, items) : `<div class="unit-chip-row">${items.map(item => item.html).join("")}</div>`;
}

const UNIT_MONTHLY_RECORD_GUIDANCE = "Monthly leave records include approved, requested and imported leave awaiting review. They do not establish availability for a duty date or session; use the returned duty checks.";

function unitMonthlyPeopleCountsAvailable(summary: UnitManagementMonth["unit_summaries"][number] | null | undefined): boolean {
  if (!summary) return false;
  return Object.prototype.hasOwnProperty.call(summary, "assigned_members")
    && Object.prototype.hasOwnProperty.call(summary, "people_with_leave")
    && Number.isInteger(summary.assigned_members) && summary.assigned_members >= 0
    && Number.isInteger(summary.people_with_leave) && summary.people_with_leave >= 0
    && summary.people_with_leave <= summary.assigned_members;
}

function unitAvailability(assigned: number, onLeave: number, minimumFree: number, countsAvailable: boolean): string {
  if (!countsAvailable) return `<div class="unit-availability" data-tone="unavailable"><p data-unit-monthly-unavailable>Monthly leave record totals are unavailable. Refresh postings to review record coverage.</p><p>Configured minimum free: ${minimumFree}</p></div>`;
  const available = Math.max(0, assigned - onLeave);
  const percent = assigned ? Math.round((available / assigned) * 100) : 0;
  const tone = assigned ? "records" : "empty";
  return `<div class="unit-availability" data-tone="${tone}">
    <div class="unit-availability__bar" aria-hidden="true"><span style="width:${percent}%"></span></div>
    <p><strong>${available}</strong> without active leave records · ${assigned} assigned · ${onLeave} with active leave records this month.</p>
    <p>Configured minimum free: ${minimumFree}</p>
  </div>`;
}

function renderUnitAssignmentsByUnit(): string {
  if (!unitManagement) return "";
  resetUnitMemberLists();
  if (!unitManagement.units.length && !unitAssignments.length) {
    return emptyState({
      title: "No active units yet",
      body: "Add the department's units before posting members to them.",
      actionHtml: isAdminUser() ? `<button class="primary" type="button" data-add-department-unit>Add unit</button>` : "",
    });
  }
  const specialCards = SPECIAL_UNIT_POSTING_CARDS
    .map(([postingType, label]) => {
      const assignments = specialUnitAssignmentsFor(postingType);
      return `
        <article class="unit-card special-unit-card" data-open-special-unit-modal="${escapeHtml(postingType)}" data-unit-board-card="special:${escapeHtml(postingType)}" data-unit-board-campus="special" data-unit-board-search="${escapeHtml([label, "special posting", ...assignments.map(assignment => assignment.person.canonical_name)].join(" ").toLocaleLowerCase())}">
          <header>
            <div>
              <h3>${escapeHtml(label)}</h3>
              <p>Special posting</p>
            </div>
            <button type="button" class="icon-button btn-sm" data-open-special-unit-modal="${escapeHtml(postingType)}" aria-label="Manage ${escapeHtml(label)} postings">Manage</button>
          </header>
          ${assignments.length
            ? `<p class="unit-card__count"><strong>${assignments.length}</strong> ${assignments.length === 1 ? "member" : "members"} this month</p>${unitMemberChips(assignments, true, `special:${postingType}`)}`
            : `<p class="unit-card__empty">Nobody posted this month.</p>`}
        </article>
      `;
    })
    .join("");
  const regularCards = unitManagement.units
    .map((unit) => {
      const assignments = unitAssignmentsFor(unit.id);
      const grouped = REGULAR_UNIT_POSTING_TYPES
        .map(([postingType, label]) => {
          const people = assignments.filter((assignment) => assignment.posting_type === postingType);
          if (!people.length) return "";
          return `<div class="unit-call-group"><span>${escapeHtml(label)}</span>${unitMemberChips(people, true, `unit:${unit.id}:${postingType}`)}</div>`;
        })
        .join("") + (() => {
          const others = assignments.filter(assignment => !REGULAR_UNIT_POSTING_TYPES.some(([type]) => type === assignment.posting_type));
          return others.length ? `<div class="unit-call-group"><span>Other posting labels</span>${unitMemberChips(others, true, `unit:${unit.id}:other`)}</div>` : "";
        })();
      const summary = unitSummary(unit.id);
      const assigned = summary?.assigned_members ?? 0;
      const onLeave = summary?.people_with_leave ?? 0;
      const unitIssues = validationIssuesForUnit(unit.id);
      return `
        <article class="unit-card" data-open-unit-modal="${unit.id}" data-unit-board-card="unit:${escapeHtml(unit.id)}" data-unit-board-campus="${escapeHtml(unit.campus ? `campus:${unit.campus}` : "unspecified")}" data-unit-board-search="${escapeHtml([unit.name, unit.campus || "Campus not specified", ...assignments.map(assignment => assignment.person.canonical_name)].join(" ").toLocaleLowerCase())}">
          <header>
            <div>
              <h3>${escapeHtml(unit.name)}</h3>
              <p>${escapeHtml(unit.campus || "Campus not specified")}</p>
            </div>
            <button type="button" class="icon-button btn-sm" data-open-unit-modal="${unit.id}" aria-label="Manage ${escapeHtml(unit.name)}">Manage</button>
          </header>
          ${unitAvailability(assigned, onLeave, unit.minimum_free_people, unitMonthlyPeopleCountsAvailable(summary))}
          ${unitIssues.length ? `<p class="unit-warning-strip">${badge(`${unitIssues.length} setup ${unitIssues.length === 1 ? "issue" : "issues"}`, "warning")}</p>` : ""}
          ${grouped || `<p class="unit-card__empty">Nobody posted this month.</p>`}
        </article>
      `;
    })
    .join("");
  const ungrouped = unitAssignments.filter(assignment => !SPECIAL_UNIT_POSTING_KEYS.has(assignment.posting_type) && !unitManagement!.units.some(unit => unit.id === assignment.unit?.id));
  const ungroupedCard = ungrouped.length ? `<article class="unit-card" data-unit-board-card="unassigned" data-unit-board-campus="unspecified" data-unit-board-search="${escapeHtml(["postings needing unit review", ...ungrouped.map(assignment => assignment.person.canonical_name)].join(" ").toLocaleLowerCase())}"><header><div><h3>Postings needing unit review</h3><p>No matching listed unit</p></div></header><p>Open a member's posting history to review their dated record. Setup issues remain listed above.</p>${unitMemberChips(ungrouped, true, "unassigned")}</article>` : "";
  return `${unitManagement.units.length ? `<p class="unit-monthly-guidance">${UNIT_MONTHLY_RECORD_GUIDANCE}</p>` : ""}${specialCards}${regularCards}${ungroupedCard}`;
}

function unitPostingGroup(assignment: UnitAssignment): string {
  return SPECIAL_UNIT_POSTING_KEYS.has(assignment.posting_type) ? `special:${assignment.posting_type}`
    : unitManagement?.units.some(unit => unit.id === assignment.unit?.id) ? `unit:${assignment.unit!.id}` : "unassigned";
}

function renderUnitAssignmentRows(assignments = unitAssignments): string {
  return assignments
    .map(
      (assignment) => `
        <tr data-unit-board-row="${escapeHtml(unitPostingGroup(assignment))}">
          ${isAdminUser() ? `<td class="admin-select-cell">${adminSelectBox("posting", assignment.id, `${assignment.person.canonical_name}'s posting ${formatDateRange(assignment.starts_on, assignment.ends_on)}`)}</td>` : ""}
          <td><button type="button" class="member-profile-link" data-open-member="${assignment.person.id}" data-profile-tab="postings">${escapeHtml(assignment.person.canonical_name)}</button><small>${escapeHtml(callLevelLabel(normalizeCallLevel(assignment.person.call_level)))}</small></td>
          <td>${escapeHtml(assignment.unit?.name ?? (SPECIAL_UNIT_POSTING_KEYS.has(assignment.posting_type) ? "Special posting" : "No unit"))}</td>
          <td>${escapeHtml(callLevelLabel(assignment.effective_call_level ?? assignment.posting_type))}${assignment.posting_type !== (assignment.effective_call_level ?? assignment.posting_type) ? `<small>Posted as ${escapeHtml(codeLabel(assignment.posting_type))}</small>` : ""}</td>
          <td>${escapeHtml(formatDateRange(assignment.starts_on, assignment.ends_on))}</td>
          <td>${escapeHtml(assignment.notes ?? "")}</td>
          <td class="row-actions-cell">
            ${
              assignment.unit?.id
                ? `<button type="button" class="icon-button btn-sm" data-open-unit-modal="${assignment.unit.id}" aria-label="Manage ${escapeHtml(assignment.unit.name)}">Manage</button>`
                : SPECIAL_UNIT_POSTING_KEYS.has(assignment.posting_type)
                  ? `<button type="button" class="icon-button btn-sm" data-open-special-unit-modal="${escapeHtml(assignment.posting_type)}" aria-label="Manage ${escapeHtml(codeLabel(assignment.posting_type))} postings">Manage</button>`
                  : ""
            }
            ${isAdminUser() ? rowMenu(`More actions for ${assignment.person.canonical_name}'s posting`, `<button type="button" role="menuitem" class="row-menu__danger" data-delete-posting="${assignment.id}">Delete posting…</button>`) : ""}
          </td>
        </tr>
      `,
    )
    .join("");
}

function renderUnitValidationIssues(): string {
  const issues = unitManagement?.validation_issues ?? [];
  if (!issues.length) return "";
  const rows = issues
    .map(
      (issue) => `
        <div class="validation-row ${issue.severity}">
          ${badge(issue.severity === "error" ? "Error" : "Warning", issue.severity === "error" ? "danger" : "warning")}
          <span>${reviewButton({
            title: "Resolve Unit Assignment Validation",
            status: issue.severity.toUpperCase(),
            summary: issue.message,
            parameters: { code: issue.code, person_id: issue.person_id, unit_id: issue.unit_id, assignment_id: issue.posting_id },
            actions: [
              issue.unit_id
                ? { label: "Open Unit Assignment", kind: "open-unit", target: issue.unit_id, assignmentId: issue.posting_id ?? undefined, month: unitManagement?.month, variant: "primary" }
                : { label: "Open Unit Management", kind: "navigate", target: "units", variant: "primary" },
              { label: "Open Members", kind: "navigate", target: "members" },
            ],
          }, issue.message, "review-text-button")}</span>
        </div>
      `,
    )
    .join("");
  const errors = issues.filter((issue) => issue.severity === "error").length;
  const warnings = issues.filter((issue) => issue.severity === "warning").length;
  return `
    <details class="panel unit-validation-panel" id="unit-setup-issues" ${errors ? "open" : ""}>
      <summary>
        <span>Setup issues</span>
        ${errors ? badge(`${errors} ${errors === 1 ? "error" : "errors"}`, "danger") : ""}
        ${warnings ? badge(`${warnings} ${warnings === 1 ? "warning" : "warnings"}`, "warning") : ""}
      </summary>
      <div class="validation-list">${rows}</div>
    </details>
  `;
}





function unitImportRowByKey(rowKey: string): UnitAssignmentImportPreview["rows"][number] | undefined {
  return unitImportPreview?.rows.find((row) => row.row_key === rowKey);
}

function invalidateUnitManagementCache() {
  unitManagementLoadedMonth = null;
}

let unitLoadSeq = 0;
async function loadUnitManagementData(forceReload = false) {
  const generation = ++unitLoadSeq;
  const requestedMonth = unitMonth;
  const requestedView = viewSeq;
  const current = () => generation === unitLoadSeq && requestedMonth === unitMonth && requestedView === viewSeq;
  if (!members.length) {
    const result = await getMembers();
    if (!current()) return;
    members = result;
  }
  if (!forceReload && unitManagement && unitManagementLoadedMonth === unitMonth) {
    return;
  }
  const result = await getUnitManagementMonth(requestedMonth);
  if (!current()) return;
  unitManagement = result;
  units = unitManagement.units;
  unitAssignments = unitManagement.assignments;
  unitManagementLoadedMonth = requestedMonth;
  unitManagementConfirmedAt = Date.now();
  unitManagementRefreshError = "";
}

function scheduleUnitImportPreviewRender() {
  if (unitImportSearchDebounce) {
    window.clearTimeout(unitImportSearchDebounce);
  }
  unitImportSearchDebounce = window.setTimeout(() => {
    unitImportSearchDebounce = null;
    void renderUnitManagement();
  }, 180);
}

async function refreshUnitImportPreview(message = "Import preview updated") {
  if (!unitImportFile) return;
  unitImportPreview = await previewUnitAssignmentImport(
    unitMonth,
    unitImportFile,
    unitImportReplaceExisting,
    unitImportResolutions,
  );
  showToast(message, "success");
  await renderUnitManagement();
}



function unitImportResolutionFor(rowKey: string): UnitImportResolution {
  return unitImportResolutions[rowKey] ?? {};
}











function renderUnitIssueDetails(unitId: string): string {
  const issues = validationIssuesForUnit(unitId);
  if (!issues.length) {
    return `
      <details class="unit-modal-validation">
        <summary>Validation <span>Clear</span></summary>
        <p>No issues found for this unit.</p>
      </details>
    `;
  }
  return `
    <details class="unit-modal-validation">
      <summary>Validation <span>${issues.length}</span></summary>
      <div class="validation-list">
        ${issues
          .map((issue) => {
            const issueAction = issue.posting_id
              ? `<button class="review-text-button" type="button" data-scroll-unit-assignment="${escapeHtml(issue.posting_id)}">${escapeHtml(issue.message)}</button>`
              : reviewButton({
                  title: "Resolve Unit Validation Item",
                  status: issue.severity.toUpperCase(),
                  summary: issue.message,
                  parameters: { code: issue.code, person_id: issue.person_id, unit_id: issue.unit_id, assignment_id: issue.posting_id },
                  actions: [
                    { label: "Edit Assignments In This Unit", kind: "open-unit", target: unitId, assignmentId: issue.posting_id ?? undefined, month: unitManagement?.month, variant: "primary" },
                    { label: "Open Members", kind: "navigate", target: "members" },
                  ],
                }, issue.message, "review-text-button");
            return `
              <div class="validation-row ${issue.severity}">
                <strong>${escapeHtml(issue.severity.toUpperCase())}</strong>
                <span>${issueAction}</span>
              </div>
            `;
          })
          .join("")}
      </div>
    </details>
  `;
}

function renderSpecialPostingIssueDetails(postingType: string): string {
  const issues = validationIssuesForSpecialPosting(postingType);
  if (!issues.length) {
    return `
      <details class="unit-modal-validation">
        <summary>Validation <span>Clear</span></summary>
        <p>No issues found for this special posting.</p>
      </details>
    `;
  }
  return `
    <details class="unit-modal-validation">
      <summary>Validation <span>${issues.length}</span></summary>
      <div class="validation-list">
        ${issues
          .map((issue) => {
            const issueAction = issue.posting_id
              ? `<button class="review-text-button" type="button" data-scroll-unit-assignment="${escapeHtml(issue.posting_id)}">${escapeHtml(issue.message)}</button>`
              : reviewButton({
                  title: "Resolve Special Posting Validation Item",
                  status: issue.severity.toUpperCase(),
                  summary: issue.message,
                  parameters: { code: issue.code, person_id: issue.person_id, unit_id: issue.unit_id, assignment_id: issue.posting_id },
                  actions: [
                    { label: "Open Unit Management", kind: "navigate", target: "units", variant: "primary" },
                    { label: "Open Members", kind: "navigate", target: "members" },
                  ],
                }, issue.message, "review-text-button");
            return `
              <div class="validation-row ${issue.severity}">
                <strong>${escapeHtml(issue.severity.toUpperCase())}</strong>
                <span>${issueAction}</span>
              </div>
            `;
          })
          .join("")}
      </div>
    </details>
  `;
}

function renderUnitAssignmentEditors(unitId: string): string {
  return renderPostingEditorCards(unitAssignmentsFor(unitId));
}

function renderSpecialPostingAssignmentEditors(postingType: string): string {
  return renderPostingEditorCards(specialUnitAssignmentsFor(postingType));
}

function renderPostingEditorCards(assignments: UnitAssignment[]): string {
  if (!assignments.length) return '<p class="empty-state">No members assigned yet. Add the first posting below.</p>';
  return assignments.map(assignment => `<article class="mw-history" data-unit-row-form="${assignment.id}">
    <button type="button" class="member-profile-link" data-open-member="${assignment.person.id}" data-profile-tab="postings">${escapeHtml(assignment.person.canonical_name)}</button>
    <p>${escapeHtml(assignment.posting_type)} &middot; ${assignment.starts_on} to ${assignment.ends_on || "Ongoing"}</p>
    <p>${escapeHtml(assignment.notes || "")}</p><div class="registry-actions">
    <button type="button" class="primary" data-edit-operational-record="${assignment.id}" data-record-kind="units">Edit posting</button>
    <button type="button" class="danger-button btn-sm" data-delete-unit-assignment="${assignment.id}">Remove posting…</button></div></article>`).join("");
}

function adjacentUnitId(unitId: string, direction: -1 | 1): string | null {
  const currentIndex = units.findIndex((unit) => unit.id === unitId);
  if (currentIndex < 0 || !units.length) return null;
  const nextIndex = currentIndex + direction;
  return units[nextIndex]?.id ?? null;
}


function scrollUnitAssignmentIntoView(assignmentId: string) {
  const modal = document.querySelector<HTMLElement>("#unit-management-modal .person-modal");
  const editor = document.querySelector<HTMLElement>(`[data-unit-row-form="${CSS.escape(assignmentId)}"]`);
  if (!modal || !editor) return;
  editor.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
  editor.classList.add("unit-assignment-highlight");
  window.setTimeout(() => editor.classList.remove("unit-assignment-highlight"), 2400);
}

function renderUnitModal(unit: UnitRead): string {
  if (!unitManagement) return "";
  const assignments = unitAssignmentsFor(unit.id);
  const summary = unitSummary(unit.id);
  const assigned = summary?.assigned_members ?? 0;
  const onLeave = summary?.people_with_leave ?? 0;
  const available = Math.max(0, assigned - onLeave);
  const previousUnitId = adjacentUnitId(unit.id, -1);
  const nextUnitId = adjacentUnitId(unit.id, 1);
  const callRuleCount = unitCallMinimumRows(unit.id).filter((row) => row.minimum_free_people > 0).length;
  return `
    <div class="modal-backdrop" id="unit-management-modal">
      <section class="person-modal unit-modal" role="dialog" aria-modal="true" aria-labelledby="unit-modal-title">
        <header class="person-modal-header">
          <div>
            <h3 id="unit-modal-title">${escapeHtml(unit.name)}</h3>
            <p>${escapeHtml(unitManagement.month)} unit assignment workspace</p>
          </div>
          <div class="unit-modal-header-actions">
            <button class="modal-nav-button" type="button" data-unit-modal-nav="${escapeHtml(previousUnitId ?? "")}" ${previousUnitId ? "" : "disabled"} aria-label="Previous unit">&#8592;</button>
            <button class="modal-nav-button" type="button" data-unit-modal-nav="${escapeHtml(nextUnitId ?? "")}" ${nextUnitId ? "" : "disabled"} aria-label="Next unit">&#8594;</button>
            <button class="modal-close" data-close-unit-modal aria-label="Close">x</button>
          </div>
        </header>
        <div class="person-modal-body unit-modal-body">
          <p class="unit-monthly-guidance">${UNIT_MONTHLY_RECORD_GUIDANCE}</p>
          <div class="audit-chip-row">
            ${unitMonthlyPeopleCountsAvailable(summary) ? `<span><strong>${assigned}</strong> assigned this month</span><span><strong>${onLeave}</strong> with active leave records</span><span><strong>${available}</strong> without active leave records</span>` : `<span data-unit-monthly-unavailable>Monthly leave record totals are unavailable.</span>`}
            <span><strong>${unit.minimum_free_people}</strong> configured fallback min free</span>
            <span><strong>${callRuleCount}</strong> call-wise rules</span>
            ${summary && Object.prototype.hasOwnProperty.call(summary, "leave_days") && Number.isInteger(summary.leave_days) && summary.leave_days >= 0 ? `<span><strong>${summary.leave_days}</strong> active leave person-dates</span>` : `<span data-unit-leave-days-unavailable>Leave-date total unavailable</span>`}
          </div>
          ${renderUnitLeaveBasis(summary)}
          <form class="leave-form unit-settings-form" id="unit-settings-form" data-unit-id="${unit.id}">
            <label>
              <span>Fallback minimum free people</span>
              <input id="unit-minimum-free-people" type="number" min="0" value="${unit.minimum_free_people}" required />
            </label>
            <div class="unit-call-minimums">
              <div>
                <strong>Call-wise minimum free people</strong>
                <p>These rules are used when a duty requires one specific call level. The value cannot exceed members assigned in that unit/call.</p>
              </div>
              <div class="unit-call-minimum-grid">${renderUnitCallMinimumRows(unit.id)}</div>
            </div>
            <button class="primary" type="submit">Save Call-Wise Rules</button>
          </form>
          ${renderUnitIssueDetails(unit.id)}
          <h4>Assigned Members</h4>
          <div class="unit-editor-list">${renderUnitAssignmentEditors(unit.id)}</div>
          <button type="button" class="primary" data-add-operational-record="units" data-initial-unit="${unit.id}">Add member posting</button>
        </div>
      </section>
    </div>
  `;
}

function refreshUnitBoardReadback() {
  if (!viewRoot || !unitManagement || unitManagement.month !== unitMonth) return;
  const errors = unitManagement.validation_issues.filter(issue => issue.severity === "error").length;
  const warnings = unitManagement.validation_issues.filter(issue => issue.severity === "warning").length;
  const monthName = formatMonth(unitMonth);
  const context = viewRoot.querySelector<HTMLElement>('[aria-label="Unit actions"] .page-toolbar__context');
  if (context) context.innerHTML = `<strong>${escapeHtml(monthName)}</strong> · ${unitAssignments.length} postings across ${unitManagement.units.length} units`;
  const freshness = viewRoot.querySelector<HTMLElement>('[data-unit-freshness]');
  if (freshness) {
    freshness.classList.remove("is-stale");
    freshness.setAttribute("role", "status");
    freshness.textContent = unitManagementConfirmedAt ? `Last confirmed by a successful load: ${new Date(unitManagementConfirmedAt).toLocaleString()}.` : "The last confirmed load time is unavailable.";
  }
  const metrics = viewRoot.querySelector<HTMLElement>('.board-metrics');
  if (metrics) metrics.innerHTML = metricCard(unitAssignments.length, "Postings", "Member postings to units and special cards for this month.")
    + metricCard(unitManagement.units.length, "Active units")
    + metricCard(unitManagement.unit_summaries.reduce((sum, item) => sum + item.leave_days, 0), "Unit leave person-dates", STAT_HELP["Unit leave person-dates"])
    + metricCard(errors + warnings, "Setup issues", `${errors} errors and ${warnings} warnings found in this month's postings.`, errors ? "is-alert" : warnings ? "is-warn" : "is-good");
  const leaveBasis = viewRoot.querySelector<HTMLElement>('[data-unit-leave-overview]');
  if (leaveBasis) {
    const next = document.createElement("template");
    next.innerHTML = renderUnitLeaveOverview(unitManagement.unit_summaries);
    leaveBasis.replaceWith(next.content);
  }
  const issues = viewRoot.querySelector<HTMLDetailsElement>('#unit-setup-issues');
  if (issues) {
    const next = document.createElement("template"); next.innerHTML = renderUnitValidationIssues();
    const updated = next.content.querySelector<HTMLDetailsElement>('#unit-setup-issues');
    if (updated) { const open = issues.open; issues.replaceChildren(...updated.childNodes); issues.open = open; }
  }
  const callout = viewRoot.querySelector<HTMLElement>('[data-unit-readback-callout]');
  if (callout) callout.innerHTML = unitManagementReadbackCallout(errors, monthName);
  const campus = viewRoot.querySelector<HTMLSelectElement>('[data-unit-board-campus]');
  if (campus) {
    const selected = campus.value;
    campus.innerHTML = `<option value="">All campuses and special postings</option>${[...new Set(unitManagement.units.map(unit => unit.campus).filter((value): value is string => Boolean(value)))].sort().map(value => `<option value="${escapeHtml(`campus:${value}`)}">${escapeHtml(value)}</option>`).join("")}<option value="unspecified">Campus not specified</option><option value="special">Special postings</option>`;
    if (selected && ![...campus.options].some(option => option.value === selected)) {
      const retained = new Option(`${selected.replace(/^campus:/, "")} (no current units)`, selected); campus.add(retained);
    }
    campus.value = selected;
  }
  const cards = viewRoot.querySelector<HTMLElement>('.unit-card-grid');
  if (cards) cards.innerHTML = renderUnitAssignmentsByUnit();
  pruneAdminSelection("posting", unitAssignments.map(assignment => assignment.id));
  const count = viewRoot.querySelector<HTMLElement>('.table-caption__count');
  if (count) count.textContent = `${unitAssignments.length} this month`;
  syncAdminSelection("posting");
  refreshUnitBoardFilters(viewRoot, {
    groups: unitAssignments.map(unitPostingGroup),
    page: unitBoardPostingsPage,
    pageChanged: page => { unitBoardPostingsPage = page; },
    render: indexes => renderUnitAssignmentRows(indexes.map(index => unitAssignments[index])) || `<tr><td colspan="${isAdminUser() ? 7 : 6}">${emptyState({title: unitAssignments.length ? "No postings match these filters" : "No postings this month"})}</td></tr>`,
  });
}

function unitManagementReadbackCallout(errors: number, monthName: string): string {
  return errors ? nextStep({tone: "danger", title: `${errors} unit setup ${errors === 1 ? "error" : "errors"} for ${monthName}`,
    body: "Fix these before generating the rota; open each issue for the exact member or unit.",
    actionHtml: `<a class="primary" href="#unit-setup-issues">Review issues</a>`})
    : !unitAssignments.length ? nextStep({tone: "info", title: `No unit postings for ${monthName} yet`,
      body: "Use Import unitwise CSV for the whole month, or Add posting for one member at a time."}) : "";
}

function refreshUnitModalReadback(unitId: string, form: HTMLFormElement) {
  const modal = form.closest<HTMLElement>("#unit-management-modal");
  const unit = units.find(item => item.id === unitId);
  if (!modal || !form.isConnected) return;
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  let displaced: HTMLElement | null = null;
  if (!unit) {
    // Capture ownership before replacing children or disabling navigation: both
    // can synchronously move native focus to BODY.
    const ownsDisplacedFocus = Boolean(active && (
      modal.querySelector('.audit-chip-row')?.contains(active)
      || modal.querySelector('.unit-modal-validation')?.contains(active)
      || modal.querySelector('.unit-editor-list')?.contains(active)
      || active.matches('[data-unit-modal-nav]')
    ));
    let notice = modal.querySelector<HTMLElement>('[data-unit-readback-unavailable]');
    if (!notice) { notice = document.createElement("p"); notice.dataset.unitReadbackUnavailable = ""; notice.setAttribute("role", "alert"); form.before(notice); }
    notice.textContent = "This unit was not returned by the latest read. Your settings draft is retained. Retry the saved rules refresh, or close and reopen Units before saving.";
    for (const input of form.querySelectorAll<HTMLInputElement>('input')) {
      input.dataset.settingsUnitMissing = "";
      input.setCustomValidity("This unit is unavailable in the latest read. Retry refresh or close and reopen Units before saving.");
    }
    const chips = modal.querySelector<HTMLElement>('.audit-chip-row');
    if (chips) chips.textContent = "Current unit totals are unavailable.";
    const validation = modal.querySelector<HTMLElement>('.unit-modal-validation');
    if (validation) validation.innerHTML = '<summary>Validation <span>Unavailable</span></summary><p>This unit was not returned by the latest read.</p>';
    const members = modal.querySelector<HTMLElement>('.unit-editor-list');
    if (members) members.textContent = "Current member postings are unavailable for this unit.";
    for (const button of modal.querySelectorAll<HTMLButtonElement>('[data-unit-modal-nav]')) button.disabled = true;
    if (ownsDisplacedFocus && notice && (document.activeElement === document.body || document.activeElement === active)) {
      notice.tabIndex = -1;
      notice.focus({preventScroll: true});
    }
    throw new Error("The latest read did not return this unit. Your draft is retained; retry refresh or close and reopen Units.");
  }
  const unavailableNotice = modal.querySelector<HTMLElement>('[data-unit-readback-unavailable]');
  if (active && unavailableNotice?.contains(active)) displaced = form.querySelector<HTMLElement>('[data-unit-settings-recovery] > [role="status"]');
  unavailableNotice?.remove();
  for (const input of form.querySelectorAll<HTMLInputElement>('[data-settings-unit-missing]')) {
    input.setCustomValidity(""); delete input.dataset.settingsUnitMissing;
  }
  const fresh = document.createElement("template");
  fresh.innerHTML = renderUnitModal(unit);
  const title = modal.querySelector<HTMLElement>('#unit-modal-title');
  if (title) title.textContent = unit.name;
  const previousUnitId = adjacentUnitId(unitId, -1), nextUnitId = adjacentUnitId(unitId, 1);
  for (const [label, destination] of [["Previous unit", previousUnitId], ["Next unit", nextUnitId]] as const) {
    const button = modal.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
    if (button) { button.dataset.unitModalNav = destination ?? ""; button.disabled = !destination; if (button === active && button.disabled) displaced = form.querySelector<HTMLElement>('[role="status"]'); }
  }
  for (const selector of [".audit-chip-row", ".unit-modal-validation", ".unit-editor-list"]) {
    const existing = modal.querySelector<HTMLElement>(selector);
    const replacement = fresh.content.querySelector<HTMLElement>(selector);
    if (!existing || !replacement) continue;
    const focused = active && existing.contains(active) ? active : null;
    const identity = focused ? {tag: focused.tagName, text: focused.textContent,
      record: focused.closest<HTMLElement>("[data-unit-row-form]")?.dataset.unitRowForm,
      data: [...focused.attributes].filter(attribute => attribute.name.startsWith("data-")).map(attribute => [attribute.name, attribute.value])} : null;
    const open = existing instanceof HTMLDetailsElement && existing.open;
    existing.replaceChildren(...replacement.childNodes);
    if (existing instanceof HTMLDetailsElement) existing.open = open;
    if (identity) {
      displaced = [...existing.querySelectorAll<HTMLElement>("button, a, summary, [tabindex]")].find(element =>
        (!identity.record || element.closest<HTMLElement>("[data-unit-row-form]")?.dataset.unitRowForm === identity.record)
        && element.tagName === identity.tag && (identity.data.length
          ? identity.data.every(([name, value]) => element.getAttribute(name) === value)
          : element.textContent === identity.text)) ?? form.querySelector<HTMLElement>('[role="status"]');
    }
  }
  // Keep editable values and input nodes; only their returned bounds/context change.
  const grid = form.querySelector<HTMLElement>(".unit-call-minimum-grid");
  const nextGrid = fresh.content.querySelector<HTMLElement>(".unit-call-minimum-grid");
  if (grid && nextGrid) {
    const nextInputs = new Map([...nextGrid.querySelectorAll<HTMLInputElement>('[data-unit-call-minimum]')]
      .map(input => [input.dataset.unitCallMinimum, input]));
    for (const input of grid.querySelectorAll<HTMLInputElement>('[data-unit-call-minimum]')) {
      const next = nextInputs.get(input.dataset.unitCallMinimum);
      const row = input.closest<HTMLElement>(".unit-call-minimum-row");
      if (!next) {
        input.setCustomValidity("This call level is no longer returned for this unit. Close and reopen the unit to review current rules before saving.");
        let notice = row?.querySelector<HTMLElement>('[data-unit-call-unavailable]');
        if (!notice && row) {
          notice = document.createElement("small");
          notice.dataset.unitCallUnavailable = "";
          notice.setAttribute("role", "status");
          row.append(notice);
        }
        if (notice) notice.textContent = "This call level is no longer returned. Your draft is retained; reopen the unit before saving.";
        continue;
      }
      input.setCustomValidity("");
      row?.querySelector('[data-unit-call-unavailable]')?.remove();
      input.max = next.max;
      const count = row?.querySelector("span > small");
      const nextCount = next.closest(".unit-call-minimum-row")?.querySelector("span > small");
      if (count && nextCount) count.textContent = nextCount.textContent;
      nextInputs.delete(input.dataset.unitCallMinimum);
    }
    for (const next of nextInputs.values()) {
      grid.querySelector(".unit-call-minimum-empty")?.remove();
      const row = next.closest(".unit-call-minimum-row");
      if (row) grid.append(row);
    }
  }
  if (displaced && !displaced.matches(":disabled") && displaced.getClientRects().length) {
    if (displaced.matches('[data-unit-settings-recovery] > [role="status"]')) displaced.tabIndex = -1;
    displaced.focus({preventScroll: true});
  }
}

function openUnitModal(unitId: string, focusAssignmentId?: string) {
  document.querySelector("#unit-management-modal")?.remove();
  const unit = units.find((item) => item.id === unitId);
  if (!unit || !viewRoot) return;
  unitModalUnitId = unitId;
  unitModalSpecialPostingType = null;
  unitEditingAssignmentId = null;
  viewRoot.insertAdjacentHTML("beforeend", renderUnitModal(unit));
  if (focusAssignmentId) {
    window.setTimeout(() => scrollUnitAssignmentIntoView(focusAssignmentId), 80);
  }
}

function renderSpecialPostingModal(postingType: string): string {
  if (!unitManagement) return "";
  const label = specialUnitPostingLabel(postingType);
  const assignments = specialUnitAssignmentsFor(postingType);
  return `
    <div class="modal-backdrop" id="unit-management-modal">
      <section class="person-modal unit-modal" role="dialog" aria-modal="true" aria-labelledby="unit-modal-title">
        <header class="person-modal-header">
          <div>
            <h3 id="unit-modal-title">${escapeHtml(label)}</h3>
            <p>${escapeHtml(unitManagement.month)} special assignment workspace</p>
          </div>
          <div class="unit-modal-header-actions">
            <button class="modal-close" data-close-unit-modal aria-label="Close">x</button>
          </div>
        </header>
        <div class="person-modal-body unit-modal-body">
          <div class="audit-chip-row">
            <span><strong>${assignments.length}</strong> assigned</span>
            <span><strong>0</strong> unit load</span>
            <span><strong>${escapeHtml(callLevelLabel(postingType))}</strong> posting type</span>
          </div>
          ${renderSpecialPostingIssueDetails(postingType)}
          <h4>Assigned Members</h4>
          <div class="unit-editor-list">${renderSpecialPostingAssignmentEditors(postingType)}</div>
          <button type="button" class="primary" data-add-operational-record="units" data-initial-posting="${escapeHtml(postingType)}">Add member posting</button>
        </div>
      </section>
    </div>
  `;
}

function openSpecialPostingModal(postingType: string, focusAssignmentId?: string) {
  document.querySelector("#unit-management-modal")?.remove();
  if (!SPECIAL_UNIT_POSTING_KEYS.has(postingType) || !viewRoot) return;
  unitModalUnitId = null;
  unitModalSpecialPostingType = postingType;
  unitEditingAssignmentId = null;
  viewRoot.insertAdjacentHTML("beforeend", renderSpecialPostingModal(postingType));
  if (focusAssignmentId) {
    window.setTimeout(() => scrollUnitAssignmentIntoView(focusAssignmentId), 80);
  }
}

function closeUnitModal() {
  unitModalUnitId = null;
  unitModalSpecialPostingType = null;
  unitEditingAssignmentId = null;
  document.querySelector("#unit-management-modal")?.remove();
}

function unitFormValue(form: HTMLFormElement, selector: string): string {
  return form.querySelector<HTMLInputElement | HTMLSelectElement>(selector)?.value ?? "";
}

function unitAssignmentPayloadFromForm(form: HTMLFormElement) {
  return {
    person_id: unitFormValue(form, "[name='person_id']") || unitFormValue(form, "#unit-person"),
    unit_id: unitFormValue(form, "[name='unit_id']") || unitFormValue(form, "#unit-select"),
    posting_type: unitFormValue(form, "[name='posting_type']") || unitFormValue(form, "#unit-posting-type"),
    starts_on: unitFormValue(form, "[name='starts_on']") || unitFormValue(form, "#unit-start"),
    ends_on: unitFormValue(form, "[name='ends_on']") || unitFormValue(form, "#unit-end"),
    notes: unitFormValue(form, "[name='notes']") || unitFormValue(form, "#unit-notes"),
  };
}

async function renderUnitManagement(forceReload = false) {
  const current = renderTicket();
  setHeader("Unit Management", "Monthly unit postings");
  if (!viewRoot) return;
  const hasWarmCache = Boolean(unitManagement && unitManagement.month === unitMonth && viewRoot.querySelector('[data-unit-board-search]'));
  if (!hasWarmCache) {
    viewRoot.innerHTML = pageSkeleton("unit management");
  } else if (forceReload) {
    const notice = viewRoot.querySelector<HTMLElement>('[data-unit-freshness]');
    if (notice) notice.textContent = "Refreshing unit postings… Previously loaded data remains visible until the refresh completes.";
  }
  try {
    await loadUnitManagementData(forceReload);
  } catch (error) {
    if (!current()) return;
    if (!unitManagement || unitManagement.month !== unitMonth) {
      viewRoot.innerHTML = emptyState({ title: "Unit Management could not load", body: "Check the connection and try again.", tone: "danger", actionHtml: `<button class="primary" type="button" data-view-shortcut="units">Try again</button>` });
      return;
    }
    unitManagementRefreshError = error instanceof Error ? error.message : "Unit postings could not refresh.";
  }
  if (!unitManagement) return;
  const errors = unitManagement.validation_issues.filter((issue) => issue.severity === "error").length;
  const warnings = unitManagement.validation_issues.filter((issue) => issue.severity === "warning").length;
  const leaveDays = unitManagement.unit_summaries.reduce((sum, item) => sum + item.leave_days, 0);
  const monthName = formatMonth(unitManagement.month);
  pruneAdminSelection("posting", unitAssignments.map((assignment) => assignment.id));
  const callout = unitManagementReadbackCallout(errors, monthName);
  if (!current()) return;
  const focusedFilter = document.activeElement instanceof HTMLElement && viewRoot.contains(document.activeElement)
    ? document.activeElement.closest<HTMLElement>('input[data-unit-board-search], select[data-unit-board-campus], [data-unit-board-reset]') : null;
  const filterFocusSelector = focusedFilter?.matches('input[data-unit-board-search]') ? 'input[data-unit-board-search]'
    : focusedFilter?.matches('select[data-unit-board-campus]') ? 'select[data-unit-board-campus]'
    : focusedFilter ? '[data-unit-board-reset]' : null;
  const filterSelection = focusedFilter instanceof HTMLInputElement ? [focusedFilter.selectionStart, focusedFilter.selectionEnd] : null;
  viewRoot.innerHTML = `
    <div data-unit-readback-callout>${callout}</div>
    <section class="page-toolbar" aria-label="Unit actions">
      <p class="page-toolbar__context"><strong>${monthName}</strong> · ${unitAssignments.length} postings across ${unitManagement.units.length} units</p>
      <div class="page-toolbar__actions">
        <button type="button" class="primary" data-add-operational-record="units">Add posting</button>
        <button type="button" class="icon-button" data-open-normalized-import="units">Import unitwise CSV</button>
        <button type="button" class="icon-button" data-refresh-unit-board>Refresh postings</button>
        ${isAdminUser() ? '<button type="button" class="icon-button" data-add-department-unit>Add unit</button>' : ""}
        <details class="row-menu">
          <summary class="icon-button" aria-label="More unit tools">More</summary>
          <div class="row-menu__list" role="menu">
            ${isAdminUser() ? `<button type="button" role="menuitem" data-add-department-unit>Add unit</button><button type="button" role="menuitem" data-manage-department-units>Manage units</button><button type="button" role="menuitem" data-manage-reference-catalog>Labels and mappings</button>` : ""}
            <a role="menuitem" href="/templates/unitwise-assignments.csv" download>Download CSV template</a>
            <a role="menuitem" href="/templates/unitwise-assignments-example.csv" download>Download example CSV</a>
            ${isAdminUser() ? `<button type="button" role="menuitem" class="row-menu__danger" data-delete-month="posting">Delete all postings for ${escapeHtml(monthName)}…</button>` : ""}
          </div>
        </details>
      </div>
    </section>
    <section class="panel unit-freshness ${unitManagementRefreshError ? "is-stale" : ""}" data-unit-freshness role="${unitManagementRefreshError ? "alert" : "status"}">
      ${unitManagementRefreshError ? `<strong>Refresh failed — showing previously loaded ${escapeHtml(monthName)} data.</strong><p>${escapeHtml(unitManagementRefreshError)}</p><p>These values may be out of date. Use Refresh postings to try again.</p>` : ""}
      <span>${unitManagementConfirmedAt ? `Last confirmed by a successful load: ${escapeHtml(new Date(unitManagementConfirmedAt).toLocaleString())}.` : "The last confirmed load time is unavailable."}</span>
    </section>
    <section class="summary-grid four-col board-metrics">
      ${metricCard(unitAssignments.length, "Postings", "Member postings to units and special cards for this month.")}
      ${metricCard(unitManagement.units.length, "Active units")}
      ${metricCard(leaveDays, "Unit leave person-dates", STAT_HELP["Unit leave person-dates"])}
      ${metricCard(errors + warnings, "Setup issues", `${errors} errors and ${warnings} warnings found in this month's postings.`, errors ? "is-alert" : warnings ? "is-warn" : "is-good")}
    </section>
    ${renderUnitLeaveOverview(unitManagement.unit_summaries)}
    ${renderUnitValidationIssues()}
    <section class="panel unit-board-filters" aria-label="Find unit postings">
      <div class="unit-board-filters__controls">
        <label>Find a unit or member<input type="search" data-unit-board-search value="${escapeHtml(unitBoardSearch)}" placeholder="Unit, campus or member name"></label>
        <label>Campus<select data-unit-board-campus><option value="">All campuses and special postings</option>${[...new Set(unitManagement.units.map(unit => unit.campus).filter((campus): campus is string => Boolean(campus)))].sort().map(campus => `<option value="${escapeHtml(`campus:${campus}`)}" ${unitBoardCampus === `campus:${campus}` ? "selected" : ""}>${escapeHtml(campus)}</option>`).join("")}<option value="unspecified" ${unitBoardCampus === "unspecified" ? "selected" : ""}>Campus not specified</option><option value="special" ${unitBoardCampus === "special" ? "selected" : ""}>Special postings</option></select></label>
        <button type="button" data-unit-board-reset>Clear unit filters</button>
      </div>
      <p data-unit-board-count role="status"></p>
      <p class="unit-board-context">Filters show matching unit groups and their postings. Monthly totals and setup issues remain complete. Posting dates below distinguish current, upcoming and past assignments.</p>
    </section>
    <section class="unit-card-grid" aria-label="Units">${renderUnitAssignmentsByUnit()}</section>
    <section class="panel" data-unit-board-empty hidden><h3>No matching unit groups</h3><p>Try another unit, campus or member name.</p></section>
    <section class="panel table-panel hide-mobile" aria-labelledby="unit-postings-title">
      <div class="table-caption"><h3 id="unit-postings-title">All postings</h3><span class="table-caption__count">${unitAssignments.length} this month</span>${adminDeleteSelectedButton("posting")}</div>
      <table aria-labelledby="unit-postings-title">
        <thead><tr>${isAdminUser() ? `<th scope="col" class="admin-select-cell"><span class="visually-hidden">Select</span></th>` : ""}<th scope="col">Member</th><th scope="col">Unit</th><th scope="col">Call level</th><th scope="col">Dates</th><th scope="col">Notes</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody data-unit-posting-body></tbody>
      </table>
      <div class="unit-posting-pager" data-unit-posting-pager aria-label="Posting pages"></div>
    </section>
    ${isAdminUser() ? `<div id="unit-fallbacks-host"></div>` : ""}
    <div id="unit-history-host"></div>
  `;
  bindUnitBoardFilters(viewRoot, (search, campus) => {
    unitBoardSearch = search; unitBoardCampus = campus;
    filterUnitMemberLists(viewRoot!, search);
  }, {
    groups: unitAssignments.map(unitPostingGroup),
    page: unitBoardPostingsPage,
    pageChanged: page => { unitBoardPostingsPage = page; },
    render: indexes => renderUnitAssignmentRows(indexes.map(index => unitAssignments[index])) || `<tr><td colspan="${isAdminUser() ? 7 : 6}">${emptyState({title: unitAssignments.length ? "No postings match these filters" : "No postings this month"})}</td></tr>`,
  });
  if (filterFocusSelector) {
    const restored = viewRoot.querySelector<HTMLElement>(filterFocusSelector);
    restored?.focus({ preventScroll: true });
    if (restored instanceof HTMLInputElement && filterSelection?.[0] != null && filterSelection[1] != null)
      restored.setSelectionRange(filterSelection[0], filterSelection[1]);
  }
  void mountWorkflowImportHistory(document.getElementById("unit-history-host")!, "units", unitMonth);
  const unitFallbacksHost = document.getElementById("unit-fallbacks-host");
  if (unitFallbacksHost) void renderUnitFallbacks(unitFallbacksHost);
  if (unitModalSpecialPostingType) {
    openSpecialPostingModal(unitModalSpecialPostingType);
  } else if (unitModalUnitId) {
    openUnitModal(unitModalUnitId);
  }
}

async function renderMembers() {
  const current = renderTicket();
  setHeader("Members", "Department members");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("members");
  try {
    if (isAdminUser()) {
      const results = await Promise.all([
        getMembers(),
        getInvalidMembers(),
        getMemberAudit(),
      ]);
      if (!current()) return;
      [members, invalidMembers, memberAudit] = results;
    } else {
      const result = await getMembers();
      if (!current()) return;
      members = result;
      invalidMembers = { count: 0, people: [] };
      memberAudit = null;
    }
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load members", "error");
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Members unavailable</h3><p>Unable to load department members.</p></section>`;
    return;
  }
  if (!current()) return;
  renderMembersView();
}

function syncMemberCreateControls() {
  const panel = viewRoot?.querySelector<HTMLDetailsElement>('#member-add-panel');
  if (!panel) return;
  const pending = memberCreatePending;
  panel.querySelector('form')?.setAttribute('aria-busy', String(Boolean(pending)));
  const submit = panel.querySelector<HTMLButtonElement>('#create-member');
  if (submit) {
    submit.disabled = Boolean(pending);
    const text = pending ? 'Creating…' : 'Add member';
    if (submit.textContent !== text) submit.textContent = text;
  }
  const status = panel.querySelector<HTMLElement>('#member-create-status');
  if (status) {
    const text = pending ? `Creating “${pending.name}”. Changes typed now remain unsaved.` : '';
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !pending;
  }
  const summary = panel.querySelector('summary');
  const label = panel.open ? 'Hide member form' : 'Add member';
  const state = pending ? 'Creating' : memberAddDraft ? 'Draft' : '';
  if (summary && summary.textContent?.trim() !== `${label}${state ? ` ${state}` : ''}`) {
    summary.textContent = label;
    if (state) {
      const marker = document.createElement('span');
      marker.className = 'member-add-draft'; marker.textContent = state;
      summary.append(document.createTextNode(' '), marker);
    }
  }
}

let memberPageTab: "list" | "import" | "history" = "list";

let memberSearchShortcut = false;

function renderMembersView() {
  if (!viewRoot) return;
  if (!memberSearchShortcut) {
    memberSearchShortcut = true;
    // "/" focuses member search while the Members page is showing.
    document.addEventListener("keydown", (event) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable], dialog")) return;
      const search = document.querySelector<HTMLInputElement>(".members-page #member-search");
      if (!search) return;
      event.preventDefault();
      search.focus();
    });
    // The filters popover closes on an outside click or Escape.
    document.addEventListener("click", (event) => {
      const panel = document.querySelector<HTMLDetailsElement>(".members-page #member-filter-panel");
      if (panel?.open && !panel.contains(event.target as Node)) panel.open = false;
    });
    document.addEventListener("keydown", (event) => {
      const panel = document.querySelector<HTMLDetailsElement>(".members-page #member-filter-panel");
      if (event.key === "Escape" && panel?.open && panel.contains(document.activeElement)) {
        panel.open = false;
        panel.querySelector("summary")?.focus();
      }
    });
  }
  const existingAddPanel = viewRoot.querySelector<HTMLDetailsElement>('#member-add-panel');
  if (existingAddPanel) memberAddPanelOpen = existingAddPanel.open;
  const existingName = viewRoot.querySelector<HTMLInputElement>('#new-member-name');
  if (existingName) memberAddDraft = existingName.value;
  memberAddPanelOpen ??= !window.matchMedia('(max-width: 768px)').matches;
  const existingFilterPanel = viewRoot.querySelector<HTMLDetailsElement>('#member-filter-panel');
  if (existingFilterPanel) memberFilterPanelOpen = existingFilterPanel.open;
  // Decide the initial presentation at first use, then respect the operator's
  // native disclosure choice across rerenders, routes and viewport changes.
  // Filters open as a popover; start closed so the roster leads the page.
  memberFilterPanelOpen ??= false;
  const rows = filteredMembers();
  pruneAdminSelection("member", rows.map((m) => m.id));
  const statusCount = (status: string) => members.filter((member) => member.active_status === status).length;
  const callLevelOrder: [string, string][] = [
    ["1ST_CALL", "1st"],
    ["2ND_CALL", "2nd"],
    ["3RD_CALL", "3rd"],
    ["CO_4TH_CALL", "Co-4th"],
    ["4TH_CALL", "4th"],
    ["5TH_CALL", "5th"],
  ];
  const callLevelCounts = callLevelOrder.map(([key, label]) => ({
    key,
    label,
    count: members.filter((m) => normalizeCallLevel(m.effective_call_level ?? m.call_level) === key).length,
  }));
  const unassignedCount = members.filter((m) => !(m.effective_call_level ?? m.call_level)).length;
  const statusFilters: [typeof memberStatusFilter, string, number][] = [
    ["active", "Active", statusCount("active")],
    ["all", "All", members.length],
    ["historical", "Historical", statusCount("historical")],
    ["archived", "Archived", statusCount("archived")],
    ["inactive", "Inactive", statusCount("inactive")],
  ];
  const quality = isAdminUser() && memberAudit
    ? ([
        ["invalid", memberAudit.invalid_members, "invalid names"],
        ["duplicates", memberAudit.duplicate_groups, "possible duplicates"],
        ["calls", memberAudit.missing_call_levels, "without a call level"],
        ["positions", memberAudit.missing_designations, "without a position"],
      ] as [string, number, string][]).filter(([, count]) => count > 0)
    : [];
  const qualityStrip = quality.length
    ? `<div class="member-quality" role="group" aria-label="Data quality">
        <span class="member-quality__label">Data quality</span>
        ${quality.map(([key, count, label]) => `<button type="button" class="quality-link" data-member-quality="${key}"><strong>${count}</strong> ${escapeHtml(label)}</button>`).join("")}
      </div>`
    : isAdminUser() && memberAudit
      ? `<div class="member-quality is-clean">${badge("Data quality: no issues", "success")}</div>`
      : "";
  const adminActions = isAdminUser() && memberAudit
    ? `
      <div class="member-actions">
        <details class="member-add-disclosure" id="member-add-panel" ${memberAddPanelOpen ? 'open' : ''}>
        <summary class="icon-button">${memberAddPanelOpen ? 'Hide member form' : 'Add member'}${memberAddDraft ? '<span class="member-add-draft">Draft</span>' : ''}</summary>
        <form class="member-add" id="create-member-form">
          <label for="new-member-name" class="visually-hidden">New member name</label>
          <input id="new-member-name" value="${escapeHtml(memberAddDraft)}" placeholder="Add a member by full name" autocomplete="off" />
          <button class="icon-button" type="submit" id="create-member">Add member</button>
        </form>
        <p id="member-create-status" class="member-create-status" role="status" hidden></p>
        </details>
        <button class="primary" type="button" id="import-member-csv">Import CSV</button>
        <details class="row-menu member-more">
          <summary class="icon-button" aria-label="More member tools">More</summary>
          <div class="row-menu__list" role="menu">
            <a role="menuitem" href="/templates/department-members.csv" download>Download CSV template</a>
            <a role="menuitem" href="/templates/department-members-example.csv" download>Download example CSV</a>
            <button type="button" role="menuitem" id="cleanup-members">Clean invalid names</button>
            <button type="button" role="menuitem" id="prefill-call-levels">Prefill call levels</button>
            <button type="button" role="menuitem" id="reconcile-roster">Reconcile trusted roster</button>
            <button type="button" role="menuitem" id="review-duplicates">Review possible duplicates</button>
            <button type="button" role="menuitem" class="row-menu__danger" id="archive-all-members">Clear all members…</button>
          </div>
        </details>
      </div>`
    : "";

  const notActive = statusCount("historical") + statusCount("archived") + statusCount("inactive");
  const maxCall = Math.max(1, ...callLevelCounts.map(({ count }) => count), unassignedCount);
  const pageTab = isAdminUser() ? memberPageTab : "list";
  viewRoot.innerHTML = `
    <div class="members-page" data-member-page="${pageTab}">
    <section class="member-summary" aria-label="Member summary">
      <article class="member-stat member-stat--primary">
        <span class="member-stat__label">Active members</span>
        <strong class="member-stat__value">${statusCount("active")}</strong>
        <span class="member-stat__note">of ${members.length} people on the roster</span>
      </article>
      <article class="member-stat member-stat--calls">
        <span class="member-stat__label">Call-level mix <span class="member-stat__hint">Select a level to filter</span></span>
        <div class="call-level-chip-row" role="group" aria-label="Call level counts; select one to filter">
          ${callLevelCounts.map(({ key, label, count }) => `
            <button type="button" class="call-chip ${memberCallLevelFilter === callLevelLabel(key) ? "selected" : ""}" data-call-chip="${callLevelLabel(key)}" data-call="${key}" aria-pressed="${memberCallLevelFilter === callLevelLabel(key)}" style="--share:${(count / maxCall).toFixed(3)}">
              <span class="call-chip-label">${label}</span>
              <strong class="call-chip-count">${count}</strong>
            </button>`).join("")}
          <span class="call-chip unassigned-chip" style="--share:${(unassignedCount / maxCall).toFixed(3)}" title="Members without a call level">
            <span class="call-chip-label">None</span>
            <strong class="call-chip-count">${unassignedCount}</strong>
          </span>
        </div>
      </article>
      <article class="member-stat member-stat--quality">
        <span class="member-stat__label">Data quality</span>
        ${qualityStrip || `<span class="member-stat__note">Visible to administrators</span>`}
      </article>
      <article class="member-stat">
        <span class="member-stat__label">Not active</span>
        <strong class="member-stat__value">${notActive}</strong>
        <span class="member-stat__note">${statusCount("historical")} historical · ${statusCount("archived")} archived · ${statusCount("inactive")} inactive</span>
      </article>
    </section>
    <section class="panel member-hub">
      <div class="member-hub__head">
        <div>
          <h3>Roster</h3>
          <p>Search by name, alias, position or call level. Select a name to open the full profile.</p>
        </div>
        ${adminActions}
      </div>
      <div class="member-filters">
        <div class="member-search-row">
          <label for="member-search" class="visually-hidden">Search members</label>
          <span class="member-search-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></span>
          <input id="member-search" type="search" class="member-search-input" placeholder="Search name, alias, position or call level" value="${escapeHtml(memberSearch)}" />
          <kbd class="member-search-key" aria-hidden="true">/</kbd>
        </div>
        <div class="segmented-filter" role="group" aria-label="Filter by status">
          ${statusFilters.map(([value, label, count]) => `<button type="button" class="status-toggle ${memberStatusFilter === value ? "active" : ""}" data-member-status="${value}" aria-pressed="${memberStatusFilter === value}">${label} <span class="count">${count}</span></button>`).join("")}
        </div>
        <details id="member-filter-panel" class="member-filter-panel" ${memberFilterPanelOpen ? 'open' : ''}>
          <summary>Filters &amp; sort <span>${Number(memberPositionFilter !== 'all') + Number(memberCallLevelFilter !== 'all')} applied</span></summary>
          <div class="member-filters__fields">
          <label for="member-position-filter">Position<select id="member-position-filter">${renderPositionOptions()}</select></label>
          <label for="member-call-filter">Call level<select id="member-call-filter">${renderCallLevelFilterOptions()}</select></label>
          <label class="member-sort-control" for="member-sort">Sort members
            <select id="member-sort">${[["name:asc", "Name: A to Z"], ["name:desc", "Name: Z to A"], ["call_level:asc", "Call level: A to Z"], ["call_level:desc", "Call level: Z to A"], ["status:asc", "Status: A to Z"], ["status:desc", "Status: Z to A"]].map(([value, label]) => `<option value="${value}" ${value === `${memberSort}:${memberSortDirection}` ? "selected" : ""}>${label}</option>`).join("")}</select>
          </label>
          </div>
        </details>
        <button type="button" class="quiet-button" id="clear-member-filters">Clear filters</button>
      </div>
      <div id="member-active-filters" class="member-active-filters" role="group" aria-label="Applied member filters">${renderMemberFilterSummary()}</div>
    </section>
    ${isAdminUser() ? `<nav class="member-section-nav" aria-label="Member management sections">
      <a class="quiet-button" href="#member-list" ${pageTab === "list" ? 'aria-current="page"' : ""}>Members <span class="count">${members.length}</span></a><a class="quiet-button" href="#member-import-host" ${pageTab === "import" ? 'aria-current="page"' : ""}>Workbook import</a>
      <a class="quiet-button" href="#member-history-host" ${pageTab === "history" ? 'aria-current="page"' : ""}>Import history</a></nav>` : ""}
    <section class="panel table-panel" id="member-list" aria-labelledby="member-list-title">
      <div class="table-caption">
        <h3 id="member-list-title">Members</h3>
        <span class="table-caption__count"><strong id="visible-member-count">${rows.length}</strong> shown</span>
        ${adminDeleteSelectedButton("member")}
      </div>
      <table class="member-table" aria-labelledby="member-list-title" data-page-size="20">
        <colgroup>
          ${isAdminUser() ? `<col class="admin-select-col" />` : ""}
          <col class="member-col-name" />
          <col class="member-col-position" />
          <col class="member-col-call" />
          <col class="member-col-status" />
          <col class="member-col-action" />
        </colgroup>
        <thead>
          <tr>
            ${isAdminUser() ? `<th scope="col" class="admin-select-cell"><span class="visually-hidden">Select</span></th>` : ""}
            <th scope="col" ${ariaSort("name")}><button class="table-sort" id="member-sort-name" data-member-sort="name">Member${sortIndicator("name")}</button></th>
            <th scope="col" class="member-position-head">Position</th>
            <th scope="col" ${ariaSort("call_level")}><button class="table-sort" id="member-sort-call_level" data-member-sort="call_level">Call level${sortIndicator("call_level")}</button></th>
            <th scope="col" ${ariaSort("status")}><button class="table-sort" id="member-sort-status" data-member-sort="status">Status${sortIndicator("status")}</button></th>
            <th scope="col"><span class="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody id="member-table-body">${renderMemberRows(rows) || `<tr><td colspan="${isAdminUser() ? 6 : 5}">${emptyState({ title: "No members match these filters", body: "Clear the filters or search for another name." })}</td></tr>`}</tbody>
      </table>
    </section>
    <section class="member-card-list" id="member-card-list" aria-label="Members">
      ${renderMemberCards(rows) || emptyState({ title: "No members match these filters" })}
    </section>
    <details class="panel disclosure-panel member-position-mix">
      <summary>Position mix</summary>
      <div class="category-grid">${renderPositionBreakdown()}</div>
    </details>
    ${isAdminUser() ? '<div id="member-import-host"></div><div id="member-history-host"></div>' : ""}
    </div>
  `;
  const filterPanel = viewRoot.querySelector<HTMLDetailsElement>('#member-filter-panel');
  filterPanel?.addEventListener('toggle', () => {
    if (filterPanel.isConnected) memberFilterPanelOpen = filterPanel.open;
  });
  const addPanel = viewRoot.querySelector<HTMLDetailsElement>('#member-add-panel');
  addPanel?.addEventListener('toggle', () => {
    if (addPanel.isConnected) {
      memberAddPanelOpen = addPanel.open;
      syncMemberCreateControls();
    }
  });
  syncMemberCreateControls();
  const importHost = document.getElementById("member-import-host");
  if (importHost) mountMemberImport(importHost, renderMembers);
  const historyHost = document.getElementById("member-history-host");
  if (historyHost) void mountMemberImportHistory(historyHost);
}

function parseCsv(value: string): string[] {
  return value.split(",").map((item) => item.trim()).filter(Boolean);
}

function renderSingleCallLevelOptions(selected = ""): string {
  const normalized = normalizeCallLevel(selected);
  return `<option value="">Select call</option>${DUTY_CALL_LEVELS.map((level) => `
    <option value="${level.key}" ${normalized === level.key ? "selected" : ""}>${level.label}</option>
  `).join("")}`;
}

function filterEligibilityGroups(query: string) {
  const normalized = query.trim().toLowerCase();
  const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-eligibility-group-row]"));
  let visible = 0;
  for (const row of rows) {
    const matches = !normalized || (row.dataset.eligibilityGroupSearch ?? "").toLowerCase().includes(normalized);
    row.hidden = !matches;
    row.style.display = matches ? "" : "none";
    if (matches) visible += 1;
  }
  const count = document.querySelector<HTMLElement>("#eligibility-group-visible-count");
  if (count) count.textContent = String(visible);
  const empty = document.querySelector<HTMLElement>("#eligibility-group-search-empty");
  if (empty) empty.hidden = visible > 0 || rows.length === 0;
}

function renderSavedClusterMemberships(cluster: CallCluster | null): string {
  if (!cluster) return "";
  if (!Array.isArray(cluster.members)) return `<p class="panel-note" data-cluster-membership-dates-unavailable>Saved membership dates were not returned. Reload this group to try again.</p>`;
  if (!cluster.members.length) return `<p class="panel-note" data-cluster-membership-dates-empty>No saved membership records were returned for this group.</p>`;
  const date = (value: string | null, end: boolean): string => {
    if (value === null && end) return "No end date reported";
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "Date unavailable";
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) return "Date unavailable";
    return `<time datetime="${escapeHtml(value)}">${escapeHtml(value)}</time>`;
  };
  return `<details class="cluster-saved-memberships" data-cluster-saved-memberships><summary>Saved membership dates (${cluster.members.length} records)</summary><p class="panel-note">Dates below are the saved records returned for this group. They do not confirm eligibility for a particular duty. Editing the selection or date below changes the draft only.</p><ul>${cluster.members.map((member) => `<li data-cluster-membership-record="${escapeHtml(member.id)}"><strong>${escapeHtml(member.canonical_name || "Member name unavailable")}</strong><span> · ${escapeHtml(callLevelLabel(member.call_level ?? ""))}</span><p>From ${date(member.effective_from, false)} · Until ${date(member.effective_to, true)}</p></li>`).join("")}</ul></details>`;
}

function filterClusterMembers(query: string) {
  const normalizedQuery = query.trim().toLowerCase();
  const rows = Array.from(document.querySelectorAll<HTMLElement>("[data-cluster-member-row]"));
  let visibleCount = 0;
  rows.forEach((row) => {
    const haystack = (row.dataset.clusterMemberSearch ?? "").toLowerCase();
    const matches = !normalizedQuery || haystack.includes(normalizedQuery);
    row.hidden = !matches;
    row.style.display = matches ? "" : "none";
    if (matches) visibleCount += 1;
  });
  const count = document.querySelector<HTMLElement>("#cluster-member-visible-count");
  if (count) count.textContent = String(visibleCount);
  const empty = document.querySelector<HTMLElement>("#cluster-member-search-empty");
  if (empty) empty.hidden = visibleCount > 0;
}

async function renderRotaRules() {
  const current = renderTicket();
  setHeader("Rota Rules", "Who can do each duty");
  if (!viewRoot) return;
  if (!isAdminUser()) {
    await renderOverview();
    return;
  }
  if (!current()) return;
  await renderRotaRulesPage(viewRoot, {
    onNavigate: (view) => navigateToView(view),
    isCurrent: () => current() && activeView === "rota-rules",
    canEditLimits: currentUser?.role === "superadmin",
  });
}

/** Limits (superadmin only): docs/limits_callevel_fairness_contract.md §4. */
async function renderLimits() {
  const current = renderTicket();
  setHeader("Limits", "Hard limits, rest, unit cover and equal duties");
  if (!viewRoot) return;
  if (currentUser?.role !== "superadmin") {
    await renderOverview();
    return;
  }
  await renderLimitsPage(viewRoot, {
    month: rotaPublishMonth,
    onNavigate: (view) => navigateToView(view),
    isCurrent: () => current() && activeView === "limits",
  });
}

function lockCallClusterForms() {
  const controls = Array.from(viewRoot?.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
    '#call-cluster-form input, #call-cluster-form select, #call-cluster-form button, #call-cluster-members-form input, #call-cluster-members-form button',
  ) ?? []).map((control) => ({ control, disabled: control.disabled }));
  controls.forEach(({ control }) => { control.disabled = true; });
  return () => controls.forEach(({ control, disabled }) => { if (control.isConnected) control.disabled = disabled; });
}

async function renderCallClusters(createNew = false, savedMessage = "", requestedId?: string) {
  const current = renderTicket();
  setHeader("Eligibility Groups", "Create smaller duty pools inside a call level");
  if (!viewRoot) return;
  if (!isAdminUser()) {
    await renderOverview();
    return;
  }
  if (!current()) return;
  viewRoot.innerHTML = pageSkeleton("eligibility groups");
  try {
    const results = await Promise.all([
      getCallClusters(),
      getMembers(),
    ]);
    if (!current()) return;
    [callClusters, members] = results;
    let selected: CallCluster | null;
    if (createNew) {
      selected = null;
    } else if (requestedId || activeCallCluster?.id) {
      selected = await getCallClusterMembers(requestedId || activeCallCluster!.id);
    } else {
      selected = callClusters[0]?.id ? await getCallClusterMembers(callClusters[0].id) : null;
    }
    if (!current()) return;
    activeCallCluster = selected;
  } catch (error) {
    if (!current()) return;
    showToast(error instanceof Error ? error.message : "Failed to load eligibility groups", "error");
    viewRoot.innerHTML = `<section class="panel" role="alert"><h3>${savedMessage ? "Saved; latest group details unavailable" : "Eligibility groups unavailable"}</h3><p>${savedMessage ? `${escapeHtml(savedMessage)} The latest details could not be loaded. Retry only reloads the saved data.` : "Unable to load group setup. Check the connection and try again."}</p><button class="primary" type="button" data-call-clusters-retry data-create-new="${createNew}" data-saved-message="${escapeHtml(savedMessage)}" data-requested-id="${escapeHtml(requestedId ?? "")}">Try again</button></section>`;
    return;
  }

  const clusterRows = callClusters.map((cluster) => `
    <tr data-eligibility-group-row data-eligibility-group-search="${escapeHtml(`${cluster.name} ${cluster.key} ${cluster.description ?? ""} ${callLevelLabel(normalizeCallLevel(cluster.call_level))}`)}">
      <td><button class="review-text-button" type="button" data-open-call-cluster="${escapeHtml(cluster.id)}">${escapeHtml(cluster.name)}</button>${cluster.active ? "" : `<small>${badge("Inactive", "neutral")}</small>`}</td>
      <td>${escapeHtml(callLevelLabel(normalizeCallLevel(cluster.call_level)))}</td>
      <td>${cluster.member_count}</td>
      <td>${cluster.active ? `<span class="status ok">Active</span>` : `<span class="status">Inactive</span>`}</td>
    </tr>
  `).join("");
  const selectedMemberIds = new Set(activeCallCluster?.members?.map((member) => member.person_id) ?? []);
  const activeClusterCall = normalizeCallLevel(activeCallCluster?.call_level ?? "");
  const activeMembersForCluster = members.filter((member) => member.active_status === "active");
  const memberRows = members
    .filter((member) => member.active_status === "active")
    .sort((a, b) => a.canonical_name.localeCompare(b.canonical_name))
    .map((member) => {
      const memberCall = normalizeCallLevel(member.effective_call_level ?? member.call_level);
      const wrongCall = Boolean(activeCallCluster && memberCall !== activeClusterCall);
      const searchText = `${member.canonical_name} ${callLevelLabel(memberCall)} ${member.call_level ?? ""}`;
      return `
        <label class="checkbox-line cluster-member-row" data-cluster-member-row data-cluster-member-search="${escapeHtml(searchText)}">
          <input data-cluster-member="${escapeHtml(member.id)}" type="checkbox" ${selectedMemberIds.has(member.id) ? "checked" : ""} ${wrongCall ? "disabled" : ""} />
          <span><strong>${escapeHtml(member.canonical_name)}</strong><small>${escapeHtml(callLevelLabel(memberCall))}${wrongCall ? " / wrong parent call" : ""}</small></span>
        </label>
      `;
    }).join("");

  if (!current()) return;
  viewRoot.innerHTML = `
    <section class="panel action-panel">
      <div>
        <h3>Eligibility Groups</h3>
        <p>Create smaller pools inside a parent call level, such as Schell eligible, Main Shift eligible, RC Shift eligible, PB Shift eligible, or PAC seniors. Then assign those groups to duties in Rota Rules.</p>
      </div>
      <button class="icon-button" type="button" data-view-shortcut="rota-rules">Open Rota Rules</button>
    </section>
    <section class="analytics-grid">
      <form class="panel" id="call-cluster-form">
        <h3>${activeCallCluster ? "Edit Eligibility Group" : "Create Eligibility Group"}</h3>
        <input type="hidden" id="call-cluster-id" value="${escapeHtml(activeCallCluster?.id ?? "")}" />
        <div class="form-grid">
          <label>Name<input id="call-cluster-name" value="${escapeHtml(activeCallCluster?.name ?? "")}" placeholder="3rd Call - Schell Eligible" /></label>
          <label>Parent call<select id="call-cluster-level">${renderSingleCallLevelOptions(activeCallCluster?.call_level ?? "")}</select></label>
          <label>Description<input id="call-cluster-description" value="${escapeHtml(activeCallCluster?.description ?? "")}" placeholder="Who can cover this duty group" /></label>
          ${activeCallCluster ? `
            <label>System ID<span class="readonly-field">${escapeHtml(activeCallCluster.key)}</span></label>
          ` : `
            <label>System ID<span class="readonly-field">Created automatically</span></label>
          `}
        </div>
        <label class="checkbox-line"><input id="call-cluster-active" type="checkbox" ${(activeCallCluster?.active ?? true) ? "checked" : ""} /> Active</label>
        <div class="topbar-actions">
          <button class="primary" type="submit" id="save-call-cluster">${activeCallCluster ? "Save Group" : "Create Group"}</button>
          <button class="icon-button" type="button" id="new-call-cluster">New</button>
        </div>
      </form>
      <section class="panel table-panel">
        <h3>Existing Eligibility Groups</h3>
        <label class="cluster-member-search">Search eligibility groups<input type="search" id="eligibility-group-search" placeholder="Name, system ID, description or call level" autocomplete="off" aria-controls="eligibility-group-results" /></label>
        <p class="panel-note" role="status"><strong id="eligibility-group-visible-count">${callClusters.length}</strong> groups shown</p>
        <p class="empty-state" id="eligibility-group-search-empty" hidden>No eligibility groups match this search. Clear the search to show all groups.</p>
        <table id="eligibility-group-results">
          <thead><tr><th>Group</th><th>Parent call</th><th>Members</th><th>Status</th></tr></thead>
          <tbody>${clusterRows || `<tr><td colspan="4" class="empty">No eligibility groups created yet.</td></tr>`}</tbody>
        </table>
      </section>
    </section>
    <form class="panel wide" id="call-cluster-members-form">
      <div class="action-panel compact-action">
        <div>
          <h3>Group Members</h3>
          <p>${activeCallCluster ? `Editing ${escapeHtml(activeCallCluster.name)}. Only people from the parent call can be selected.` : "Create an eligibility group before adding members."}</p>
        </div>
        <label class="cluster-member-search">Search members<input id="cluster-member-search" placeholder="Type a name or call level" autocomplete="off" /></label>
        <span class="cluster-member-count"><strong id="cluster-member-visible-count">${activeMembersForCluster.length}</strong> shown</span>
        <label>Effective from<input id="cluster-effective-from" type="date" value="${new Date().toISOString().slice(0, 10)}" ${activeCallCluster ? "" : "disabled"} /></label>
        <button class="primary" type="submit" id="save-call-cluster-members" ${activeCallCluster ? "" : "disabled"}>Save Members</button>
      </div>
      ${renderSavedClusterMemberships(activeCallCluster)}
      <p class="empty-state" id="cluster-member-search-empty" hidden>No members match this search.</p>
      <div class="cluster-member-grid">${memberRows || `<p class="empty-state">No active members found.</p>`}</div>
    </form>
  `;
}

async function renderRotaSetup() {
  const current = renderTicket();
  setHeader("Rota Setup", "Step 1 · Choose the units for this month");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("rota setup");
  try {
    const result = await getRotaSetupMonth(rotaSetupMonth);
    if (!current()) return;
    rotaSetup = result;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load rota setup", "error");
    if (!current()) return;
    viewRoot.innerHTML = emptyState({ title: "Rota setup could not load", body: "Check the connection and try again.", tone: "danger", actionHtml: `<button class="primary" type="button" data-view-shortcut="rota-setup">Try again</button>` });
    return;
  }

  const included = new Set(rotaSetup.scope.units.filter((item) => item.status === "included").map((item) => item.unit_id));
  const excluded = new Set(rotaSetup.scope.units.filter((item) => item.status === "excluded").map((item) => item.unit_id));
  const includedRows = rotaSetup.unit_readiness.filter((item) => item.scope_status === "included");
  // A unit nobody is posted to cannot staff duties, whatever its stored readiness says.
  const isReady = (unit: RotaSetupMonth["unit_readiness"][number]) => unit.readiness === "ready" && unit.assigned_members > 0;
  const readyCount = includedRows.filter(isReady).length;
  const reviewCount = includedRows.length - readyCount;
  const monthName = formatMonth(rotaSetupMonth);
  const locked = rotaSetup.scope.is_locked;
  const rows = rotaSetup.unit_readiness.map((unit) => {
    const callMix = Object.entries(unit.call_level_counts).map(([key, count]) => `${escapeHtml(callLevelLabel(normalizeCallLevel(key)))} ${count}`).join(" · ") || "—";
    const scopeStatus = included.has(unit.unit_id) ? "included" : excluded.has(unit.unit_id) ? "excluded" : "unselected";
    const readiness = scopeStatus !== "included"
      ? `<span class="muted-text">Not in this month's rota</span>`
      : !unit.assigned_members
        ? reviewButton({
            title: "Resolve Unit Readiness",
            status: "Needs Review",
            summary: `Nobody is posted to ${unit.unit_name} for ${monthName}.`,
            parameters: { unit: unit.unit_name, assigned_members: unit.assigned_members },
            issues: ["Post members to this unit in Unit Management, or exclude it from this month."],
            actions: [
              { label: "Open Unit Management", kind: "open-unit", target: unit.unit_id, month: rotaSetupMonth, variant: "primary" },
            ],
          }, "No members posted", "ds-badge ds-badge--warning review-status-button")
        : unit.readiness === "ready"
          ? badge("Ready", "success")
          : reviewButton({
              title: "Resolve Unit Readiness",
              status: "Needs Review",
              summary: `${unit.unit_name} is not ready for rota generation.`,
              parameters: { unit: unit.unit_name, assigned_members: unit.assigned_members, leave_days: unit.leave_days },
              issues: unit.warnings,
              actions: [
                { label: "Open Unit Assignment", kind: "open-unit", target: unit.unit_id, month: rotaSetupMonth, variant: "primary" },
                { label: "Open Unit Management", kind: "navigate", target: "units" },
              ],
            }, "Needs review", "ds-badge ds-badge--danger review-status-button");
    return `
      <tr>
        <td><strong>${escapeHtml(unit.unit_name)}</strong>${unit.campus ? `<small>${escapeHtml(unit.campus)}</small>` : ""}</td>
        <td>
          <select data-scope-unit="${unit.unit_id}" aria-label="Include ${escapeHtml(unit.unit_name)} in ${escapeHtml(monthName)}" ${locked ? "disabled" : ""}>
            <option value="unselected" ${scopeStatus === "unselected" ? "selected" : ""}>Not selected</option>
            <option value="included" ${scopeStatus === "included" ? "selected" : ""}>Included</option>
            <option value="excluded" ${scopeStatus === "excluded" ? "selected" : ""}>Excluded</option>
          </select>
        </td>
        <td class="num">${unit.assigned_members}</td>
        <td>${callMix}</td>
        <td>${unit.people_with_leave ? `${unit.people_with_leave} people · ${unit.leave_days} active leave person-dates` : "—"}</td>
        <td>${readiness}</td>
        <td>${unit.warnings.map((warning) => `<small>${reviewButton({
          title: "Resolve Unit Readiness Warning",
          status: "Needs Review",
          summary: warning,
          parameters: { unit: unit.unit_name, month: rotaSetupMonth },
          actions: [{ label: "Open Unit Assignment", kind: "open-unit", target: unit.unit_id, month: rotaSetupMonth, variant: "primary" }],
        }, warning, "review-text-button")}</small>`).join("") || `<span class="muted-text">—</span>`}</td>
      </tr>
    `;
  }).join("");

  const callout = locked
    ? nextStep({
        tone: "success",
        title: `${monthName} scope is locked`,
        body: `${included.size} units are in this month's rota. Generate the empty rota template next.`,
        actionHtml: `<button type="button" class="primary" data-view-shortcut="rota-template">Go to Rota Template</button>`,
      })
    : !included.size
      ? nextStep({
          tone: "info",
          title: `Choose the units for ${monthName}`,
          body: "Set each unit to Included or Excluded below, or copy last month's choices, then save and lock the scope.",
        })
      : nextStep({
          tone: reviewCount ? "warning" : "info",
          title: reviewCount ? `${reviewCount} included ${reviewCount === 1 ? "unit needs" : "units need"} attention before locking` : "Lock the scope to continue",
          body: reviewCount
            ? "Open each flagged unit to post members or resolve warnings, or exclude it from this month."
            : "Tick “Lock this unit scope”, then Save scope. Generation needs a locked scope.",
        });

  if (!current()) return;
  viewRoot.innerHTML = `
    ${callout}
    <form id="rota-setup-form">
      <section class="page-toolbar" aria-label="Setup actions">
        <p class="page-toolbar__context"><strong>${escapeHtml(formatMonth(rotaSetupMonth))}</strong> · ${escapeHtml(formatDateRange(rotaSetup.rota_period.starts_on, rotaSetup.rota_period.ends_on))}</p>
        <div class="page-toolbar__actions">
          <button class="icon-button" type="button" id="clone-rota-scope" ${locked ? "disabled" : ""}>Copy last month's units</button>
          <button class="primary" type="submit" id="save-rota-setup">Save scope</button>
        </div>
      </section>
      <section class="summary-grid four-col">
        ${metricCard(included.size, "Included units")}
        ${metricCard(excluded.size, "Excluded units")}
        ${metricCard(readyCount, "Ready included", undefined, included.size && readyCount === included.size ? "is-good" : "")}
        ${metricCard(reviewCount, "Need review", undefined, reviewCount ? "is-warn" : "")}
      </section>
      <section class="panel scope-lock ${locked ? "is-locked" : ""}">
        <div class="scope-lock__status">
          <h3>Scope lock</h3>
          ${locked ? badge("Locked", "success") : badge("Not locked", "warning")}
        </div>
        <label class="checkbox-line"><input id="scope-locked" type="checkbox" ${locked ? "checked" : ""} /> Lock this unit scope before generation</label>
        <label class="scope-lock__reason">Reason <span class="muted-text">(required when unlocking)</span>
          <input id="scope-lock-reason" value="${escapeHtml(rotaSetup.scope.lock_reason ?? "")}" placeholder="For example: Unit VI added after board review" />
        </label>
        <label class="checkbox-line"><input id="scope-safety-excluded" type="checkbox" ${rotaSetup.scope.include_excluded_units_in_safety ? "checked" : ""} /> Count excluded units in safety calculations</label>
      </section>
      <section class="panel table-panel" aria-labelledby="setup-units-title">
        <div class="table-caption"><h3 id="setup-units-title">Units for ${escapeHtml(monthName)}</h3><span class="table-caption__count">${included.size} included · ${excluded.size} excluded</span></div>
        <div class="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Unit</th>
                <th scope="col">In this month</th>
                <th scope="col" class="num">Members</th>
                <th scope="col">Call mix</th>
                <th scope="col">Leave</th>
                <th scope="col">Readiness</th>
                <th scope="col">Warnings</th>
              </tr>
            </thead>
            <tbody>${rows || `<tr><td colspan="7">${emptyState({ title: "No active units", body: "Add units in Unit Management first." })}</td></tr>`}</tbody>
          </table>
        </div>
      </section>
    </form>
  `;
  // Unticking the lock re-enables scope editing in place; saving applies both changes together.
  document.querySelector<HTMLInputElement>("#scope-locked")?.addEventListener("change", (event) => {
    const lockedNow = (event.target as HTMLInputElement).checked;
    document.querySelectorAll<HTMLSelectElement | HTMLButtonElement>("[data-scope-unit], #clone-rota-scope")
      .forEach((control) => { control.disabled = lockedNow; });
  });
}

function latestTemplateDutyKeys(template: RotaTemplateMonth): Set<string> {
  const rawKeys = template.latest_run?.summary?.duty_keys;
  if (Array.isArray(rawKeys)) {
    return new Set(rawKeys.map((item) => String(item)));
  }
  return new Set(template.duty_options.filter((duty) => duty.is_mandatory).map((duty) => duty.key));
}

function dutyTemplateGroupLabel(group: string): string {
  return DUTY_TEMPLATE_GROUP_LABELS[group] ?? leaveTypeLabel(group);
}

function dutyTemplateGroupSort(group: string): number {
  const index = DUTY_TEMPLATE_GROUP_ORDER.indexOf(group);
  return index === -1 ? DUTY_TEMPLATE_GROUP_ORDER.length : index;
}

function renderTemplateDutyOptions(template: RotaTemplateMonth): string {
  const selectedKeys = latestTemplateDutyKeys(template);
  const groups = new Map<string, RotaTemplateMonth["duty_options"]>();
  template.duty_options.forEach((duty) => {
    const entries = groups.get(duty.group) ?? [];
    entries.push(duty);
    groups.set(duty.group, entries);
  });
  return Array.from(groups.entries())
    .sort(([groupA], [groupB]) => dutyTemplateGroupSort(groupA) - dutyTemplateGroupSort(groupB) || groupA.localeCompare(groupB))
    .map(([group, duties]) => {
      const selectedInGroup = duties.filter((duty) => selectedKeys.has(duty.key)).length;
      return `
        <section class="template-duty-section" data-template-duty-section="${escapeHtml(group)}">
          <header>
            <div>
              <h5>${escapeHtml(dutyTemplateGroupLabel(group))}</h5>
              <span>${selectedInGroup}/${duties.length} selected</span>
            </div>
            <div class="template-duty-section-actions">
              <button type="button" class="ghost-button compact" data-template-duty-select="${escapeHtml(group)}">All</button>
              <button type="button" class="ghost-button compact" data-template-duty-clear="${escapeHtml(group)}">Clear</button>
            </div>
          </header>
          <div class="template-duty-grid">
            ${duties.map((duty) => `
              <label class="template-duty-option">
                <input
                  type="checkbox"
                  data-template-duty="${escapeHtml(duty.key)}"
                  data-template-duty-group="${escapeHtml(group)}"
                  ${selectedKeys.has(duty.key) ? "checked" : ""}
                />
                <span>
                  <strong>${escapeHtml(duty.label)}</strong>
                  <small>${escapeHtml(dutyTemplateGroupLabel(duty.group))}${duty.is_mandatory ? " / mandatory" : ""}${duty.is_adjustable ? " / adjustable" : ""}</small>
                </span>
              </label>
            `).join("")}
          </div>
        </section>
      `;
    })
    .join("");
}

function safetyStatusLabel(status?: string): string {
  if (status === "safe") return "Safe";
  if (status === "needs_review") return "Needs Review";
  if (status === "hard_blocked") return "Hard Blocked";
  return status ? leaveTypeLabel(status) : "Not Checked";
}

function safetyStatusClass(status?: string): string {
  if (status === "safe") return "ok";
  if (status === "needs_review") return "warning";
  if (status === "hard_blocked") return "error";
  return "";
}

function templateSafetyBySlot(): Map<string, RotaSafetyMonth["slots"][number]> {
  return new Map((rotaSafety?.slots ?? []).map((slot) => [slot.slot_id, slot]));
}

function templateCandidatesBySlot(): Map<string, RotaCandidateMonth["slots"][number]> {
  return new Map((rotaCandidates?.slots ?? []).map((slot) => [slot.slot_id, slot]));
}

function upsertRotaCandidateSlot(candidateSlot: RotaCandidateMonth["slots"][number]) {
  if (!rotaTemplate) return;
  if (!rotaCandidates) {
    rotaCandidates = emptyRotaCandidates(rotaTemplate.month);
  }
  const index = rotaCandidates.slots.findIndex((slot) => slot.slot_id === candidateSlot.slot_id);
  if (index >= 0) {
    rotaCandidates.slots[index] = candidateSlot;
  } else {
    rotaCandidates.slots.push(candidateSlot);
  }
  const allCandidates = rotaCandidates.slots.flatMap((slot) => slot.candidates);
  rotaCandidates.summary = {
    slots_checked: rotaCandidates.slots.length,
    slots_with_candidates: rotaCandidates.slots.filter((slot) => slot.candidates.length > 0).length,
    eligible_candidates: allCandidates.filter((candidate) => candidate.candidate_status === "eligible").length,
    needs_review_candidates: allCandidates.filter((candidate) => candidate.candidate_status === "needs_review").length,
    blocked_candidates: allCandidates.filter((candidate) => candidate.candidate_status === "blocked").length,
  };
}

type RotaDayControlDraft = { attribute: string; slot: string; value: string; checked: boolean };
const rotaDayControlDrafts = new WeakMap<HTMLElement, { controls: Map<string, RotaDayControlDraft>; cells: Map<string, HTMLElement> }>();

function rememberRotaDayControls(modal: HTMLElement) {
  let draft = rotaDayControlDrafts.get(modal);
  if (!draft) {
    draft = { controls: new Map(), cells: new Map() };
    rotaDayControlDrafts.set(modal, draft);
  }
  modal.querySelectorAll<HTMLElement>("[data-manual-slot]").forEach(cell => draft.cells.set(cell.dataset.manualSlot!, cell));
  modal.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-assign-person], [data-assign-override], [data-assign-replace]").forEach(field => {
    const attribute = field.hasAttribute("data-assign-person") ? "data-assign-person" : field.hasAttribute("data-assign-override") ? "data-assign-override" : "data-assign-replace";
    const slot = field.getAttribute(attribute) || "";
    draft.controls.set(`${attribute}:${slot}`, { attribute, slot, value: field.value, checked: field instanceof HTMLInputElement ? field.checked : false });
  });
  return draft;
}

function restoreRotaDayControls(modal: HTMLElement) {
  const draft = rotaDayControlDrafts.get(modal);
  if (!draft) return;
  const manualCells = draft.cells;
  const controls = draft.controls.values();
  modal.querySelectorAll<HTMLElement>("[data-manual-slot]").forEach(cell => {
    const previous = manualCells.get(cell.dataset.manualSlot!);
    const select = previous?.querySelector<HTMLSelectElement>("[data-assign-person]");
    if (!previous || !select || cell.querySelector("[data-assign-person]")) return;
    const unavailable = document.createElement("p");
    unavailable.textContent = cell.textContent;
    unavailable.setAttribute("role", "status");
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "No matching members available";
    select.replaceChildren(placeholder);
    previous.querySelector('[data-candidate-availability]')?.remove();
    unavailable.dataset.candidateAvailability = "";
    previous.append(unavailable);
    cell.replaceWith(previous);
  });
  for (const control of controls) {
    const field = modal.querySelector<HTMLInputElement | HTMLSelectElement>(`[${control.attribute}="${CSS.escape(control.slot)}"]`);
    if (!field) continue;
    if (field instanceof HTMLSelectElement && control.value && ![...field.options].some(option => option.value === control.value)) {
      field.value = "";
      control.value = "";
      const notice = document.createElement("p");
      notice.setAttribute("role", "status");
      notice.textContent = "The previously selected member is not in the refreshed suggestions. Select a member again.";
      field.after(notice);
    } else field.value = control.value;
    if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = control.checked;
  }
}

function refreshRotaDayCandidateContent(modal: HTMLElement, day: string) {
  const active = document.activeElement as HTMLElement | null;
  const ownedFocus = active && modal.contains(active);
  const focusAttributes = ownedFocus ? Object.entries(active.dataset) : [];
  const selection = active instanceof HTMLInputElement && active.selectionStart !== null ? [active.selectionStart, active.selectionEnd] as const : null;
  const scrollTop = modal.querySelector(".person-modal-body")?.scrollTop ?? 0;
  rememberRotaDayControls(modal);
  const replacement = document.createElement("template");
  replacement.innerHTML = renderRotaDayModal(day);
  modal.innerHTML = replacement.content.firstElementChild!.innerHTML;
  restoreRotaDayControls(modal);
  if (ownedFocus && focusAttributes.length) {
    const selector = focusAttributes.map(([key, value]) => `[data-${key.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}="${CSS.escape(value || "")}"]`).join("");
    const target = modal.querySelector<HTMLElement>(selector) ?? modal.querySelector<HTMLElement>(`[data-rota-day-view-mode="${rotaDayModalViewMode}"]`);
    target?.focus({ preventScroll: true });
    if (target instanceof HTMLInputElement && selection) target.setSelectionRange(...selection);
  }
  const body = modal.querySelector(".person-modal-body");
  if (body) body.scrollTop = scrollTop;
}

async function ensureRotaDayCandidates(day: string) {
  const template = rotaTemplate, account = currentUser, month = rotaTemplateMonth;
  const currentContext = () => rotaTemplate === template && currentUser === account && rotaTemplateMonth === month;
  const slots = rotaDaySlots(day);
  if (!slots.length) return;
  const current = templateCandidatesBySlot();
  const missing = slots.filter((slot) => {
    const row = current.get(slot.id);
    return (!row || row.candidates.length < 10) && !loadingRotaCandidateSlots.has(slot.id);
  });
  if (!missing.length) return;
  const token = Symbol("candidate-read");
  missing.forEach((slot) => { loadingRotaCandidateSlots.add(slot.id); loadingRotaCandidateRequests.set(slot.id, token); });
  try {
    const rows = await Promise.all(missing.map((slot) => getRotaSlotCandidates(slot.id, 50)));
    if (!currentContext()) return;
    rows.forEach(upsertRotaCandidateSlot);
    const modal = document.querySelector<HTMLElement>("#rota-day-modal");
    if (modal?.dataset.rotaDayModalDay === day && rotaDaySlots(day).length) {
      refreshRotaDayCandidateContent(modal, day);
    }
  } catch (error) {
    if (!currentContext()) return;
    const modal = document.querySelector<HTMLElement>("#rota-day-modal");
    const status = modal?.dataset.rotaDayModalDay === day ? modal.querySelector<HTMLElement>("[data-rota-day-candidate-status]") : null;
    if (status) {
      const retryOwnedFocus = status.contains(document.activeElement);
      status.replaceChildren();
      const message = document.createElement("p");
      message.textContent = error instanceof Error ? error.message : "Unable to load slot suggestions";
      const retry = document.createElement("button");
      retry.type = "button";
      retry.dataset.retryRotaDayCandidates = day;
      retry.textContent = "Retry candidate suggestions";
      status.append(message, retry);
      if (retryOwnedFocus && document.activeElement === document.body) retry.focus({ preventScroll: true });
    }
  } finally {
    missing.forEach((slot) => {
      if (loadingRotaCandidateRequests.get(slot.id) !== token) return;
      loadingRotaCandidateRequests.delete(slot.id);
      loadingRotaCandidateSlots.delete(slot.id);
    });
  }
}

function emptyRotaCandidates(month: string): RotaCandidateMonth {
  return {
    month,
    summary: {
      slots_checked: 0,
      slots_with_candidates: 0,
      eligible_candidates: 0,
      needs_review_candidates: 0,
      blocked_candidates: 0,
    },
    slots: [],
  };
}

function emptyRotaSafety(template: RotaTemplateMonth): RotaSafetyMonth {
  return {
    month: template.month,
    rota_period: template.rota_period,
    scope: {
      id: template.scope.id,
      is_locked: template.scope.is_locked,
    },
    summary: {
      total_slots: 0,
      safe_slots: 0,
      needs_review_slots: 0,
      hard_blocked_slots: 0,
      status_counts: {},
    },
    slots: [],
    unit_day_safety: [],
  };
}

function returnedSafetyReasons(value: unknown): string[] {
  if (!Array.isArray(value)) return ["Rule details unavailable in this response."];
  if (!value.length) return ["No rule details returned for this duty check."];
  return Array.from(value, (reason) => typeof reason !== "string"
    ? "Unsupported rule detail returned."
    : reason.trim() ? reason : "Blank rule detail returned.");
}

function safetyUnitDayKey(unitId: unknown, day: unknown): string | null {
  if ((unitId !== null && (typeof unitId !== "string" || !unitId)) || typeof day !== "string" || !day) return null;
  return JSON.stringify([unitId, day]);
}

function unitDaySafetyReasonIndex(safety: RotaSafetyMonth): Map<string, string[]> {
  const details = new Map<string, string[]>();
  const slots = Array.isArray(safety.slots) ? safety.slots : [];
  for (const slot of slots) {
    if (!slot || typeof slot !== "object") continue;
    const key = safetyUnitDayKey(slot.unit_id, slot.duty_date);
    if (key === null) continue;
    const unit = typeof slot.unit_name === "string" && slot.unit_name.trim()
      ? slot.unit_name : slot.unit_id === null ? "Unassigned unit" : "Unit name not returned";
    const duty = typeof slot.duty_type === "string" && slot.duty_type.trim() ? slot.duty_type : "Duty not returned";
    const label = typeof slot.slot_label === "string" && slot.slot_label.trim() ? slot.slot_label : "Slot label not returned";
    const status = typeof slot.safety_status === "string" && slot.safety_status.trim()
      ? safetyStatusLabel(slot.safety_status) : "Status not returned";
    const context = `${slot.duty_date} · ${unit} · ${duty} · ${label} · ${status}`;
    const entries = returnedSafetyReasons(slot.reasons).map((reason) => `${context}: ${reason}`);
    const existing = details.get(key);
    if (existing) existing.push(...entries);
    else details.set(key, entries);
  }
  return details;
}

function renderSlotSafetyCell(safety?: RotaSafetyMonth["slots"][number]): string {
  if (!safety) {
    return `<span class="status">Not Checked</span><small>Run the safety check with the current template.</small>`;
  }
  const reasons = returnedSafetyReasons(safety.reasons);
  return `
    <div class="safety-cell">
      <span class="status ${safetyStatusClass(safety.safety_status)}">${escapeHtml(safetyStatusLabel(safety.safety_status))}</span>
      <small>${safety.available_members}/${safety.eligible_members} eligible available</small>
      <small data-slot-safety-first-reason>${escapeHtml(reasons[0])}</small>
      ${reasons.length > 1 ? `<details class="safety-rule-details"><summary class="icon-button">Show remaining ${reasons.length - 1} returned rule ${reasons.length === 2 ? "detail" : "details"}</summary><ul class="quality-list">${reasons.slice(1).map((reason) => `<li>${escapeHtml(reason)}</li>`).join("")}</ul></details>` : ""}
    </div>
  `;
}

function assignmentSourceLabel(source: string): string {
  if (source === "manual_rota_board") return "Manual assignment";
  if (source === "historical_analysis_import") return "Historical import";
  if (source === "safe_auto_fill_draft") return "Safe auto-fill";
  if (source === "exchange_approved") return "Approved exchange";
  return leaveTypeLabel(source);
}

function candidateStatusLabel(status: string): string {
  if (status === "eligible") return "Safe";
  if (status === "needs_review") return "Needs Review";
  if (status === "blocked") return "Blocked";
  return leaveTypeLabel(status);
}

function candidateStatusClass(status: string): string {
  if (status === "eligible") return "ok";
  if (status === "needs_review") return "warning";
  if (status === "blocked") return "error";
  return "";
}

function rejectedCandidateKey(slotId: string, personId: string): string {
  return `${slotId}:${personId}`;
}

function renderCandidateSuggestion(
  slot: RotaTemplateMonth["slots"][number],
  candidate: RotaCandidate,
): string {
  const key = rejectedCandidateKey(slot.id, candidate.person_id);
  if (rejectedRotaCandidates.has(key)) return "";
  const topReasons = candidate.reasons.slice(0, 3);
  const canAccept = candidate.candidate_status === "eligible" && !candidate.requires_override;
  const sameDayType = candidate.counts.same_day_type ?? 0;
  const dayTypeLabel = candidate.counts.target_is_weekend ? "weekend" : "weekday";
  return `
    <article class="candidate-card" data-candidate-card="${escapeHtml(key)}">
      <div>
        <strong>${escapeHtml(candidate.person_name)}</strong>
        <small>${escapeHtml(callLevelLabel(candidate.call_level ?? ""))} / ${sameDayType} ${dayTypeLabel} duty${sameDayType === 1 ? "" : "ies"} / priority score ${candidate.rank_score} (lower is better)</small>
      </div>
      <span class="status ${candidateStatusClass(candidate.candidate_status)}">${escapeHtml(candidateStatusLabel(candidate.candidate_status))}</span>
      <div class="candidate-reasons">
        ${topReasons.map((reason) => `<small>${escapeHtml(reason)}</small>`).join("")}
      </div>
      <div class="candidate-actions">
        <button class="icon-button" type="button" data-${canAccept ? "accept" : "select"}-candidate="${escapeHtml(key)}">${canAccept ? "Use" : "Review"}</button>
        <button class="icon-button" type="button" data-reject-candidate="${escapeHtml(key)}">Reject</button>
      </div>
    </article>
  `;
}

function renderCandidateSuggestions(
  slot: RotaTemplateMonth["slots"][number],
  candidateSlot?: RotaCandidateMonth["slots"][number],
): string {
  if (loadingRotaCandidateSlots.has(slot.id) && !candidateSlot) {
    return `<span class="empty-state compact-empty">Loading suggestions from Unit Management...</span>`;
  }
  const candidates = (candidateSlot?.candidates ?? [])
    .filter((candidate) => !rejectedRotaCandidates.has(rejectedCandidateKey(slot.id, candidate.person_id)));
  if (!candidates.length) {
    return `<span class="empty-state compact-empty">${candidateSlot ? "No eligible unit members found for this slot." : "Suggestions are still loading for this slot."}</span>`;
  }
  const safe = candidates.filter((candidate) => candidate.candidate_status === "eligible").length;
  const review = candidates.filter((candidate) => candidate.candidate_status === "needs_review").length;
  const blocked = candidates.filter((candidate) => candidate.candidate_status === "blocked").length;
  return `
    <div class="candidate-summary-line">${safe} safe / ${review} review / ${blocked} blocked. Ranked by same weekday/weekend duties first.</div>
    <div class="candidate-list">${candidates.map((candidate) => renderCandidateSuggestion(slot, candidate)).join("")}</div>
  `;
}

function candidateSuggestionSummary(
  slot: RotaTemplateMonth["slots"][number],
  candidateSlot?: RotaCandidateMonth["slots"][number],
): string {
  if (loadingRotaCandidateSlots.has(slot.id) && !candidateSlot) {
    return "Loading unit suggestions";
  }
  const candidates = (candidateSlot?.candidates ?? [])
    .filter((candidate) => !rejectedRotaCandidates.has(rejectedCandidateKey(slot.id, candidate.person_id)));
  if (!candidates.length) {
    return candidateSlot ? "No matching suggestions" : "Suggestions pending";
  }
  const safe = candidates.filter((candidate) => candidate.candidate_status === "eligible").length;
  const review = candidates.filter((candidate) => candidate.candidate_status === "needs_review").length;
  const blocked = candidates.filter((candidate) => candidate.candidate_status === "blocked").length;
  return `${safe} safe / ${review} review / ${blocked} blocked`;
}

function renderCandidateSuggestionSection(
  slot: RotaTemplateMonth["slots"][number],
  candidateSlot?: RotaCandidateMonth["slots"][number],
): string {
  const expanded = rotaSuggestionsExpanded;
  return `
    <div class="rota-slot-detail-section collapsible-section ${expanded ? "is-open" : "is-collapsed"}" data-rota-suggestion-slot="${escapeHtml(slot.id)}">
      <div class="collapsible-section-header">
        <div>
          <h5>Suggested members</h5>
          <small>${escapeHtml(candidateSuggestionSummary(slot, candidateSlot))}</small>
        </div>
        <button
          class="icon-button compact-toggle"
          type="button"
          data-toggle-rota-suggestions="${expanded ? "collapse" : "expand"}"
          aria-expanded="${expanded ? "true" : "false"}"
        >${expanded ? "Hide" : "Show"}</button>
      </div>
      ${expanded ? `<div class="collapsible-section-body">${renderCandidateSuggestions(slot, candidateSlot)}</div>` : ""}
    </div>
  `;
}

function assignmentCandidatesForSlot(
  candidateSlot?: RotaCandidateMonth["slots"][number],
  safety?: RotaSafetyMonth["slots"][number],
): Array<{
  person: RotaSafetyPerson;
  status: "available" | "review" | "blocked";
  label: string;
}> {
  if (candidateSlot?.candidates.length) {
    type AssignmentCandidateStatus = "available" | "review" | "blocked";
    const rank: Record<AssignmentCandidateStatus, number> = { available: 0, review: 1, blocked: 2 };
    return candidateSlot.candidates.map((candidate) => {
      const status: AssignmentCandidateStatus = candidate.candidate_status === "eligible"
        ? "available"
        : candidate.candidate_status === "needs_review"
          ? "review"
          : "blocked";
      return {
        person: {
          person_id: candidate.person_id,
          person_name: candidate.person_name,
          call_level: candidate.call_level ?? "Unassigned",
          posting_type: candidate.posting_type ?? candidate.call_level ?? "Unassigned",
          blockers: candidate.validation_issues,
        },
        status,
        label: status === "available" ? "Safe" : status === "review" ? "Needs Review" : "Blocked",
      };
    }).sort((a, b) => {
      const statusDiff = rank[a.status] - rank[b.status];
      if (statusDiff !== 0) return statusDiff;
      return a.person.person_name.localeCompare(b.person.person_name);
    });
  }
  if (!safety) return [];
  const candidates = new Map<string, { person: RotaSafetyPerson; status: "available" | "review" | "blocked"; label: string }>();
  safety.available_people.forEach((person) => {
    candidates.set(person.person_id, { person, status: "available", label: "Available" });
  });
  safety.warning_people.forEach((person) => {
    candidates.set(person.person_id, { person, status: "review", label: "Needs Review" });
  });
  safety.hard_blocked_people.forEach((person) => {
    candidates.set(person.person_id, { person, status: "blocked", label: "Blocked" });
  });
  const rank = { available: 0, review: 1, blocked: 2 };
  return Array.from(candidates.values()).sort((a, b) => {
    const statusDiff = rank[a.status] - rank[b.status];
    if (statusDiff !== 0) return statusDiff;
    return a.person.person_name.localeCompare(b.person.person_name);
  });
}

function renderSlotAssignments(slot: RotaTemplateMonth["slots"][number]): string {
  if (!slot.assignments.length) {
    return `
      <div class="assigned-empty-state">
        <strong>Open slot</strong>
        <small>No saved member assignment yet.</small>
      </div>
    `;
  }
  return `
    <div class="assigned-list">
      ${slot.assignments.map((assignment) => `
        <div class="assigned-person">
          <div>
            <strong>${escapeHtml(assignment.person_name)}</strong>
            <small>${escapeHtml(callLevelLabel(assignment.call_level ?? ""))}</small>
          </div>
          <span class="assignment-source-pill">${escapeHtml(assignmentSourceLabel(assignment.source))}</span>
          ${assignment.override_reason ? `<small>Override: ${escapeHtml(assignment.override_reason)}</small>` : ""}
          <button class="danger-button btn-sm" type="button" data-clear-rota-assignment="${escapeHtml(assignment.id)}">Clear assignment…</button>
        </div>
      `).join("")}
    </div>
  `;
}

function renderManualAssignmentControls(
  slot: RotaTemplateMonth["slots"][number],
  safety?: RotaSafetyMonth["slots"][number],
  candidateSlot?: RotaCandidateMonth["slots"][number],
): string {
  const candidates = assignmentCandidatesForSlot(candidateSlot, safety);
  if (!candidates.length) {
    const message = loadingRotaCandidateSlots.has(slot.id)
      ? "Loading assignable unit members..."
      : candidateSlot
        ? "No matching unit members are available for this duty rule."
        : "Unit member list is loading for manual assignment.";
    return `<div class="manual-assignment-cell" data-manual-slot="${escapeHtml(slot.id)}"><span class="empty-state compact-empty">${escapeHtml(message)}</span></div>`;
  }
  const hasAssignments = slot.assignments.length > 0;
  return `
    <div class="manual-assignment-cell" data-manual-slot="${escapeHtml(slot.id)}">
      <label class="visually-hidden" for="assign-person-${escapeHtml(slot.id)}">Assign member</label>
      <select id="assign-person-${escapeHtml(slot.id)}" data-assign-person="${escapeHtml(slot.id)}">
        <option value="">Select member</option>
        ${candidates.map((candidate) => `
          <option value="${escapeHtml(candidate.person.person_id)}">
            ${escapeHtml(candidate.person.person_name)} - ${escapeHtml(callLevelLabel(candidate.person.call_level))} (${escapeHtml(candidate.label)})
          </option>
        `).join("")}
      </select>
      <input data-assign-override="${escapeHtml(slot.id)}" placeholder="Override reason if needed" />
      <label class="checkbox-line compact-checkbox">
        <input type="checkbox" data-assign-replace="${escapeHtml(slot.id)}" ${hasAssignments ? "checked" : ""} />
        Replace current
      </label>
      <button class="primary" type="button" data-assign-slot="${escapeHtml(slot.id)}">${hasAssignments ? "Replace" : "Assign"}</button>
    </div>
  `;
}

type RotaTemplateSlot = RotaTemplateMonth["slots"][number];
type RotaSlotSafety = RotaSafetyMonth["slots"][number];
type RotaSlotCandidates = RotaCandidateMonth["slots"][number];

function rotaTemplateSlotsByDay(template: RotaTemplateMonth): Map<string, RotaTemplateSlot[]> {
  const byDay = new Map<string, RotaTemplateSlot[]>();
  template.slots.forEach((slot) => {
    const slots = byDay.get(slot.duty_date) ?? [];
    slots.push(slot);
    byDay.set(slot.duty_date, slots);
  });
  return byDay;
}

function rotaDutyGroupRank(dutyType: string): number {
  if (dutyType.startsWith("MAIN_")) return 0;
  if (dutyType.startsWith("CB_")) return 1;
  if (dutyType.startsWith("RC_")) return 2;
  if (dutyType.startsWith("SCHELL_")) return 3;
  if (dutyType.startsWith("CAESAR_")) return 4;
  if (dutyType === "FIFTH_CALL") return 5;
  if (dutyType === "CART") return 6;
  if (dutyType === "PAC") return 7;
  if (dutyType === "MAIN_SHIFT") return 8;
  if (dutyType === "RC_SHIFT") return 9;
  if (dutyType === "PB_SHIFT") return 10;
  if (dutyType === "SHIFT") return 11;
  return 99;
}

function rotaCallRank(value: string | null, fallbackDutyType = ""): number {
  const normalized = `${value ?? ""} ${fallbackDutyType}`.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  if (normalized.includes("1ST")) return normalized.includes("CO_1ST") || normalized.includes("CO1ST") ? 15 : 10;
  if (normalized.includes("2ND")) return 20;
  if (normalized.includes("3RD")) return normalized.includes("CO_3RD") || normalized.includes("CO3RD") ? 35 : 30;
  if (normalized.includes("4TH")) return normalized.includes("CO_4TH") || normalized.includes("CO4TH") ? 45 : 40;
  if (normalized.includes("5TH") || normalized.includes("FIFTH")) return 50;
  return 90;
}

function rotaDutyGroupLabel(dutyType: string): string {
  if (dutyType.startsWith("MAIN_")) return "Main Calls";
  if (dutyType.startsWith("CB_")) return "CB Calls";
  if (dutyType.startsWith("RC_")) return "RC Calls";
  if (dutyType.startsWith("SCHELL_")) return "Schell";
  if (dutyType.startsWith("CAESAR_")) return "Caesar";
  if (dutyType === "FIFTH_CALL") return "5th Call";
  if (dutyType === "CART") return "CART";
  if (dutyType === "PAC") return "PAC";
  if (dutyType === "MAIN_SHIFT") return "Main Shift";
  if (dutyType === "RC_SHIFT") return "RC Shift";
  if (dutyType === "PB_SHIFT") return "PB Shift";
  if (dutyType === "SHIFT") return "Shift";
  return leaveTypeLabel(dutyType);
}

function sortRotaSlots(slots: RotaTemplateSlot[]): RotaTemplateSlot[] {
  return [...slots].sort((a, b) => (
    rotaDutyGroupRank(a.duty_type) - rotaDutyGroupRank(b.duty_type)
    || rotaCallRank(a.call_level, a.duty_type) - rotaCallRank(b.call_level, b.duty_type)
    || leaveTypeLabel(a.duty_type).localeCompare(leaveTypeLabel(b.duty_type))
    || a.slot_label.localeCompare(b.slot_label)
    || displayRotaUnitLabel(a).localeCompare(displayRotaUnitLabel(b))
  ));
}

function rotaCalendarSafetyClass(slots: RotaTemplateSlot[], safetyBySlot: Map<string, RotaSlotSafety>): string {
  if (!slots.length) return "rota-day-empty";
  const hasHardBlock = slots.some((slot) => safetyBySlot.get(slot.id)?.safety_status === "hard_blocked");
  if (hasHardBlock) return "rota-day-hard";
  const hasReview = slots.some((slot) => (
    safetyBySlot.get(slot.id)?.safety_status === "needs_review"
    || (slot.template_status !== "ready" && slot.template_status !== "safe")
  ));
  if (hasReview) return "rota-day-review";
  const allAssigned = slots.every((slot) => slot.assignments.length > 0);
  return allAssigned ? "rota-day-assigned" : "rota-day-ready";
}

function renderRotaTemplateCalendarDays(template: RotaTemplateMonth): string {
  if (!template.slots.length) return "";
  const safetyBySlot = templateSafetyBySlot();
  const slotsByDay = rotaTemplateSlotsByDay(template);
  const days: string[] = [];
  for (let day = template.rota_period.starts_on; day <= template.rota_period.ends_on; day = addDaysIso(day, 1)) {
    days.push(day);
  }
  return days.map((day) => {
    const slots = slotsByDay.get(day) ?? [];
    const assignedSlots = slots.filter((slot) => slot.assignments.length > 0).length;
    const openSlots = Math.max(0, slots.length - assignedSlots);
    const assignedNames = Array.from(new Set(slots.flatMap((slot) => slot.assignments.map((assignment) => assignment.person_name))));
    const dutyLines = sortRotaSlots(slots).slice(0, 3).map((slot) => {
      const status = safetyBySlot.get(slot.id)?.safety_status ?? slot.template_status;
      return `
        <small class="rota-day-duty ${escapeHtml(status)}">
          ${dutyFamilyLabel(slot.duty_type, leaveTypeLabel(slot.duty_type))}: ${escapeHtml(displayRotaUnitLabel(slot))}
        </small>
      `;
    }).join("");
    const summary = slots.length
      ? `${assignedSlots}/${slots.length} assigned${assignedNames.length ? `. ${assignedNames.slice(0, 2).map(escapeHtml).join(", ")}` : openSlots ? ". Open duties" : ". Complete"}`
      : "No generated slots";
    const dayClass = rotaCalendarSafetyClass(slots, safetyBySlot);
    const dayStatus = rotaCalendarStatusLabel(dayClass);
    return `
      <button class="leave-day-card rota-day-card ${dayClass}" type="button" data-rota-day="${day}" aria-label="${slots.length} rota slot${slots.length === 1 ? "" : "s"} on ${day}, ${assignedSlots} assigned. ${dayStatus}">
        <span>${formatIsoDay(day)}</span>
        <strong>${slots.length ? `${assignedSlots}/${slots.length}` : "0"}</strong>
        <small class="rota-day-state">${dayStatus}</small>
        ${dutyLines || `<small>${summary}</small>`}
        ${slots.length > 3 ? `<small class="rota-day-more">+${slots.length - 3} more</small>` : ""}
      </button>
    `;
  }).join("");
}

function rotaTemplateUnitCounts(template: RotaTemplateMonth): Array<{ unit: string; count: number }> {
  const counts = new Map<string, number>();
  template.scope.included_units.forEach((unit) => counts.set(displayUnitText(unit.name || unit.code, "Unit"), 0));
  template.slots.forEach((slot) => {
    const unit = displayRotaUnitLabel(slot);
    counts.set(unit, (counts.get(unit) ?? 0) + 1);
  });
  return Array.from(counts.entries())
    .map(([unit, count]) => ({ unit, count }))
    .sort((a, b) => b.count - a.count || a.unit.localeCompare(b.unit));
}

function renderRotaTemplateDistribution(template: RotaTemplateMonth): string {
  const counts = rotaTemplateUnitCounts(template);
  if (!counts.length) {
    return `<p class="empty-state">No included units are available for distribution.</p>`;
  }
  return unitDistribution(counts);
}

function renderAllocationUnitRows(stats: RotaTemplateAllocationStatistics): string {
  return stats.unit_tallies
    .filter((row) => row.total_slots > 0 || !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        <td>${row.total_slots}</td>
        <td>${row.weekday_slots}</td>
        <td>${row.saturday_slots}</td>
        <td>${row.sunday_slots}</td>
        <td>${row.weekend_slots}</td>
        <td>${row.twenty_four_hour_slots}</td>
        <td>${row.ready_slots}</td>
        <td>${row.needs_review_slots}</td>
        <td>${row.forced_review_slots}</td>
        <td>${row.unresolved_slots}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationDutyMatrixRows(stats: RotaTemplateAllocationStatistics): string {
  if (!stats.duty_keys.length) return "";
  return stats.unit_duty_matrix
    .filter((row) => row.total_slots > 0 || !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        ${stats.duty_keys.map((duty) => `<td>${row.counts[duty.key] ?? 0}</td>`).join("")}
        <td>${row.total_slots}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationGroupMatrixRows(stats: RotaTemplateAllocationStatistics): string {
  if (!stats.duty_groups.length) return "";
  return stats.unit_group_matrix
    .filter((row) => row.total_slots > 0 || !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        ${stats.duty_groups.map((group) => `<td>${row.counts[group.key] ?? 0}</td>`).join("")}
        <td>${row.total_slots}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationGroupCallMatrixRows(stats: RotaTemplateAllocationStatistics): string {
  if (!stats.group_call_buckets.length) return "";
  return stats.unit_group_call_matrix
    .filter((row) => row.total_slots > 0 || !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        ${stats.group_call_buckets.map((bucket) => `<td>${row.counts[bucket.key] ?? 0}</td>`).join("")}
        <td>${row.total_slots}</td>
      </tr>
    `)
    .join("");
}

function renderGroupCountSummary(counts: Record<string, number>): string {
  const entries = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4);
  if (!entries.length) return "";
  return entries.map(([group, count]) => `${escapeHtml(leaveTypeLabel(group))}: ${count}`).join("<br>");
}

function fairnessPolicyLabel(policy: string): string {
  if (policy === "equal_unit") return "Equal Unit";
  if (policy === "equal_people") return "Equal People";
  if (policy === "hybrid") return "Hybrid";
  return leaveTypeLabel(policy);
}

function renderAllocationTargetRows(stats: RotaTemplateAllocationStatistics): string {
  return stats.unit_target_tallies
    .filter((row) => !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        <td>${escapeHtml(fairnessPolicyLabel(row.allocation_fairness_policy))}</td>
        <td>${row.active_people}</td>
        <td>${row.target_slots}</td>
        <td>${row.actual_slots}</td>
        <td>${row.difference > 0 ? "+" : ""}${row.difference}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationDiagnosticRows(stats: RotaTemplateAllocationStatistics): string {
  return stats.unit_generation_diagnostics
    .filter((row) => !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        <td>${row.active_people}</td>
        <td>${row.created_events}</td>
        <td>${row.forced_events}</td>
        <td>${row.blocked_events}</td>
        <td>${row.skipped_warning_events}</td>
        <td>${row.skipped_info_events}</td>
        <td>${renderGroupCountSummary(row.blocked_by_group) || `<span class="empty">None</span>`}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationDateRows(stats: RotaTemplateAllocationStatistics): string {
  const unitRows = stats.unit_tallies.filter((row) => row.total_slots > 0 || !row.is_unresolved);
  return stats.date_distribution
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.date)}</td>
        <td>${escapeHtml(row.day_name)}</td>
        <td>${row.total_slots}</td>
        ${unitRows.map((unit) => {
          const key = unit.unit_id ?? "unresolved";
          return `<td>${row.unit_counts[key] ?? 0}</td>`;
        }).join("")}
        <td>${row.needs_review_slots}</td>
        <td>${row.forced_review_slots}</td>
        <td>${row.unresolved_slots}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationCallLevelRows(stats: RotaTemplateAllocationStatistics): string {
  const callLevels = Array.from(new Set(stats.call_level_distribution.flatMap((row) => Object.keys(row.counts))))
    .sort((a, b) => rotaCallRank(a, a) - rotaCallRank(b, b) || a.localeCompare(b));
  if (!callLevels.length) return "";
  return stats.call_level_distribution
    .filter((row) => row.total_slots > 0 || !row.is_unresolved)
    .map((row) => `
      <tr>
        <td>${escapeHtml(row.unit_name)}</td>
        ${callLevels.map((call) => `<td>${row.counts[call] ?? 0}</td>`).join("")}
        <td>${row.total_slots}</td>
      </tr>
    `)
    .join("");
}

function renderAllocationEventRows(stats: RotaTemplateAllocationStatistics): string {
  return stats.blocked_or_skipped_events.map((event) => `
    <tr>
      <td>${escapeHtml(event.duty_date ?? "")}</td>
      <td>${escapeHtml(event.unit_name || codeLabel(event.unit_code, "Unresolved"))}</td>
      <td>${escapeHtml(leaveTypeLabel(event.duty_type ?? ""))}</td>
      <td>${escapeHtml(leaveTypeLabel(event.action))}</td>
      <td>${escapeHtml(event.reason)}</td>
    </tr>
  `).join("");
}

function renderRotaAllocationStatistics(stats: RotaTemplateAllocationStatistics | null): string {
  if (!stats) {
    return `
      <section class="panel table-panel">
        <h3>Allocation Statistics</h3>
        <p class="empty-state">Slot allocation statistics could not be loaded.</p>
      </section>
    `;
  }
  const dateUnitRows = stats.unit_tallies.filter((row) => row.total_slots > 0 || !row.is_unresolved);
  const callLevels = Array.from(new Set(stats.call_level_distribution.flatMap((row) => Object.keys(row.counts))))
    .sort((a, b) => rotaCallRank(a, a) - rotaCallRank(b, b) || a.localeCompare(b));
  return `
    <section class="summary-grid four-col">
      ${metricCard(stats.summary.total_slots, "Generated slots")}
      ${metricCard(stats.summary.units_used, "Units used")}
      ${metricCard(stats.summary.forced_review_slots, "Forced review slots")}
      ${metricCard(stats.summary.unresolved_slots, "Unresolved slots")}
    </section>
    <section class="panel table-panel">
      <h3>Unit-Wise Slot Tally</h3>
      <table>
        <thead><tr><th>Unit</th><th>Total</th><th>Weekday</th><th>Saturday</th><th>Sunday</th><th>Weekend</th><th>24hr</th><th>Ready</th><th>Review</th><th>Forced</th><th>Unresolved</th></tr></thead>
        <tbody>${renderAllocationUnitRows(stats) || `<tr><td colspan="11" class="empty">No generated slots yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Duty Type Matrix</h3>
      <table>
        <thead><tr><th>Unit</th>${stats.duty_keys.map((duty) => `<th>${escapeHtml(duty.label)}</th>`).join("")}<th>Total</th></tr></thead>
        <tbody>${renderAllocationDutyMatrixRows(stats) || `<tr><td colspan="${stats.duty_keys.length + 2}" class="empty">No duty matrix yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Duty Family Matrix</h3>
      <table>
        <thead><tr><th>Unit</th>${stats.duty_groups.map((group) => `<th>${escapeHtml(group.label)}</th>`).join("")}<th>Total</th></tr></thead>
        <tbody>${renderAllocationGroupMatrixRows(stats) || `<tr><td colspan="${stats.duty_groups.length + 2}" class="empty">No duty-family matrix yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Duty Family + Call Matrix</h3>
      <table>
        <thead><tr><th>Unit</th>${stats.group_call_buckets.map((bucket) => `<th>${escapeHtml(bucket.label)}</th>`).join("")}<th>Total</th></tr></thead>
        <tbody>${renderAllocationGroupCallMatrixRows(stats) || `<tr><td colspan="${stats.group_call_buckets.length + 2}" class="empty">No duty-family call matrix yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Target vs Actual</h3>
      <table>
        <thead><tr><th>Unit</th><th>Policy</th><th>Active people</th><th>Target slots</th><th>Actual slots</th><th>Difference</th></tr></thead>
        <tbody>${renderAllocationTargetRows(stats) || `<tr><td colspan="6" class="empty">No target tally yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Generation Diagnostics</h3>
      <table>
        <thead><tr><th>Unit</th><th>Active people</th><th>Created</th><th>Forced</th><th>Blocked</th><th>Warning skips</th><th>Info skips</th><th>Top blocked families</th></tr></thead>
        <tbody>${renderAllocationDiagnosticRows(stats) || `<tr><td colspan="8" class="empty">No generation diagnostics yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Date-Wise Distribution</h3>
      <table>
        <thead><tr><th>Date</th><th>Day</th><th>Total</th>${dateUnitRows.map((unit) => `<th>${escapeHtml(unit.unit_name)}</th>`).join("")}<th>Review</th><th>Forced</th><th>Unresolved</th></tr></thead>
        <tbody>${renderAllocationDateRows(stats) || `<tr><td colspan="${dateUnitRows.length + 6}" class="empty">No date distribution yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Call-Level Distribution</h3>
      <table>
        <thead><tr><th>Unit</th>${callLevels.map((call) => `<th>${escapeHtml(callLevelLabel(call))}</th>`).join("")}<th>Total</th></tr></thead>
        <tbody>${renderAllocationCallLevelRows(stats) || `<tr><td colspan="${callLevels.length + 2}" class="empty">No call-level distribution yet.</td></tr>`}</tbody>
      </table>
    </section>
    <section class="panel table-panel">
      <h3>Blocked, Skipped, and Forced Decisions</h3>
      <table>
        <thead><tr><th>Date</th><th>Unit</th><th>Duty</th><th>Action</th><th>Reason</th></tr></thead>
        <tbody>${renderAllocationEventRows(stats) || `<tr><td colspan="5" class="empty">No blocked or skipped decisions recorded.</td></tr>`}</tbody>
      </table>
      ${stats.blocked_or_skipped_events.length > 100 ? `<p class="empty">Showing first 100 of ${stats.blocked_or_skipped_events.length} decisions.</p>` : ""}
    </section>
  `;
}

function renderRotaTemplateOverviewControls(): string {
  const modes: Array<{ key: RotaTemplateOverviewMode; label: string }> = [
    { key: "calendar", label: "Calendar" },
    { key: "short", label: "Short" },
    { key: "statistics", label: "Statistics" },
    { key: "detailed", label: "Detailed" },
  ];
  return `
    <div class="segmented rota-overview-toggle" role="group" aria-label="Rota template overview mode">
      ${modes.map((mode) => `
        <button
          type="button"
          class="${rotaTemplateOverviewMode === mode.key ? "selected" : ""}"
          data-rota-overview-mode="${mode.key}"
          aria-pressed="${rotaTemplateOverviewMode === mode.key ? "true" : "false"}"
        >${escapeHtml(mode.label)}</button>
      `).join("")}
    </div>
  `;
}

function renderRotaTemplateShortRows(template: RotaTemplateMonth): string {
  if (!template.slots.length) {
    return `<p class="empty-state">No generated slots yet. Generate the template after locking the monthly unit scope.</p>`;
  }
  const safetyBySlot = templateSafetyBySlot();
  const slotsByDay = rotaTemplateSlotsByDay(template);
  return Array.from(slotsByDay.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, slots]) => {
      const sorted = sortRotaSlots(slots);
      const review = sorted.filter((slot) => safetyBySlot.get(slot.id)?.safety_status === "needs_review" || slot.template_status !== "ready").length;
      const hard = sorted.filter((slot) => safetyBySlot.get(slot.id)?.safety_status === "hard_blocked").length;
      return `
        <article class="rota-short-day" role="button" tabindex="0" data-rota-day="${escapeHtml(day)}">
          <header>
            <strong>${escapeHtml(formatIsoDay(day))}</strong>
            <span>${sorted.length} slot${sorted.length === 1 ? "" : "s"}${review ? ` / ${review} need review` : ""}${hard ? ` / ${hard} cannot assign` : ""}</span>
          </header>
          <div class="rota-short-duty-list">
            ${sorted.map((slot) => `
              <span>
                <strong>${dutyFamilyLabel(slot.duty_type, leaveTypeLabel(slot.duty_type))}</strong>
                ${escapeHtml(displayRotaUnitLabel(slot))}
                <small>${escapeHtml(callLevelLabel(slot.call_level ?? ""))}</small>
                ${slot.assignments.length ? `<small>${escapeHtml(slot.assignments.map((assignment) => assignment.person_name).join(", "))}</small>` : `<small>Open</small>`}
              </span>
            `).join("")}
          </div>
        </article>
      `;
    })
    .join("");
}

function renderRotaTemplateOverview(
  template: RotaTemplateMonth,
  safety: RotaSafetyMonth,
  autoFill: RotaAutoFillMonth | null,
  stats: RotaTemplateAllocationStatistics | null,
): string {
  const counts = rotaTemplateUnitCounts(template);
  const mostLoaded = counts[0];
  const leastLoaded = counts.length ? [...counts].sort((a, b) => a.count - b.count || a.unit.localeCompare(b.unit))[0] : null;
  const imbalance = mostLoaded && leastLoaded ? mostLoaded.count - leastLoaded.count : 0;
  const calendarPanel = `
    <section class="panel rota-calendar-panel">
      <h3>Rota Calendar</h3>
      <p class="panel-note">Click a day to review generated slots, current assignments, safety notes, suggested members, and manual assignment controls.</p>
      ${rotaCalendarKey()}
      ${dutyFamilyKey(template.slots.map(slot => slot.duty_type))}
      ${template.slots.length
        ? `<div class="leave-calendar-grid rota-calendar-grid">${renderRotaTemplateCalendarDays(template)}</div>`
        : `<p class="empty-state">No generated slots yet. Generate the template after locking the monthly unit scope.</p>`}
    </section>
  `;
  const shortPanel = `
    <section class="panel rota-short-panel">
      <h3>Short Overview</h3>
      <p class="panel-note">Compact date-wise view of generated duties. Click a day to open the full controls.</p>
      <div class="rota-short-list">${renderRotaTemplateShortRows(template)}</div>
    </section>
  `;
  const detailedPanels = `
    <section class="panel table-panel staffing-safety">
      <h3>Unit-Day Safety</h3>
      <div class="table-scroll staffing-primary" tabindex="0" role="region" aria-label="Unit-Day Safety (scrollable)"><table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Unit</th>
            <th>Safety</th>
            <th>Slots</th>
            <th>Safe</th>
            <th>Review</th>
            <th>Hard Blocked</th>
            <th>Minimum Available</th>
          </tr>
        </thead>
        <tbody>${renderUnitDaySafetyRows(safety) || `<tr><td colspan="8" class="empty">No safety checks yet. Generate empty slots first.</td></tr>`}</tbody>
      </table></div>
      ${safety.unit_day_safety.length > 100 ? `<p class="panel-note">Showing the first 100 of ${safety.unit_day_safety.length} reported checks. Expand the remaining checks below.</p><details class="staffing-remainder"><summary>Show remaining ${safety.unit_day_safety.length - 100} unit-day checks</summary><div class="table-scroll" tabindex="0" role="region" aria-label="Remaining unit-day safety checks (scrollable)"><table><caption>Remaining unit-day safety checks, in reported order</caption><thead><tr><th>Date</th><th>Unit</th><th>Safety</th><th>Slots</th><th>Safe</th><th>Review</th><th>Hard Blocked</th><th>Minimum Available</th></tr></thead><tbody>${renderUnitDaySafetyRows(safety, 100, safety.unit_day_safety.length)}</tbody></table></div></details>` : ""}
    </section>
    ${calendarPanel}
    ${renderAutoFillReport(autoFill)}
    <section class="panel table-panel">
      <h3>Latest Generation Decisions</h3>
      <table>
        <thead><tr><th>Date</th><th>Unit</th><th>Duty</th><th>Action</th><th>Reason</th></tr></thead>
        <tbody>${renderTemplateEvents(template) || `<tr><td colspan="5" class="empty">No generation decisions recorded yet.</td></tr>`}</tbody>
      </table>
    </section>
  `;
  return `
    <section class="panel rota-overview-panel">
      <div class="settings-group-title">
        <div>
          <h3>Rota Overview</h3>
          <p>Switch between calendar, short, and detailed views of the generated template.</p>
        </div>
        ${renderRotaTemplateOverviewControls()}
      </div>
      <section class="summary-grid four-col">
        ${metricCard(template.summary.total_slots, "Total slots")}
        ${metricCard(counts.filter((item) => item.count > 0).length, "Units used")}
        ${metricCard(mostLoaded ? `${mostLoaded.unit}: ${mostLoaded.count}` : "0", "Most loaded")}
        ${metricCard(imbalance, "Imbalance")}
      </section>
      ${renderRotaTemplateDistribution(template)}
    </section>
    ${rotaTemplateOverviewMode === "calendar" ? calendarPanel : ""}
    ${rotaTemplateOverviewMode === "short" ? shortPanel : ""}
    ${rotaTemplateOverviewMode === "statistics" ? renderRotaAllocationStatistics(stats) : ""}
    ${rotaTemplateOverviewMode === "detailed" ? detailedPanels : ""}
  `;
}

function rotaDaySlots(day: string): RotaTemplateSlot[] {
  if (!rotaTemplate) return [];
  return sortRotaSlots(rotaTemplate.slots.filter((slot) => slot.duty_date === day));
}

function formatSlotSchedule(slot: RotaTemplateSlot): string {
  if (slot.is_24hr) return "24-hour duty";
  const starts = new Date(slot.starts_at);
  const ends = new Date(slot.ends_at);
  const timeOptions: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit" };
  const startText = Number.isNaN(starts.getTime()) ? slot.starts_at : starts.toLocaleTimeString([], timeOptions);
  const endText = Number.isNaN(ends.getTime()) ? slot.ends_at : ends.toLocaleTimeString([], timeOptions);
  const crossesDay = !Number.isNaN(starts.getTime()) && !Number.isNaN(ends.getTime())
    && starts.toDateString() !== ends.toDateString();
  return `${startText} to ${endText}${crossesDay ? " next day" : ""}`;
}

function renderRotaSlotDetailCard(
  slot: RotaTemplateSlot,
  safety?: RotaSlotSafety,
  candidateSlot?: RotaSlotCandidates,
): string {
  const assignedCount = slot.assignments.length;
  const requiredCall = callLevelLabel(slot.call_level ?? "");
  return `
    <article class="rota-slot-card">
      <header>
        <div class="rota-slot-title">
          <h4>${dutyFamilyLabel(slot.duty_type, leaveTypeLabel(slot.duty_type))}</h4>
          <div class="rota-slot-badges">
            <span>${escapeHtml(displayRotaUnitLabel(slot))}</span>
            <span>${escapeHtml(requiredCall)}</span>
            <span>${assignedCount}/${slot.max_assignees} assigned</span>
          </div>
        </div>
        <span class="status ${slot.template_status === "ready" ? "ok" : "warning"}">${escapeHtml(leaveTypeLabel(slot.template_status))}</span>
      </header>
      <div class="rota-slot-card-grid">
        <div>
          <span>Duty</span>
          <strong>${dutyFamilyLabel(slot.duty_type, leaveTypeLabel(slot.duty_type))}</strong>
          <small>${escapeHtml(formatSlotSchedule(slot))}</small>
        </div>
        <div>
          <span>Coverage</span>
          <strong>${escapeHtml(requiredCall)}</strong>
          <small>Maximum ${slot.max_assignees} assignee${slot.max_assignees === 1 ? "" : "s"}</small>
        </div>
        <div>
          <span>Template reason</span>
          <strong>${escapeHtml(slot.template_reason || "Ready for assignment")}</strong>
          <small>${escapeHtml(slot.source ? assignmentSourceLabel(slot.source) : "Generated template")}</small>
        </div>
      </div>
      <div class="rota-slot-detail-section">
        <h5>Safety check</h5>
        ${renderSlotSafetyCell(safety)}
      </div>
      <div class="rota-slot-detail-section">
        <h5>Assigned member</h5>
        ${renderSlotAssignments(slot)}
      </div>
      ${renderCandidateSuggestionSection(slot, candidateSlot)}
      <div class="rota-slot-detail-section">
        <h5>Manual assignment</h5>
        ${renderManualAssignmentControls(slot, safety, candidateSlot)}
        ${superadminSlotAction(slot.id, currentUser?.role, {
          context: `${leaveTypeLabel(slot.duty_type)}, ${displayRotaUnitLabel(slot)}, ${formatDate(slot.duty_date)}`,
          published: rotaTemplate?.rota_period.status.toLowerCase() === "published",
          note: "Override the rota rules for this duty. Leave, rest and double duty still apply.",
        })}
      </div>
    </article>
  `;
}

function renderRotaDayDutyGroups(day: string): string {
  const slots = rotaDaySlots(day);
  if (!slots.length) {
    return `<p class="empty">No generated rota slots recorded for this day.</p>`;
  }
  const safetyBySlot = templateSafetyBySlot();
  const candidatesBySlot = templateCandidatesBySlot();
  const groups = slots.reduce<Record<string, RotaTemplateSlot[]>>((acc, slot) => {
    const key = rotaDutyGroupLabel(slot.duty_type);
    acc[key] = acc[key] ?? [];
    acc[key].push(slot);
    return acc;
  }, {});
  return Object.entries(groups)
    .sort(([, aSlots], [, bSlots]) => (
      rotaDutyGroupRank(aSlots[0]?.duty_type ?? "") - rotaDutyGroupRank(bSlots[0]?.duty_type ?? "")
    ))
    .map(([dutyName, dutySlots]) => `
      <section class="leave-day-call-group rota-day-unit-group">
        <header>
          <h4>${escapeHtml(dutyName)}</h4>
          <span>${dutySlots.length}</span>
        </header>
        <div class="rota-slot-card-list">
          ${sortRotaSlots(dutySlots).map((slot) => renderRotaSlotDetailCard(slot, safetyBySlot.get(slot.id), candidatesBySlot.get(slot.id))).join("")}
        </div>
      </section>
    `)
    .join("");
}

function compactSlotStatus(slot: RotaTemplateSlot, safety?: RotaSlotSafety): string {
  if (slot.assignments.length) return "assigned";
  return safety?.safety_status ?? slot.template_status;
}

function renderRotaDayCompactList(day: string): string {
  const slots = rotaDaySlots(day);
  if (!slots.length) {
    return `<p class="empty">No generated rota slots recorded for this day.</p>`;
  }
  const safetyBySlot = templateSafetyBySlot();
  return `
    <section class="rota-day-compact-panel">
      <div class="rota-day-compact-list">
        ${slots.map((slot) => {
          const safety = safetyBySlot.get(slot.id);
          const status = compactSlotStatus(slot, safety);
          const assigned = slot.assignments.map((assignment) => assignment.person_name).join(", ");
          return `
            <div class="rota-day-compact-row">
              <strong>${dutyFamilyLabel(slot.duty_type, leaveTypeLabel(slot.duty_type))}</strong>
              <span>${escapeHtml(displayRotaUnitLabel(slot))}</span>
              <small>${escapeHtml(callLevelLabel(slot.call_level ?? ""))}</small>
              <em class="${escapeHtml(safetyStatusClass(status))}">${escapeHtml(assigned || safetyStatusLabel(status))}</em>
            </div>
          `;
        }).join("")}
      </div>
    </section>
  `;
}

function renderRotaDayEagleView(day: string): string {
  const slots = rotaDaySlots(day);
  if (!slots.length) {
    return `<p class="empty">No generated rota slots recorded for this day.</p>`;
  }
  const groups = slots.reduce<Record<string, RotaTemplateSlot[]>>((acc, slot) => {
    const key = rotaDutyGroupLabel(slot.duty_type);
    acc[key] = acc[key] ?? [];
    acc[key].push(slot);
    return acc;
  }, {});
  return `
    <section class="rota-eagle-panel">
      ${Object.entries(groups)
        .sort(([, aSlots], [, bSlots]) => (
          rotaDutyGroupRank(aSlots[0]?.duty_type ?? "") - rotaDutyGroupRank(bSlots[0]?.duty_type ?? "")
        ))
        .map(([groupName, groupSlots]) => `
          <div class="rota-eagle-group">
            <h4>${escapeHtml(groupName)}</h4>
            <div class="rota-eagle-grid">
              ${sortRotaSlots(groupSlots).map((slot) => `
                <div class="rota-eagle-tile">
                  <strong>${dutyFamilyLabel(slot.duty_type, leaveTypeLabel(slot.duty_type))}</strong>
                  <span>${escapeHtml(displayRotaUnitLabel(slot))}</span>
                </div>
              `).join("")}
            </div>
          </div>
        `).join("")}
    </section>
  `;
}

function renderRotaDayModal(day: string): string {
  const slots = rotaDaySlots(day);
  const days = rotaTemplate ? Array.from(rotaTemplateSlotsByDay(rotaTemplate).keys()).sort() : [];
  const dayIndex = days.indexOf(day);
  const previousDay = dayIndex > 0 ? days[dayIndex - 1] : "";
  const nextDay = dayIndex >= 0 && dayIndex < days.length - 1 ? days[dayIndex + 1] : "";
  const safetyBySlot = templateSafetyBySlot();
  const assignedSlots = slots.filter((slot) => slot.assignments.length > 0).length;
  const openSlots = Math.max(0, slots.length - assignedSlots);
  const safeSlots = slots.filter((slot) => safetyBySlot.get(slot.id)?.safety_status === "safe").length;
  const reviewSlots = slots.filter((slot) => safetyBySlot.get(slot.id)?.safety_status === "needs_review").length;
  const hardBlockedSlots = slots.filter((slot) => safetyBySlot.get(slot.id)?.safety_status === "hard_blocked").length;
  return `
    <div class="modal-backdrop" id="rota-day-modal" data-rota-day-modal-day="${escapeHtml(day)}">
      <section class="person-modal rota-day-modal" role="dialog" aria-modal="true" aria-labelledby="rota-day-modal-title">
        <header class="person-modal-header">
          <div>
            <h3 id="rota-day-modal-title">${escapeHtml(formatIsoDay(day))} Rota Slots</h3>
            <p>${escapeHtml(day)} / generated duty slots with assignment controls</p>
          </div>
          <div class="unit-modal-header-actions">
            <button class="modal-nav-button" type="button" data-rota-day-modal-nav="${escapeHtml(previousDay)}" ${previousDay ? "" : "disabled"} aria-label="Previous rota day">&#8592;</button>
            <button class="modal-nav-button" type="button" data-rota-day-modal-nav="${escapeHtml(nextDay)}" ${nextDay ? "" : "disabled"} aria-label="Next rota day">&#8594;</button>
            <button class="modal-close" data-close-rota-day-modal aria-label="Close">x</button>
          </div>
        </header>
        <div class="person-modal-body rota-day-modal-body">
          <div class="segmented rota-day-view-toggle" role="group" aria-label="Rota day view">
            <button type="button" class="${rotaDayModalViewMode === "full" ? "selected" : ""}" aria-pressed="${rotaDayModalViewMode === "full"}" data-rota-day-view-mode="full" data-rota-day-view-date="${escapeHtml(day)}">Full</button>
            <button type="button" class="${rotaDayModalViewMode === "compact" ? "selected" : ""}" aria-pressed="${rotaDayModalViewMode === "compact"}" data-rota-day-view-mode="compact" data-rota-day-view-date="${escapeHtml(day)}">Compact list</button>
            <button type="button" class="${rotaDayModalViewMode === "eagle" ? "selected" : ""}" aria-pressed="${rotaDayModalViewMode === "eagle"}" data-rota-day-view-mode="eagle" data-rota-day-view-date="${escapeHtml(day)}">Eagle eye</button>
          </div>
          <div class="audit-chip-row">
            <span><strong>${slots.length}</strong> ${statLabel("Slots", "Generated duty slots on this date.")}</span>
            <span><strong>${assignedSlots}</strong> ${statLabel("Assigned", "Slots on this date that already have a saved member assignment.")}</span>
            <span><strong>${openSlots}</strong> ${statLabel("Open", "Slots on this date that still need a member assignment.")}</span>
            <span><strong>${safeSlots}</strong> ${statLabel("Safe", "Slots where the current safety check found clear available candidates.")}</span>
            <span><strong>${reviewSlots}</strong> ${statLabel("Review", "Slots that can be planned only after board review or override.")}</span>
            <span><strong>${hardBlockedSlots}</strong> ${statLabel("Hard Blocked", "Slots with hard blockers under the current rules and leave data.")}</span>
          </div>
          <div data-rota-day-candidate-status role="status"></div>
          <div data-rota-day-view-content>${rotaDayModalViewMode === "compact"
            ? renderRotaDayCompactList(day)
            : rotaDayModalViewMode === "eagle"
              ? renderRotaDayEagleView(day)
              : renderRotaDayDutyGroups(day)}</div>
        </div>
      </section>
    </div>
  `;
}

function openRotaDayModal(day: string) {
  const modal = document.querySelector<HTMLElement>("#rota-day-modal");
  if (modal) {
    rotaDayControlDrafts.delete(modal);
    const navigationLabel = modal.contains(document.activeElement) ? document.activeElement?.getAttribute("aria-label") : null;
    const replacement = document.createElement("template");
    replacement.innerHTML = renderRotaDayModal(day);
    modal.innerHTML = replacement.content.firstElementChild!.innerHTML;
    modal.dataset.rotaDayModalDay = day;
    const navigation = navigationLabel === "Previous rota day" || navigationLabel === "Next rota day"
      ? modal.querySelector<HTMLButtonElement>(`button[aria-label="${navigationLabel}"]:not(:disabled)`)
      : null;
    (navigation ?? modal.querySelector<HTMLButtonElement>(`[data-rota-day-view-mode="${rotaDayModalViewMode}"]`))?.focus();
  } else {
    document.body.insertAdjacentHTML("beforeend", renderRotaDayModal(day));
  }
  void ensureRotaDayCandidates(day);
}

function closeRotaDayModal() {
  document.querySelector("#rota-day-modal")?.remove();
}

function renderUnitDaySafetyRows(safety: RotaSafetyMonth, start = 0, end = 100): string {
  const ruleDetails = unitDaySafetyReasonIndex(safety);
  return safety.unit_day_safety.slice(start, end).map((row) => `
    <tr>
      <td>${escapeHtml(row.date)}</td>
      <td><strong>${escapeHtml(row.unit_name ?? "Unassigned unit")}</strong></td>
      <td>${row.safety_status === "safe" ? `<span class="status ok">${escapeHtml(safetyStatusLabel(row.safety_status))}</span>` : reviewButton({
        title: "Resolve Unit-Day Safety",
        status: safetyStatusLabel(row.safety_status),
        summary: `${row.unit_name ?? "Unit"} on ${row.date} needs staffing review.`,
        parameters: {
          date: row.date,
          unit: row.unit_name,
          slots: row.slots,
          review_slots: row.needs_review_slots,
          hard_blocked_slots: row.hard_blocked_slots,
          minimum_available: row.minimum_available_members,
          minimum_available_context: "Lowest reported available-member count across this unit/date duty checks; not a configured staffing minimum.",
        },
        issues: ruleDetails.get(safetyUnitDayKey(row.unit_id, row.date) ?? "")
          ?? ["Rule details unavailable: no matching duty checks were returned for this unit and date."],
        actions: [
          { label: "Open Rota Day", kind: "open-rota-day", target: row.date, month: rotaTemplateMonth, variant: "primary" },
          { label: row.unit_id ? `Open ${row.unit_name ?? "affected unit"} postings` : "Open Unit Management (no unit recorded)", kind: row.unit_id ? "open-unit" : "navigate", target: row.unit_id ?? "units", month: rotaTemplateMonth },
        ],
      }, safetyStatusLabel(row.safety_status), `status ${safetyStatusClass(row.safety_status)} review-status-button`)}</td>
      <td>${row.slots}</td>
      <td>${row.safe_slots}</td>
      <td>${row.needs_review_slots}</td>
      <td>${row.hard_blocked_slots}</td>
      <td>${row.minimum_available_members}</td>
    </tr>
  `).join("");
}

function renderTemplateEvents(template: RotaTemplateMonth): string {
  const events = template.latest_run?.events ?? [];
  return events.map((event) => `
    <tr>
      <td>${escapeHtml(event.duty_date ?? "")}</td>
      <td>${escapeHtml(event.unit_name ?? "Unit")}</td>
      <td>${escapeHtml(event.duty_type ? leaveTypeLabel(event.duty_type) : "")}</td>
      <td><span class="status ${event.severity === "error" ? "error" : "ok"}">${escapeHtml(leaveTypeLabel(event.action))}</span></td>
      <td>${escapeHtml(event.reason)}</td>
    </tr>
  `).join("");
}

function autoFillActionLabel(action: string): string {
  if (action === "assigned") return "Assigned";
  if (action === "skipped") return "Left Open";
  if (action === "blocked") return "Blocked";
  return leaveTypeLabel(action);
}

function renderAutoFillEvents(run: NonNullable<RotaAutoFillMonth["latest_run"]>): string {
  return run.events.map((event) => `
    <tr>
      <td>${escapeHtml(event.duty_date ?? "")}</td>
      <td><strong>${escapeHtml(event.unit_name ?? "Unit")}</strong></td>
      <td>${escapeHtml(event.duty_type ? leaveTypeLabel(event.duty_type) : "")}</td>
      <td>${escapeHtml(event.person_name ?? "")}</td>
      <td><span class="status ${event.severity === "error" ? "error" : event.severity === "warning" ? "warning" : "ok"}">${escapeHtml(autoFillActionLabel(event.action))}</span></td>
      <td>${escapeHtml(event.reason)}</td>
    </tr>
  `).join("");
}

function renderAutoFillReport(autoFill: RotaAutoFillMonth | null): string {
  const run = autoFill?.latest_run;
  if (!run) {
    return `
      <section class="panel table-panel">
        <h3>Safe Auto-Fill Report</h3>
        <p class="empty-state">No safe auto-fill draft has been run for this month yet.</p>
      </section>
    `;
  }
  return `
    <section class="summary-grid four-col">
      ${metricCard(run.assigned_slots, "Auto-filled slots", undefined, "metric-primary")}
      ${metricCard(run.skipped_slots, "Left open")}
      ${metricCard(run.review_slots, "Review left open", undefined, "metric-weekend")}
      ${metricCard(run.blocked_slots, "Blocked left open")}
    </section>
    <section class="panel table-panel">
      <h3>Safe Auto-Fill Report</h3>
      <table>
        <thead><tr><th>Date</th><th>Unit</th><th>Duty</th><th>Member</th><th>Action</th><th>Reason</th></tr></thead>
        <tbody>${renderAutoFillEvents(run) || `<tr><td colspan="6" class="empty">No auto-fill decisions recorded.</td></tr>`}</tbody>
      </table>
      ${run.events.length > 100 ? `<p class="empty">Showing first 100 of ${run.events.length} auto-fill decisions.</p>` : ""}
    </section>
  `;
}

function renderRotaTemplateRecovery(message: string): string {
  return `
    ${nextStep({
      tone: "warning",
      title: "The rota template is taking too long to load",
      body: `${message} Try again, or turn on fast load to open the basic template first.`,
      actionHtml: `<button type="button" class="primary" data-view-shortcut="rota-template">Try again</button>`,
    })}
    <section class="page-toolbar" aria-label="Recovery actions">
      <label class="checkbox-line toolbar-toggle"><input id="rota-template-fast-mode" type="checkbox" ${rotaTemplateFastMode ? "checked" : ""} /> Fast load</label>
      <div class="page-toolbar__actions">
        <details class="row-menu">
          <summary class="icon-button" aria-label="Clear duties">Clear</summary>
          <div class="row-menu__list" role="menu">
            <button type="button" role="menuitem" id="clear-rota-template-cache">Clear draft duties…</button>
            <button type="button" role="menuitem" class="row-menu__danger" id="clear-rota-template-with-assignments">Clear duties and assignments…</button>
          </div>
        </details>
      </div>
    </section>
  `;
}

function templateNextStep(locked: boolean, totalSlots: number, openSlots: number, blocked: number, month: string): string {
  const monthName = formatMonth(month);
  if (!locked) {
    return nextStep({ tone: "warning", title: `Lock the ${monthName} unit scope first`, body: "The template is generated from the units chosen and locked in Rota Setup.", actionHtml: `<button type="button" class="primary" data-view-shortcut="rota-setup">Go to Rota Setup</button>` });
  }
  if (!totalSlots) {
    return nextStep({ tone: "info", title: `Generate the empty ${monthName} template`, body: "Check the generation settings below if needed, then choose Generate template." });
  }
  if (blocked) {
    return nextStep({ tone: "danger", title: `${blocked} ${blocked === 1 ? "slot cannot" : "slots cannot"} be assigned safely`, body: "Open the highlighted days in the calendar to see the leave, rest or staffing reason." });
  }
  if (openSlots) {
    return nextStep({ tone: "warning", title: `${openSlots} open ${openSlots === 1 ? "slot needs" : "slots need"} a person`, body: "Choose Autoassign members to prepare a reviewed assignment draft, or assign from the day view." });
  }
  return nextStep({ tone: "success", title: "Every slot has a person", body: "Review warnings, overrides and workload next.", actionHtml: `<button type="button" class="primary" data-view-shortcut="rota-review">Go to Rota Review</button>` });
}

function generationFocusReturn(id: string, month: string): () => HTMLElement | null {
  return () => {
    if (activeView !== "rota-template" || rotaTemplateMonth !== month) return null;
    const button = document.getElementById(id);
    return button instanceof HTMLButtonElement && !button.disabled ? button : null;
  };
}

function generationReadiness(template: NonNullable<typeof rotaTemplate>, early=false) {
  const draft=template.rota_period.status.toLowerCase()==="draft";
  const assigned=template.slots.filter(s=>s.assignments.some(a=>["assigned","confirmed","draft"].includes(a.status.toLowerCase()))).length;
  const open=Math.max(0,template.slots.length-assigned), locked=template.scope.is_locked;
  return `<section class="generation-overview panel" aria-label="Generation workflow"><div class="generation-heading"><div><p class="eyebrow">Generation workspace</p><h2>Build the duties. Find the right people.</h2><p>${escapeHtml(formatMonth(rotaTemplateMonth))} · ${template.scope.included_units.length} units · ${template.slots.length} duties · ${assigned} filled · ${open} open</p></div><button type="button" class="icon-button" data-view-shortcut="compute-settings" title="Choose server or this computer's GPU for generation">${escapeHtml(computeEngineLabel())}</button></div>
    <ol class="generation-stages" data-workflow-operations>
      <li data-workflow-operation="setup"><strong>1 · Setup</strong><span>Choose and lock the included units.</span><span data-workflow-state-text>Open to check</span></li>
      <li data-workflow-operation="template"><strong>2 · Build template</strong><span>Allocate duty slots to the included units.</span><span data-workflow-state-text>Open to check</span></li>
      <li class="balance-stage" data-workflow-operation="assignment"><strong>3 · Assign members</strong><span>Use Autoassign members to prepare safe proposals for the duty slots.</span><span data-workflow-state-text>Open to check</span><details class="assignment-tools"><summary>Optional assignment tools</summary>${isAdminUser()?balanceStageHtml(rotaTemplateMonth,{draft,locked,assigned}):""}<section class="extra-duty-stage"><strong>Extra-duty layer</strong><span>Fills duties that are still open, even when the unit is short-staffed. Leave and rest are never broken.</span>${isAdminUser()?`<span class="extra-duty-stage__actions"><button type="button" data-extra-duty ${!draft||!locked||!open?"disabled":""}>Preview extra duties</button><button type="button" class="fill-all-button" data-fill-all ${!draft||!locked||!open?"disabled":""}>Fill remaining duties (all units)</button></span>`:""}</section></details></li>
      <li data-workflow-operation="review"><strong>4 · Review</strong><span>Check warnings and final validation before approval.</span><span data-workflow-state-text>Open to check</span></li>
      <li data-workflow-operation="publish"><strong>5 · Publish</strong><span>Record board approval, then export the final rota.</span><span data-workflow-state-text>Open to check</span></li>
    </ol><p class="workflow-freshness" data-workflow-freshness role="status">${escapeHtml(workflowFreshnessText())}</p>
    <p role="status">${!draft?"This month is published. Generation is read-only.":!locked?"Lock included units in Rota Setup before building the template.":!template.slots.length?"Build and apply the template first, then Autoassign members.":!open?"All duties have members. Review the draft or use explicit repair in Whole-month optimisation.":`${open} duties are ready for Autoassign. Existing assignments stay fixed unless you explicitly allow repairs.`}</p>
    ${early?`<div class="generation-early-actions"><button type="button" class="primary" data-early-build ${!draft||!locked?"disabled":""}>Build template</button><button type="button" class="primary" id="run-safe-auto-fill" ${!draft||!open?"disabled":""}>Autoassign members</button><button type="button" data-view-shortcut="rota-review">Review draft</button><p>Actions are ready. Optional reports are still loading…</p></div>`:""}</section>`;
}

function renderTemplateOptionalFigures(template: RotaTemplateMonth, safety: RotaSafetyMonth, candidates: RotaCandidateMonth, unavailable: ReadonlySet<number>): string {
  const latest = template.latest_run;
  const forcedReviewCount = template.summary.forced_review_slots ?? Number(latest?.summary?.forced_review_slots ?? 0);
  const minimumAvailable = safety.unit_day_safety.length
    ? Math.min(...safety.unit_day_safety.map((row) => row.minimum_available_members)) : 0;
  return `
      <details class="panel disclosure-panel template-figures">
        <summary>All safety and suggestion figures</summary>
        <div class="summary-grid four-col">
          ${metricCard(template.summary.ready_slots, "Ready slots")}
          ${metricCard(template.summary.needs_review_slots, "Need review")}
          ${metricCard(forcedReviewCount, "Forced review")}
          ${metricCard(unavailable.has(1) ? null : safety.summary.total_slots, "Safety checked")}
          ${metricCard(unavailable.has(1) ? null : safety.summary.safe_slots, "Safe slots")}
          ${metricCard(unavailable.has(1) ? null : safety.summary.needs_review_slots, "Needs review")}
          ${metricCard(unavailable.has(1) ? null : minimumAvailable, "Minimum available")}
          ${metricCard(unavailable.has(1) ? null : safety.unit_day_safety.length, "Unit-day checks", "Distinct unit and date combinations checked for staffing safety.")}
          ${metricCard(unavailable.has(2) ? null : candidates.summary.slots_with_candidates, "Suggestion slots")}
          ${metricCard(unavailable.has(2) ? null : candidates.summary.eligible_candidates, "Safe suggestions")}
          ${metricCard(unavailable.has(2) ? null : candidates.summary.needs_review_candidates, "Review suggestions")}
          ${metricCard(unavailable.has(2) ? null : candidates.summary.blocked_candidates, "Blocked suggestions")}
        </div>
        <p class="template-figures__rule"><strong>Safe auto-fill rule.</strong> A slot is filled only when its call level is known and the chosen person has the same call level. Ambiguous call slots are left open for board review.</p>
        <label class="checkbox-line"><input id="rota-template-fast-mode" type="checkbox" ${rotaTemplateFastMode ? "checked" : ""} /> Fast load: skip suggestions and auto-fill history when opening this page</label>
      </details>
  `;
}

async function renderRotaTemplate() {
  const current = renderTicket();
  const reportMonth = rotaTemplateMonth;
  const reportAccount = currentUser;
  const reportRoot = viewRoot;
  const optionalNames = ["Allocation statistics", "Safety checks", "Member suggestions", "Auto-fill history"];
  let reportTemplate: RotaTemplateMonth | null = null;
  const validateOptionalReport = (index: number, value: unknown): unknown => {
    const object = (item: unknown): item is Record<string, unknown> => Boolean(item) && typeof item === "object" && !Array.isArray(item);
    const finiteFields = (item: Record<string, unknown>, fields: string[]) => fields.every(key => typeof item[key] === "number" && Number.isFinite(item[key]));
    const invalid = () => new Error(`${optionalNames[index]} returned an unavailable report.`);
    if (!object(value) || value.month !== reportMonth) throw invalid();
    const summaryFields = [
      ["total_slots", "ready_slots", "needs_review_slots", "forced_review_slots", "unresolved_slots", "included_units", "units_used", "blocked_or_skipped_events"],
      ["total_slots", "safe_slots", "needs_review_slots", "hard_blocked_slots"],
      ["slots_checked", "slots_with_candidates", "eligible_candidates", "needs_review_candidates", "blocked_candidates"],
    ];
    const arrayFields = [
      ["duty_keys", "duty_groups", "group_call_buckets", "unit_tallies", "unit_duty_matrix", "unit_group_matrix", "unit_group_call_matrix", "unit_target_tallies", "unit_generation_diagnostics", "date_distribution", "call_level_distribution", "blocked_or_skipped_events"],
      ["slots", "unit_day_safety"],
      ["slots"],
    ];
    if (index < 3) {
      if (!object(value.summary) || !finiteFields(value.summary, summaryFields[index])) throw invalid();
      if (arrayFields[index].some(key => !Array.isArray(value[key]))) throw invalid();
    } else if (value.latest_run !== null) {
      if (!object(value.latest_run) || !Array.isArray(value.latest_run.events)
          || !finiteFields(value.latest_run, ["assigned_slots", "skipped_slots", "review_slots", "blocked_slots"])) throw invalid();
    }
    // Render into strings before committing report state or touching live controls.
    if (index === 0) renderRotaAllocationStatistics(value as unknown as RotaTemplateAllocationStatistics);
    if (index === 1) {
      const previousContexts = new Map(reviewActionContexts);
      try {
        renderUnitDaySafetyRows(value as unknown as RotaSafetyMonth, 0, (value.unit_day_safety as unknown[]).length);
      } finally {
        // Safety renderers register review-button contexts; preflight must leave that registry intact.
        for (const key of reviewActionContexts.keys()) if (!previousContexts.has(key)) reviewActionContexts.delete(key);
        for (const [key, context] of previousContexts) reviewActionContexts.set(key, context);
      }
    }
    if (index === 2 && (value.slots as unknown[]).some(slot => !object(slot) || !Array.isArray(slot.candidates))) throw invalid();
    if (index === 3) renderAutoFillReport(value as unknown as RotaAutoFillMonth);
    if (!reportTemplate) throw invalid();
    return value;
  };
  const optionalReads: Array<() => Promise<unknown>> = [
    async () => validateOptionalReport(0, await withTimeout(getRotaTemplateAllocationStatistics(reportMonth), 12000, optionalNames[0])),
    async () => validateOptionalReport(1, await withTimeout(getRotaSafetyMonth(reportMonth), 12000, optionalNames[1])),
    async () => validateOptionalReport(2, await withTimeout(getRotaCandidateMonth(reportMonth), 12000, optionalNames[2])),
    async () => validateOptionalReport(3, await withTimeout(getRotaAutoFillMonth(reportMonth), 12000, optionalNames[3])),
  ];
  const unavailableReports = new Set<number>();
  let retryingReports = false;
  let reportsRecovered = false;
  setHeader("Rota Template", "Steps 2–3 · Build the template and assign members");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("rota template");
  try {
    const templateResult = await withTimeout(getRotaTemplateMonth(rotaTemplateMonth), 12000, "Rota template");
    if(!current()) return;
    rotaTemplate = templateResult;
    reportTemplate = templateResult;
    viewRoot.innerHTML=generationReadiness(templateResult,true)+pageSkeleton("optional generation reports");
    const results = await Promise.allSettled(optionalReads.slice(0, rotaTemplateFastMode ? 1 : 4).map(read => read()));
    if(!current())return;
    rotaTemplateStats=results[0].status==='fulfilled'?results[0].value as typeof rotaTemplateStats:null;
    rotaSafety=results[1]?.status==='fulfilled'?results[1].value as typeof rotaSafety:emptyRotaSafety(templateResult);
    rotaCandidates=results[2]?.status==='fulfilled'?results[2].value as typeof rotaCandidates:emptyRotaCandidates(rotaTemplateMonth);
    rotaAutoFill=results[3]?.status==='fulfilled'?results[3].value as typeof rotaAutoFill:null;
    results.forEach((result, index) => { if (result.status === "rejected") unavailableReports.add(index); });
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load rota template", "error");
    if (!current()) return;
    viewRoot.innerHTML = renderRotaTemplateRecovery(
      error instanceof Error ? error.message : "Unable to load leave-aware template and safety controls.",
    );
    return;
  }

  const template = rotaTemplate;
  const safety = rotaSafety || emptyRotaSafety(template);
  const candidates = rotaCandidates || emptyRotaCandidates(rotaTemplateMonth);
  const autoFill = rotaAutoFill;
  const stats = rotaTemplateStats;
  const locked = template.scope.is_locked;
  const latest = template.latest_run;
  const includedUnitNames = template.scope.included_units.map((unit) => unit.name).join(", ");
  const assignedSlotCount = template.slots.filter((slot) => slot.assignments.some(a=>["assigned","confirmed","draft"].includes(a.status.toLowerCase()))).length;
  const openSlotCount = Math.max(0, template.slots.length - assignedSlotCount);
  const selectedDutyKeys = latestTemplateDutyKeys(template);
  const selectedDutyCount = selectedDutyKeys.size;
  const selectedMandatoryCount = template.duty_options.filter((duty) => selectedDutyKeys.has(duty.key) && duty.is_mandatory).length;
  const selectedAdjustableCount = template.duty_options.filter((duty) => selectedDutyKeys.has(duty.key) && duty.is_adjustable).length;
  const selectedFairnessPolicy = String(latest?.summary?.allocation_fairness_policy ?? "hybrid");

  if (!current()) return;
  viewRoot.innerHTML = `
    ${generationReadiness(template)}
    <div data-template-optional-next>${templateNextStep(locked, template.summary.total_slots, openSlotCount, safety.summary.hard_blocked_slots, rotaTemplateMonth)}</div>
    <section class="panel" data-template-optional-status aria-label="Optional report recovery"></section>
    <form id="rota-template-form">
      <section class="page-toolbar" aria-label="Rota template actions">
        <p class="page-toolbar__context"><strong>${escapeHtml(formatMonth(rotaTemplateMonth))}</strong> · ${template.scope.included_units.length} ${template.scope.included_units.length === 1 ? "unit" : "units"}${includedUnitNames ? `: ${escapeHtml(includedUnitNames)}` : ""}</p>
        <div class="page-toolbar__actions">
          <button class="primary" type="submit" id="generate-rota-template" ${locked && template.rota_period.status.toLowerCase()==="draft" ? "" : "disabled"}>${template.slots.length ? "Preview rebuilt template" : "Build template"}</button>
          <button class="icon-button" type="button" id="run-safe-auto-fill" ${openSlotCount && template.rota_period.status.toLowerCase()==="draft" ? "" : "disabled"}>Autoassign members</button>
          <button class="icon-button" type="button" id="run-intelligent-rota" ${template.rota_period.status.toLowerCase()==="draft" && template.slots.length ? "" : "disabled"}>Whole-month optimisation</button>
          <details class="row-menu">
            <summary class="icon-button" aria-label="Export rota">Export</summary>
            <div class="row-menu__list" role="menu">
              <button type="button" role="menuitem" id="download-eagle-eye-export" ${template.slots.length ? "" : "disabled"}>Draft assignments Excel (Eagle Eye)</button>
              <button type="button" role="menuitem" id="download-call-wise-template-export" ${template.slots.length ? "" : "disabled"}>Call-wise workbook</button>
            </div>
          </details>
          <details class="row-menu">
            <summary class="icon-button" aria-label="Clear duties">Clear</summary>
            <div class="row-menu__list" role="menu">
              <button type="button" role="menuitem" id="clear-rota-template-cache" ${template.slots.length ? "" : "disabled"}>Clear draft duties…</button>
              <button type="button" role="menuitem" class="row-menu__danger" id="clear-rota-template-with-assignments" ${assignedSlotCount ? "" : "disabled"}>Clear duties and assignments…</button>
            </div>
          </details>
        </div>
      </section>
      <section class="summary-grid four-col">
        ${metricCard(template.summary.total_slots, "Template slots")}
        ${metricCard(`${assignedSlotCount}`, "Assigned slots")}
        ${metricCard(openSlotCount, "Open slots", undefined, template.summary.total_slots && openSlotCount ? "is-warn" : template.summary.total_slots ? "is-good" : "")}
        ${metricCard(unavailableReports.has(1) ? null : safety.summary.hard_blocked_slots, "Cannot assign", undefined, !unavailableReports.has(1) && safety.summary.hard_blocked_slots ? "is-alert" : "").replace('<article ', '<article data-template-optional-blocked ')}
      </section>
      ${renderTemplateOptionalFigures(template, safety, candidates, unavailableReports)}
      ${rotaTemplateFastMode ? `<p class="inline-note">${badge("Fast load on", "info")} Suggestions and auto-fill history are skipped. Turn it off under “All safety and suggestion figures”.</p>` : ""}
      <details class="panel template-settings-panel">
        <summary>
          <div>
            <h3>Template Generation Settings</h3>
            <p>${selectedDutyCount} of ${template.duty_options.length} duty types selected. ${selectedMandatoryCount} mandatory and ${selectedAdjustableCount} adjustable duties included.</p>
          </div>
          <span class="settings-disclosure-badge">Edit settings</span>
        </summary>
        <div class="template-settings-body">
          <div class="template-settings-group">
            <h4>Generation Window</h4>
            <div class="form-grid">
              <label>Start date<input id="template-start" type="date" value="${template.rota_period.starts_on}" /></label>
              <label>End date<input id="template-end" type="date" value="${template.rota_period.ends_on}" /></label>
              <label>Fairness policy
                <select id="template-fairness-policy">
                  <option value="hybrid" ${selectedFairnessPolicy === "hybrid" ? "selected" : ""}>Hybrid</option>
                  <option value="equal_unit" ${selectedFairnessPolicy === "equal_unit" ? "selected" : ""}>Equal Unit</option>
                  <option value="equal_people" ${selectedFairnessPolicy === "equal_people" ? "selected" : ""}>Equal People</option>
                </select>
              </label>
            </div>
            <div class="settings-check-row">
              <label class="checkbox-line"><input id="template-weekdays" type="checkbox" checked /> Include weekdays</label>
              <label class="checkbox-line"><input id="template-weekends" type="checkbox" checked /> Include weekends</label>
              <label class="checkbox-line"><input id="template-replace" type="checkbox" checked /> Replace existing generated empty slots</label>
            </div>
          </div>
          <div class="template-settings-group">
            <div class="settings-group-title">
              <h4>Duty Template Editor</h4>
              <span>${selectedDutyCount}/${template.duty_options.length} selected</span>
            </div>
            <div class="template-duty-sections">${renderTemplateDutyOptions(template)}</div>
          </div>
          <div class="template-settings-actions">
            <span>Save these settings by regenerating the empty template for this month.</span>
            <button class="primary" type="submit" id="save-rota-template-settings" ${locked ? "" : "disabled"}>Save Settings & Generate Template</button>
          </div>
        </div>
      </details>
    </form>
    <div data-template-optional-overview>${renderRotaTemplateOverview(template, safety, autoFill, stats)}</div>
  `;
  const reportsCurrent = () => current() && currentUser === reportAccount && activeView === "rota-template"
    && rotaTemplateMonth === reportMonth && rotaTemplate === template && viewRoot === reportRoot && Boolean(reportRoot?.isConnected);
  const paintReportStatus = () => {
    if (!reportsCurrent()) return;
    const status = reportRoot?.querySelector<HTMLElement>('[data-template-optional-status]');
    if (!status) return;
    status.hidden = !unavailableReports.size && !reportsRecovered;
    status.setAttribute("aria-busy", String(retryingReports));
    status.innerHTML = `<p role="status">${retryingReports ? "Retrying unavailable reports… Generation actions remain available."
      : unavailableReports.size ? `${escapeHtml([...unavailableReports].map(index => optionalNames[index]).join(", "))} could not load. Generation actions remain available.`
      : "Optional reports are up to date."}</p>${unavailableReports.size ? `<button type="button" data-retry-template-reports ${retryingReports ? "disabled" : ""}>${retryingReports ? "Retrying reports…" : "Retry unavailable reports"}</button>` : ""}`;
    status.querySelector<HTMLButtonElement>('[data-retry-template-reports]')?.addEventListener("click", () => { void retryOptionalReports(); });
  };
  const replaceOptionalRegion = (region: HTMLElement, html: string) => {
    const focused = document.activeElement instanceof HTMLElement && region.contains(document.activeElement)
      ? document.activeElement : null;
    const focusIdentity = focused ? {
      tag: focused.tagName,
      id: focused.id,
      data: [...focused.attributes].filter(attribute => attribute.name.startsWith("data-")).map(attribute => [attribute.name, attribute.value]),
      name: focused.getAttribute("name"),
      role: focused.getAttribute("role"),
      text: focused.textContent?.trim(),
    } : null;
    const openSummaries = [...region.querySelectorAll<HTMLDetailsElement>("details[open]")]
      .map(details => details.querySelector(":scope > summary")?.textContent?.trim());
    region.innerHTML = html;
    region.querySelectorAll<HTMLDetailsElement>("details").forEach(details => {
      if (openSummaries.includes(details.querySelector(":scope > summary")?.textContent?.trim())) details.open = true;
    });
    if (!focusIdentity) return;
    const replacement = [...region.querySelectorAll<HTMLElement>("button, a, input, select, textarea, summary, [tabindex]")]
      .find(element => element.tagName === focusIdentity.tag
        && (focusIdentity.id ? element.id === focusIdentity.id
          : focusIdentity.data.length ? focusIdentity.data.every(([name, value]) => element.getAttribute(name) === value)
          : element.getAttribute("name") === focusIdentity.name && element.getAttribute("role") === focusIdentity.role
            && element.textContent?.trim() === focusIdentity.text));
    if (replacement && !replacement.matches(":disabled") && replacement.getClientRects().length) {
      replacement.focus({ preventScroll: true });
    } else {
      const status = reportRoot?.querySelector<HTMLElement>('[data-template-optional-status]');
      status?.setAttribute("tabindex", "-1");
      status?.focus({ preventScroll: true });
    }
  };
  async function retryOptionalReports() {
    if (retryingReports || !reportsCurrent() || !unavailableReports.size) return;
    const attempted = [...unavailableReports];
    const status = reportRoot?.querySelector<HTMLElement>('[data-template-optional-status]');
    const retryOwnedFocus = Boolean(status?.contains(document.activeElement));
    retryingReports = true;
    paintReportStatus();
    if (retryOwnedFocus) { status?.setAttribute("tabindex", "-1"); status?.focus({ preventScroll: true }); }
    const results = await Promise.allSettled(attempted.map(index => optionalReads[index]()));
    if (!reportsCurrent()) return;
    results.forEach((result, offset) => {
      if (result.status !== "fulfilled") return;
      const index = attempted[offset];
      if (index === 0) rotaTemplateStats = result.value as typeof rotaTemplateStats;
      if (index === 1) rotaSafety = result.value as typeof rotaSafety;
      if (index === 2) rotaCandidates = result.value as typeof rotaCandidates;
      if (index === 3) rotaAutoFill = result.value as typeof rotaAutoFill;
      unavailableReports.delete(index);
    });
    retryingReports = false;
    reportsRecovered = true;
    const updatedSafety = rotaSafety || emptyRotaSafety(template);
    const updatedCandidates = rotaCandidates || emptyRotaCandidates(reportMonth);
    const figures = reportRoot?.querySelector<HTMLDetailsElement>('.template-figures');
    if (figures) {
      const values = document.createElement("template");
      values.innerHTML = renderTemplateOptionalFigures(template, updatedSafety, updatedCandidates, unavailableReports);
      const freshValues = values.content.querySelectorAll<HTMLElement>(".metric > span");
      figures.querySelectorAll<HTMLElement>(".metric > span").forEach((value, index) => {
        const fresh = freshValues[index];
        if (!fresh) return;
        value.textContent = fresh.textContent;
        value.className = fresh.className;
      });
    }
    const next = reportRoot?.querySelector<HTMLElement>('[data-template-optional-next]');
    if (next) replaceOptionalRegion(next, templateNextStep(locked, template.summary.total_slots, openSlotCount, updatedSafety.summary.hard_blocked_slots, reportMonth));
    const blocked = reportRoot?.querySelector<HTMLElement>('[data-template-optional-blocked]');
    if (blocked) {
      blocked.classList.toggle("is-alert", !unavailableReports.has(1) && Boolean(updatedSafety.summary.hard_blocked_slots));
      const value = blocked.querySelector<HTMLElement>(":scope > span");
      if (value) {
        value.textContent = unavailableReports.has(1) ? "Not reported" : String(updatedSafety.summary.hard_blocked_slots);
        value.classList.toggle("is-missing", unavailableReports.has(1));
      }
    }
    const overview = reportRoot?.querySelector<HTMLElement>('[data-template-optional-overview]');
    if (overview) replaceOptionalRegion(overview, renderRotaTemplateOverview(template, updatedSafety, rotaAutoFill, rotaTemplateStats));
    const statusOwnedFocus = reportRoot?.querySelector('[data-template-optional-status]')?.contains(document.activeElement);
    paintReportStatus();
    if (statusOwnedFocus) {
      const status = reportRoot?.querySelector<HTMLElement>('[data-template-optional-status]');
      const retry = status?.querySelector<HTMLButtonElement>('[data-retry-template-reports]');
      if (retry) retry.focus({ preventScroll: true });
      else { status?.setAttribute("tabindex", "-1"); status?.focus({ preventScroll: true }); }
    }
  }
  paintReportStatus();
}

function exchangeStatusLabel(status: string): string {
  if (status === "pending_approval") return "Pending Approval";
  if (status === "needs_override") return "Needs Override";
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Rejected";
  if (status === "blocked") return "Blocked";
  return leaveTypeLabel(status);
}

function exchangeStatusClass(status: string): string {
  if (status === "approved") return "ok";
  if (status === "pending_approval") return "warning";
  if (status === "needs_override") return "warning";
  if (status === "blocked" || status === "rejected") return "error";
  return "";
}

function renderReviewCandidateSummary(candidates: RotaCandidate[] = []): string {
  if (!candidates.length) return `<span class="empty-state compact-empty">No suggestions</span>`;
  return `
    <div class="review-candidate-stack">
      ${candidates.slice(0, 3).map((candidate) => `
        <span>
          <strong>${escapeHtml(candidate.person_name)}</strong>
          <small>${escapeHtml(candidateStatusLabel(candidate.candidate_status))} / priority score ${candidate.rank_score} (lower is better)</small>
        </span>
      `).join("")}
    </div>
  `;
}

function reviewItemHasIssue(item: RotaReviewMonth["review_items"][number], code: string): boolean {
  return (item.issues ?? []).some((issue) => issue.code === code);
}

function reviewItemMatchesFilter(item: RotaReviewMonth["review_items"][number], filter: RotaReviewFilter): boolean {
  if (filter === "all") return true;
  if (filter === "hard") return item.severity === "error";
  if (filter === "open") return reviewItemHasIssue(item, "open_slot");
  if (filter === "override") return reviewItemHasIssue(item, "override_assignment");
  if (filter === "warning") return item.severity !== "error" && !reviewItemHasIssue(item, "open_slot") && !reviewItemHasIssue(item, "override_assignment");
  return true;
}

function reviewIssueCanBeAccepted(issue: RotaReviewMonth["review_items"][number]["issues"][number]): boolean {
  return ["template_review", "safety_review", "override_assignment"].includes(issue.code);
}

function reviewItemsByFilter(review: RotaReviewMonth, filter: RotaReviewFilter): RotaReviewMonth["review_items"] {
  return (review.review_items ?? []).filter((item) => reviewItemMatchesFilter(item, filter));
}

function reviewFilterCount(review: RotaReviewMonth, filter: RotaReviewFilter): number {
  return reviewItemsByFilter(review, filter).length;
}

function renderRotaReviewFilters(review: RotaReviewMonth): string {
  const filters: Array<{ key: RotaReviewFilter; label: string }> = [
    { key: "all", label: "All" },
    { key: "hard", label: "Hard Blockers" },
    { key: "open", label: "Open Slots" },
    { key: "warning", label: "Warnings" },
    { key: "override", label: "Overrides" },
  ];
  return `
    <div class="segmented rota-review-filters" role="group" aria-label="Rota review filters">
      ${filters.map((filter) => `
        <button
          type="button"
          class="${rotaReviewFilter === filter.key ? "active" : ""}"
          data-rota-review-filter="${filter.key}"
          aria-pressed="${rotaReviewFilter === filter.key ? "true" : "false"}"
        >
          ${escapeHtml(filter.label)}
          <span>${reviewFilterCount(review, filter.key)}</span>
        </button>
      `).join("")}
    </div>
  `;
}

function renderReviewAssignments(assignments: RotaSlotAssignment[] = []): string {
  if (!assignments.length) {
    return `<span class="empty-state compact-empty">Open</span>`;
  }
  return `
    <div class="assigned-list">
      ${assignments.map((assignment) => `
        <div class="assigned-person">
          <strong>${escapeHtml(assignment.person_name ?? "Assigned member")}</strong>
          <small>${escapeHtml(callLevelLabel(assignment.call_level ?? ""))} / ${escapeHtml(assignmentSourceLabel(assignment.source ?? ""))}</small>
          ${assignment.override_reason ? `<small>Override: ${escapeHtml(assignment.override_reason)}</small>` : ""}
        </div>
      `).join("")}
    </div>
  `;
}

function renderReviewItemRows(review: RotaReviewMonth, items: RotaReviewMonth["review_items"]): string {
  return items.map((item) => {
    if (!item.slot) return "";
    const issues = item.issues ?? [];
    const assignments = item.assignments ?? [];
    const candidates = item.candidates ?? [];
    const state = reviewState(item);
    const statusLabel = state.label;
    const action = item.recommended_action || "Review this rota slot.";
    return `
      <tr>
        <td class="nowrap">${escapeHtml(formatDate(item.slot.duty_date).replace(/ \d{4}$/, ""))}</td>
        <td><strong>${escapeHtml(displayRotaUnitLabel(item.slot))}</strong></td>
        <td>${dutyFamilyLabel(item.slot.duty_type, leaveTypeLabel(item.slot.duty_type))}</td>
        <td>${item.accepted ? `<span class="status ok">Accepted</span>` : reviewButton({
          title: "Resolve Rota Review Item",
          status: statusLabel,
          summary: action,
          parameters: {
            date: item.slot.duty_date,
            unit: displayRotaUnitLabel(item.slot),
            duty: leaveTypeLabel(item.slot.duty_type),
            assigned: assignments.length,
            candidates: candidates.length,
          },
          issues: issues.map((issue) => issue.message),
          actions: [
            { label: "Open Rota Day", kind: "open-rota-day", target: item.slot.duty_date, month: review.month, variant: "primary" },
            { label: "Open Unit Management", kind: "navigate", target: "units" },
          ],
        }, statusLabel, `status ${state.tone} review-status-button`)}</td>
        <td>
          <div class="review-issue-stack">
            ${issues.map((issue) => `<small>${escapeHtml(issue.message)}${issue.accepted ? ` <strong>Accepted</strong>` : ""}</small>`).join("") || "<small>No details provided.</small>"}
          </div>
        </td>
        <td>${renderReviewAssignments(assignments)}</td>
        <td>${renderReviewCandidateSummary(candidates)}</td>
        <td>
          <div class="review-row-actions">
            <button class="review-text-button" type="button" data-open-rota-review-slot="${escapeHtml(item.slot.id)}">${escapeHtml(action)}</button>
            <button class="icon-button compact-toggle" type="button" data-open-rota-day-for-slot="${escapeHtml(item.slot.duty_date)}">Day</button>
            ${superadminSlotAction(item.slot.id, currentUser?.role, { compact: true, published: review.rota_period.status.toLowerCase() === "published",
              context: `${leaveTypeLabel(item.slot.duty_type)}, ${displayRotaUnitLabel(item.slot)}, ${formatDate(item.slot.duty_date)}` })}
          </div>
        </td>
      </tr>
    `;
  }).join("");
}

function renderReviewItemsTable(
  review: RotaReviewMonth,
  title: string,
  items: RotaReviewMonth["review_items"],
  emptyText: string,
): string {
  return `
    <section class="panel table-panel rota-review-section">
      <div class="table-caption">
        <h3>${escapeHtml(title)}</h3>
        <span class="table-caption__count">${items.length} item${items.length === 1 ? "" : "s"}</span>
      </div>
      <table>
        <thead><tr><th scope="col">Date</th><th scope="col">Unit</th><th scope="col">Duty</th><th scope="col">Status</th><th scope="col">Reason</th><th scope="col">Assigned</th><th scope="col">Suggestions</th><th scope="col">Action</th></tr></thead>
        <tbody>${renderReviewItemRows(review, items) || `<tr><td colspan="8">${emptyState({ title: emptyText })}</td></tr>`}</tbody>
      </table>
    </section>
  `;
}

function findRotaReviewItem(slotId: string): RotaReviewMonth["review_items"][number] | null {
  return (rotaReview?.review_items ?? []).find((item) => item.slot?.id === slotId) ?? null;
}

function renderReviewCandidateCards(slotId: string): string {
  if (loadingReviewCandidateSlots.has(slotId)) {
    return `<span class="empty-state compact-empty">Loading suggestions for this slot...</span>`;
  }
  const candidateSlot = reviewCandidateSlots.get(slotId);
  if (!candidateSlot) {
    return `<button class="icon-button" type="button" data-load-review-slot-candidates="${escapeHtml(slotId)}">Load Suggestions</button>`;
  }
  const candidates = candidateSlot.candidates;
  if (!candidates.length) {
    return `<span class="empty-state compact-empty">No matching unit members found for this slot.</span>`;
  }
  return `
    <div class="candidate-summary-line">${renderReviewCandidateSummary(candidates)}</div>
    <div class="candidate-list">
      ${candidates.map((candidate) => `
        <article class="candidate-card">
          <div>
            <strong>${escapeHtml(candidate.person_name)}</strong>
            <small>${escapeHtml(callLevelLabel(candidate.call_level ?? ""))} / score ${candidate.rank_score}</small>
          </div>
          <span class="status ${candidateStatusClass(candidate.candidate_status)}">${escapeHtml(candidateStatusLabel(candidate.candidate_status))}</span>
          <div class="candidate-reasons">
            ${candidate.reasons.slice(0, 3).map((reason) => `<small>${escapeHtml(reason)}</small>`).join("")}
          </div>
        </article>
      `).join("")}
    </div>
  `;
}

function renderReviewIssueDecisionActions(item: RotaReviewMonth["review_items"][number]): string {
  const actionable = item.issues.filter((issue) => reviewIssueCanBeAccepted(issue));
  if (!actionable.length) {
    return `<span class="empty-state compact-empty">This item must be fixed in the rota, not accepted here.</span>`;
  }
  return `
    <div class="review-decision-list">
      ${actionable.map((issue) => `
        <div class="review-decision-row">
          <div>
            <strong>${escapeHtml(leaveTypeLabel(issue.code))}</strong>
            <small>${issue.accepted ? `Accepted by ${escapeHtml(issue.decision?.decided_by ?? "board")}: ${escapeHtml(issue.decision?.note ?? "")}` : escapeHtml(issue.message)}</small>
          </div>
          ${issue.accepted
            ? `<span class="status ok">Accepted</span>`
            : `<button class="primary" type="button" data-accept-review-issue="${escapeHtml(item.slot.id)}" data-review-issue-code="${escapeHtml(issue.code)}">${issue.code === "override_assignment" ? "Confirm Override" : "Accept Warning"}</button>`}
        </div>
      `).join("")}
    </div>
  `;
}

function renderRotaReviewSlotModal(slotId: string): string {
  const item = findRotaReviewItem(slotId);
  if (!item?.slot) return "";
  const statusLabel = reviewState(item).label;
  return `
    <div class="modal-backdrop" id="rota-review-slot-modal">
      <section class="person-modal review-slot-modal" role="dialog" aria-modal="true" aria-labelledby="review-slot-title" data-review-slot-modal="${escapeHtml(slotId)}">
        <header class="person-modal-header">
          <div>
            <h3 id="review-slot-title">${dutyFamilyLabel(item.slot.duty_type, leaveTypeLabel(item.slot.duty_type))}</h3>
            <p>${escapeHtml(formatDate(item.slot.duty_date))} · ${escapeHtml(displayRotaUnitLabel(item.slot))}</p>
          </div>
          <button class="modal-close" data-close-review-slot-modal aria-label="Close">x</button>
        </header>
        <div class="person-modal-body review-slot-body">
          <div class="audit-chip-row">
            <span><strong>${escapeHtml(statusLabel)}</strong> status</span>
            <span><strong>${item.assignments.length}</strong> assigned</span>
            <span><strong>${reportedSafetyCount(item.safety?.available_members)}</strong> available</span>
            <span><strong>${reportedSafetyCount(item.safety?.eligible_members)}</strong> eligible</span>
          </div>
          <section class="rota-slot-detail-section">
            <h5>Review Issues</h5>
            <div class="review-issue-stack">${item.issues.map((issue) => `<small>${escapeHtml(issue.message)}</small>`).join("")}</div>
          </section>
          <section class="rota-slot-detail-section">
            <h5>Board Decision</h5>
            ${renderReviewIssueDecisionActions(item)}
          </section>
          <section class="rota-slot-detail-section">
            <h5>Assigned Member</h5>
            ${renderReviewAssignments(item.assignments)}
          </section>
          <section class="rota-slot-detail-section">
            <h5>Suggested Members</h5>
            ${renderReviewCandidateCards(slotId)}
          </section>
          <div class="review-action-buttons">
            <button class="primary" type="button" data-open-rota-day-for-slot="${escapeHtml(item.slot.duty_date)}">Open Full Day</button>
            ${superadminSlotAction(item.slot.id, currentUser?.role, { published: rotaReview?.rota_period.status.toLowerCase() === "published",
              context: `${leaveTypeLabel(item.slot.duty_type)}, ${displayRotaUnitLabel(item.slot)}, ${formatDate(item.slot.duty_date)}` })}
            <button class="icon-button" type="button" data-close-review-slot-modal>Close</button>
          </div>
        </div>
      </section>
    </div>
  `;
}

function openRotaReviewSlotModal(slotId: string) {
  document.querySelector("#rota-review-slot-modal")?.remove();
  const html = renderRotaReviewSlotModal(slotId);
  if (!html) return;
  (viewRoot ?? document.body).insertAdjacentHTML("beforeend", html);
}

function closeRotaReviewSlotModal() {
  document.querySelector("#rota-review-slot-modal")?.remove();
}

async function loadReviewSlotCandidates(slotId: string) {
  if (reviewCandidateSlots.has(slotId) || loadingReviewCandidateSlots.has(slotId)) return;
  loadingReviewCandidateSlots.add(slotId);
  openRotaReviewSlotModal(slotId);
  try {
    const candidateSlot = await getRotaSlotCandidates(slotId, 20);
    reviewCandidateSlots.set(slotId, candidateSlot);
    openRotaReviewSlotModal(slotId);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Unable to load review suggestions", "warning");
    openRotaReviewSlotModal(slotId);
  } finally {
    loadingReviewCandidateSlots.delete(slotId);
    openRotaReviewSlotModal(slotId);
  }
}

async function acceptReviewIssueFromPrompt(slotId: string, issueCode: string) {
  const note = window.prompt("Enter the board decision note for this review item.");
  if (!note?.trim()) {
    showToast("Decision note is required", "warning");
    return;
  }
  try {
    await acceptRotaReviewIssue(slotId, { issue_code: issueCode, note: note.trim() });
    rotaReview = await getRotaReviewMonth(rotaReviewMonth);
    showToast("Review decision saved", "success");
    openRotaReviewSlotModal(slotId);
    await renderRotaReview();
    openRotaReviewSlotModal(slotId);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to save review decision", "error");
  }
}

async function loadExchangeCandidatesForAssignment(assignmentId: string) {
  exchangeSelectedAssignmentId = assignmentId;
  if (!rotaReview) return;
  const option = selectedExchangeOption(rotaReview);
  if (!option) {
    await renderRotaReview();
    return;
  }
  const slotId = option.slot.id;
  if (reviewCandidateSlots.has(slotId) || loadingReviewCandidateSlots.has(slotId)) {
    await renderRotaReview();
    return;
  }
  loadingReviewCandidateSlots.add(slotId);
  failedExchangeCandidateSlots.delete(slotId);
  await renderRotaReview();
  try {
    const candidateSlot = await getRotaSlotCandidates(slotId, 50);
    reviewCandidateSlots.set(slotId, candidateSlot);
  } catch (error) {
    failedExchangeCandidateSlots.add(slotId);
    showToast(error instanceof Error ? error.message : "Unable to load exchange target eligibility", "warning");
  } finally {
    loadingReviewCandidateSlots.delete(slotId);
    await renderRotaReview();
  }
}

function renderWorkloadRows(review: RotaReviewMonth): string {
  return (review.person_workload ?? []).map((row) => `
    <tr>
      <td><strong>${escapeHtml(row.person_name)}</strong><small>${escapeHtml(callLevelLabel(row.call_level))}</small></td>
      <td>${row.total_assignments}</td>
      <td>${row.total_24hr}</td>
      <td>${row.weekday_assignments ?? 0}/${row.weekend_assignments ?? 0}</td>
      <td>${row.weekend_24hr}</td>
      <td>${row.override_assignments}</td>
      <td>${(row.assignments ?? []).slice(0, 3).map((assignment) => `${escapeHtml(assignment.duty_date)} / ${escapeHtml(leaveTypeLabel(assignment.duty_type))}`).join("<br>") || `<span class="empty-state compact-empty">No recent duties</span>`}</td>
    </tr>
  `).join("");
}

function renderFairnessPersonList(
  rows: NonNullable<RotaReviewMonth["call_level_fairness"]>[number]["over_assigned"],
  empty: string,
): string {
  if (!rows.length) return `<span class="empty-state compact-empty">${escapeHtml(empty)}</span>`;
  return rows.slice(0, 5).map((row) => `
    <span class="fairness-person-pill">
      <strong>${escapeHtml(row.person_name)}</strong>
      <small>${row.total_assignments} total / ${row.total_24hr} 24hr / ${row.weekend_24hr} weekend</small>
    </span>
  `).join("");
}

function renderGroupTotals(groups: Record<string, number>): string {
  const rows = Object.entries(groups).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (!rows.length) return `<span class="empty-state compact-empty">No group duties</span>`;
  return rows.map(([group, count]) => `<span class="fairness-group-chip">${escapeHtml(leaveTypeLabel(group))}: <strong>${count}</strong></span>`).join("");
}

function renderFairnessRows(review: RotaReviewMonth): string {
  return (review.call_level_fairness ?? []).map((row) => `
    <tr>
      <td><strong>${escapeHtml(callLevelLabel(row.call_level))}</strong><small>${row.people} people / avg ${row.average_assignments}</small></td>
      <td>${row.total_assignments}</td>
      <td>${row.total_24hr}</td>
      <td>${row.weekend_24hr}</td>
      <td><div class="fairness-chip-wrap">${renderGroupTotals(row.group_totals)}</div></td>
      <td><div class="fairness-stack">${renderFairnessPersonList(row.over_assigned, "None flagged")}</div></td>
      <td><div class="fairness-stack">${renderFairnessPersonList(row.under_assigned, "None flagged")}</div></td>
    </tr>
  `).join("");
}

function selectedExchangeOption(review: RotaReviewMonth): RotaAssignmentOption | null {
  if (!exchangeSelectedAssignmentId) return null;
  return (review.assignment_options ?? []).find((option) => option.assignment?.id === exchangeSelectedAssignmentId) ?? null;
}

function exchangeCandidateForTarget(review: RotaReviewMonth, personId: string): RotaCandidate | null {
  const option = selectedExchangeOption(review);
  if (!option) return null;
  const candidateSlot = reviewCandidateSlots.get(option.slot.id);
  return candidateSlot?.candidates.find((candidate) => candidate.person_id === personId) ?? null;
}

function renderExchangeAssignmentOptions(review: RotaReviewMonth): string {
  return (review.assignment_options ?? []).filter((option) => option.assignment).map((option) => `
    <option value="${escapeHtml(option.assignment.id)}" ${option.assignment.id === exchangeSelectedAssignmentId ? "selected" : ""}>
      ${escapeHtml(option.label)}
    </option>
  `).join("");
}

function renderExchangeTargetOptions(review: RotaReviewMonth): string {
  const option = selectedExchangeOption(review);
  if (!option) return `<option value="">Select current assignment first</option>`;
  const slotId = option.slot.id;
  if (loadingReviewCandidateSlots.has(slotId)) return `<option value="">Loading eligible members...</option>`;
  const currentPersonId = option.assignment.person_id;
  const candidateSlot = reviewCandidateSlots.get(slotId);
  if (candidateSlot?.candidates.length) {
    return candidateSlot.candidates
      .filter((candidate) => candidate.person_id !== currentPersonId)
      .map((candidate) => {
        const reason = candidate.reasons[0] ? ` - ${candidate.reasons[0]}` : "";
        return `
          <option value="${escapeHtml(candidate.person_id)}" data-exchange-candidate-status="${escapeHtml(candidate.candidate_status)}">
            ${escapeHtml(candidate.person_name)} - ${escapeHtml(callLevelLabel(candidate.call_level ?? ""))} - ${escapeHtml(candidateStatusLabel(candidate.candidate_status))}${escapeHtml(reason)}
          </option>
        `;
      })
      .join("");
  }
  const fallbackLabel = failedExchangeCandidateSlots.has(slotId)
    ? "candidate check failed"
    : "not prechecked";
  return (members ?? [])
    .filter((member) => member.active_status === "active" && member.id !== currentPersonId)
    .sort((a, b) => a.canonical_name.localeCompare(b.canonical_name))
    .map((member) => `
      <option value="${escapeHtml(member.id)}">
        ${escapeHtml(member.canonical_name)} - ${escapeHtml(callLevelLabel(member.call_level))} - ${fallbackLabel}
      </option>
    `)
    .join("");
}

function renderExchangeTargetHelp(review: RotaReviewMonth): string {
  const option = selectedExchangeOption(review);
  if (!option) return `<p class="exchange-target-help">Select a current assignment to load safe exchange targets for that slot.</p>`;
  const slotId = option.slot.id;
  if (loadingReviewCandidateSlots.has(slotId)) return `<p class="exchange-target-help">Checking slot eligibility, leave, rest, and workload for exchange targets...</p>`;
  const candidateSlot = reviewCandidateSlots.get(slotId);
  if (!candidateSlot) {
    return `<p class="exchange-target-help">Target list is using active members as fallback. Select the assignment again to retry candidate loading.</p>`;
  }
  const safe = candidateSlot.candidates.filter((candidate) => candidate.candidate_status === "eligible").length;
  const reviewCount = candidateSlot.candidates.filter((candidate) => candidate.candidate_status === "needs_review").length;
  const blocked = candidateSlot.candidates.filter((candidate) => candidate.candidate_status === "blocked").length;
  return `<p class="exchange-target-help">${safe} safe / ${reviewCount} review / ${blocked} blocked targets for ${escapeHtml(leaveTypeLabel(option.slot.duty_type))} on ${escapeHtml(option.slot.duty_date)}.</p>`;
}

function renderExchangeRows(review: RotaReviewMonth): string {
  return (review.exchange_requests ?? []).map((exchange) => {
    const canDecide = !["approved", "rejected", "blocked"].includes(exchange.status);
    return `
      <tr>
        <td><span class="status ${exchangeStatusClass(exchange.status)}">${escapeHtml(exchangeStatusLabel(exchange.status))}</span></td>
        <td>${escapeHtml(exchange.from_slot?.duty_date ?? "")}<small>${escapeHtml(exchange.from_slot?.unit_name ?? "Unit")}</small></td>
        <td><strong>${escapeHtml(exchange.from_person?.canonical_name ?? "Current member")}</strong><small>to ${escapeHtml(exchange.to_person?.canonical_name ?? "Target member")}</small></td>
        <td>${escapeHtml(exchange.request_reason)}${exchange.decision_reason ? `<small>Decision: ${escapeHtml(exchange.decision_reason)}</small>` : ""}</td>
        <td>${escapeHtml(exchange.requested_by ?? "")}${exchange.approved_by ? `<small>Decided by ${escapeHtml(exchange.approved_by)}</small>` : ""}</td>
        <td>
          ${canDecide ? `
            <div class="exchange-decision-cell">
              <input data-exchange-decision="${escapeHtml(exchange.id)}" placeholder="${exchange.status === "needs_override" ? "Approval reason required" : "Optional decision note"}" />
              <button class="primary" type="button" data-approve-exchange="${escapeHtml(exchange.id)}">Approve</button>
              <button class="icon-button" type="button" data-reject-exchange="${escapeHtml(exchange.id)}">Reject</button>
            </div>
          ` : `<span class="empty-state compact-empty">Closed</span>`}
        </td>
      </tr>
    `;
  }).join("");
}

function reviewNextStep(summary: RotaReviewMonth["summary"], month: string): string {
  const monthName = formatMonth(month);
  const n = (value: unknown) => Number(value ?? 0);
  if (!n(summary.total_slots)) {
    return nextStep({ tone: "info", title: `No rota slots for ${monthName} yet`, body: "Generate and fill the template first.", actionHtml: `<button type="button" class="primary" data-view-shortcut="rota-template">Go to Rota Template</button>` });
  }
  if (n(summary.hard_blocked_items)) {
    return nextStep({ tone: "danger", title: `${n(summary.hard_blocked_items)} hard ${n(summary.hard_blocked_items) === 1 ? "blocker" : "blockers"} must be fixed`, body: "These assignments break leave, rest or eligibility rules. Open each item under Hard blockers below." });
  }
  const remaining = [
    n(summary.open_slots) ? `${n(summary.open_slots)} open ${n(summary.open_slots) === 1 ? "slot" : "slots"}` : "",
    n(summary.pending_exchange_requests) ? `${n(summary.pending_exchange_requests)} pending ${n(summary.pending_exchange_requests) === 1 ? "exchange" : "exchanges"}` : "",
    n(summary.unresolved_warning_items) ? `${n(summary.unresolved_warning_items)} unaccepted ${n(summary.unresolved_warning_items) === 1 ? "warning" : "warnings"}` : "",
  ].filter(Boolean);
  if (remaining.length) {
    return nextStep({ tone: "warning", title: `Before publishing: ${remaining.join(", ")}`, body: "Work through the queue below; filters narrow it to one kind of item." });
  }
  return nextStep({ tone: "success", title: `${monthName} is ready to publish`, body: "No blockers, open slots or pending exchanges remain.", actionHtml: `<button type="button" class="primary" data-view-shortcut="rota-publish">Go to Publish</button>` });
}

async function renderRotaReview() {
  const current = renderTicket();
  setHeader("Rota Review", "Step 4 · Resolve warnings and approve changes");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("rota review");
  try {
    const results = await Promise.all([
      withTimeout(getRotaReviewMonth(rotaReviewMonth), 25000, "Rota review"),
      getMembers(),
    ]);
    if (!current()) return;
    [rotaReview, members] = results;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load rota review", "error");
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Rota review unavailable</h3><p>Unable to load review dashboard and exchange controls.</p></section>`;
    return;
  }
  const review = rotaReview;
  try {
    const summary = review.summary ?? {};
    const filteredItems = reviewItemsByFilter(review, rotaReviewFilter);
    const hardItems = reviewItemsByFilter(review, "hard");
    const openItems = reviewItemsByFilter(review, "open").filter((item) => item.severity !== "error");
    const overrideItems = reviewItemsByFilter(review, "override").filter((item) => item.severity !== "error");
    const warningItems = reviewItemsByFilter(review, "warning");
    if (!current()) return;
    viewRoot.innerHTML = `
      ${reviewNextStep(summary, rotaReviewMonth)}
      <section class="page-toolbar" aria-label="Review actions">
        <p class="page-toolbar__context"><strong>${escapeHtml(formatMonth(rotaReviewMonth))}</strong> · ${summary.assigned_slots ?? 0} of ${summary.total_slots ?? 0} slots assigned · ${(review.person_workload ?? []).length} people on duty</p>
        <div class="page-toolbar__actions">
          <button class="icon-button" type="button" data-view-shortcut="rota-template">Open template</button>
          <button class="icon-button" type="button" data-view-shortcut="rota-publish">Go to Publish</button>
          <button class="icon-button" type="button" id="download-review-rota-export">Download formatted Excel for review</button>
          <button class="icon-button" type="button" id="download-review-eagle-eye-export">Export Eagle Eye Excel</button>
          <button class="icon-button" type="button" id="download-elective-members-export">Export elective list members</button>
        </div>
      </section>
      <section class="panel" aria-label="Elective availability export window">
        <p>Elective list availability window (hospital-local time). Each date has its own Excel tab, grouped by locked included unit. Availability does not reserve members or confirm elective skills.</p>
        <label>From <input type="time" id="elective-export-start" value="08:00" required></label>
        <label>Until <input type="time" id="elective-export-end" value="17:00" required></label>
      </section>
      <section class="summary-grid four-col">
        ${metricCard(summary.hard_blocked_items ?? 0, "Hard-blocked items", undefined, summary.hard_blocked_items ? "is-alert" : "")}
        ${metricCard(summary.open_slots ?? 0, "Open slots", undefined, summary.open_slots ? "is-warn" : "")}
        ${metricCard(summary.unresolved_warning_items ?? 0, "Unaccepted warnings", undefined, summary.unresolved_warning_items ? "is-warn" : "")}
        ${metricCard(summary.pending_exchange_requests ?? 0, "Pending exchanges", undefined, summary.pending_exchange_requests ? "is-warn" : "")}
      </section>
      <details class="panel disclosure-panel template-figures">
        <summary>Workload and fairness figures</summary>
        <div class="summary-grid four-col">
          ${metricCard(summary.review_items ?? 0, "Review items")}
          ${metricCard(summary.accepted_review_items ?? 0, "Accepted warnings")}
          ${metricCard(summary.override_assignments ?? 0, "Override assignments")}
          ${metricCard(summary.total_slots ?? 0, "Template slots")}
          ${metricCard(summary.assigned_slots ?? 0, "Assigned slots")}
          ${metricCard((review.person_workload ?? []).length, "People assigned")}
          ${metricCard(summary.fairness_call_levels ?? 0, "Call groups checked")}
          ${metricCard(summary.over_assigned_people ?? 0, "Over-assigned flags")}
          ${metricCard(summary.under_assigned_people ?? 0, "Under-assigned flags")}
          ${metricCard((review.call_level_fairness ?? []).reduce((total, row) => total + row.weekend_24hr, 0), "Weekend 24hr load")}
        </div>
      </details>
      <section class="panel rota-review-control-panel">
        <div>
          <h3>Review Queue</h3>
          <p>Suggestions are loaded only when you open a slot, so this page stays fast on full months.</p>
        </div>
        ${renderRotaReviewFilters(review)}
        ${reviewStatusKey()}
        ${dutyFamilyKey(review.review_items.filter(item => item.slot).map(item => item.slot!.duty_type))}
      </section>
      ${rotaReviewFilter === "all"
        ? [
            renderReviewItemsTable(review, "Hard Blockers", hardItems, "No hard blockers found."),
            renderReviewItemsTable(review, "Open Slots", openItems, "No open slots found."),
            renderReviewItemsTable(review, "Warnings", warningItems, "No warning-only items found."),
            renderReviewItemsTable(review, "Overrides", overrideItems, "No override assignments found."),
          ].join("")
        : renderReviewItemsTable(review, "Filtered Review Items", filteredItems, "No review items match this filter.")}
      <section class="panel table-panel">
        <h3>Call-Wise Fairness</h3>
        <table>
          <thead><tr><th>Call Level</th><th>Total</th><th>24hr</th><th>Weekend 24hr</th><th>Duty Groups</th><th>High Load</th><th>Low Load</th></tr></thead>
          <tbody>${renderFairnessRows(review) || `<tr><td colspan="7" class="empty">No call-wise fairness data yet. Add unit postings and assignments first.</td></tr>`}</tbody>
        </table>
      </section>
      <section class="panel table-panel">
        <h3>Person-Wise Duty Load</h3>
        <table>
          <thead><tr><th>Member</th><th>Total</th><th>24hr</th><th>Weekday/Weekend</th><th>Weekend 24hr</th><th>Overrides</th><th>Recent Duties</th></tr></thead>
          <tbody>${renderWorkloadRows(review) || `<tr><td colspan="7" class="empty">No saved assignments yet.</td></tr>`}</tbody>
        </table>
      </section>
      <section class="panel">
        <h3>Request Exchange</h3>
        <form class="leave-form exchange-form" id="rota-exchange-form">
          <label>Current assignment<select id="exchange-assignment" required><option value="">Select assignment</option>${renderExchangeAssignmentOptions(review)}</select></label>
          <label>New member<select id="exchange-target" required><option value="">Select member</option>${renderExchangeTargetOptions(review)}</select></label>
          <label class="leave-notes">Reason<input id="exchange-reason" placeholder="Why this exchange is needed" required /></label>
          <button class="primary" type="submit">Request Exchange</button>
          <div class="exchange-target-summary">${renderExchangeTargetHelp(review)}</div>
        </form>
      </section>
      <section class="panel table-panel">
        <h3>Exchange Requests</h3>
        <table>
          <thead><tr><th>Status</th><th>Slot</th><th>Exchange</th><th>Reason</th><th>Audit</th><th>Decision</th></tr></thead>
          <tbody>${renderExchangeRows(review) || `<tr><td colspan="6" class="empty">No exchange requests yet.</td></tr>`}</tbody>
        </table>
      </section>
    `;
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to render rota review", "error");
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Rota review display error</h3><p>The review data loaded, but one row could not be displayed safely.</p></section>`;
  }
}

function checklistStatusClass(status: string): string {
  if (status === "clear") return "ok";
  if (status === "warning") return "warning";
  if (status === "blocked") return "error";
  return "";
}

function renderChecklistCards(items: RotaPublishChecklistItem[], empty: string): string {
  if (!items.length) return `<p class="empty-state">${escapeHtml(empty)}</p>`;
  return `
    <div class="publish-checklist-grid">
      ${items.map((item) => `
        <article class="publish-checklist-card ${item.status !== "clear" ? "clickable-card" : ""}" ${item.status !== "clear" ? `role="button" tabindex="0" data-open-review-action="${registerReviewContext({
          title: item.title,
          status: leaveTypeLabel(item.status),
          summary: item.detail,
          parameters: { status: item.status },
          actions: [
            { label: item.status === "blocked" ? "Open Rota Review" : "Open Review", kind: "navigate", target: "rota-review", variant: "primary" },
            { label: "Open Rota Template", kind: "navigate", target: "rota-template" },
          ],
        })}"` : ""}>
          <header>
            <span class="status ${checklistStatusClass(item.status)}">${escapeHtml(leaveTypeLabel(item.status))}</span>
            <strong>${escapeHtml(item.title)}</strong>
          </header>
          <p>${escapeHtml(item.detail)}</p>
        </article>
      `).join("")}
    </div>
  `;
}

function renderLatestPublish(publish: RotaPublishMonth): string {
  const latest = publish.latest_publish;
  if (!latest) {
    return `<p class="empty-state">This rota has not been published yet.</p>`;
  }
  return `
    <div class="audit-chip-row">
      <span><strong>${escapeHtml(exchangeStatusLabel(latest.status))}</strong> status</span>
      <span><strong>${escapeHtml(latest.approved_by ?? "Unknown")}</strong> approved by</span>
      <span><strong>${escapeHtml(formatAuditTimestamp(latest.created_at))}</strong> approved at</span>
      <span><strong>${latest.confirmed_warnings ? "Yes" : "No"}</strong> warnings confirmed</span>
    </div>
    <p>${escapeHtml(latest.approval_note)}</p>
  `;
}

const PUBLISH_CHECK_FIX: Record<string, { view: string; label: string }> = {
  "Monthly unit scope": { view: "rota-setup", label: "Open Rota Setup" },
  "Generated slots": { view: "rota-template", label: "Open Rota Template" },
  "Open slots": { view: "rota-template", label: "Open Rota Template" },
  "Hard safety blockers": { view: "rota-review", label: "Open Rota Review" },
  "Exchange requests": { view: "rota-review", label: "Open Rota Review" },
  "Call level mismatches": { view: "rota-review", label: "Open Rota Review" },
};
const PUBLISH_CHECK_ORDER = Object.keys(PUBLISH_CHECK_FIX);

function publishChecklistRows(publish: RotaPublishMonth): string {
  const items = [
    ...publish.blockers.map((item) => ({ ...item, ok: false })),
    ...publish.checks.map((item) => ({ ...item, ok: true })),
  ].sort((a, b) => PUBLISH_CHECK_ORDER.indexOf(a.title) - PUBLISH_CHECK_ORDER.indexOf(b.title));
  return items.map((item) => {
    const fix = PUBLISH_CHECK_FIX[item.title];
    return `<li class="publish-check ${item.ok ? "is-clear" : "is-blocked"}">
      <span class="publish-check__icon" aria-hidden="true">${item.ok ? "✓" : "✕"}</span>
      <div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p></div>
      <span class="visually-hidden">${item.ok ? "Done" : "Blocking"}</span>
      ${!item.ok && fix ? `<button type="button" class="icon-button btn-sm" data-view-shortcut="${fix.view}">${escapeHtml(fix.label)}</button>` : ""}
    </li>`;
  }).join("");
}

const OVER_LIMIT_WARNING = "Members over their individual limit";

/** Compact debrief under the over-limit warning (docs/extra_duty_fill_all_contract.md §6). */
function overLimitDebrief(publish: RotaPublishMonth): string {
  const people = publish.over_limit_people ?? [];
  if (!people.length) return "";
  return `<div class="publish-debrief" data-over-limit-debrief>${overLimitTable(people, {
    caption: `Over an individual limit, ${formatMonth(rotaPublishMonth)}`, collapseOver: 5 })}</div>`;
}

const pendingPublishForms = new WeakSet<HTMLFormElement>();

async function renderRotaPublish(publicationConfirmed = false) {
  const current = renderTicket();
  const publishReadMonth = rotaPublishMonth;
  const workflowRead = beginWorkflowRead();
  setHeader("Publish & Export", "Step 5 · Approve and export the final rota");
  if (!viewRoot) return;
  viewRoot.innerHTML = pageSkeleton("publish checklist");
  try {
    const result = await getRotaPublishMonth(publishReadMonth);
    if (!current()) return;
    if (!workflowRead.current())
      throw new Error("The checklist changed while loading. Retry to view the latest version.");
    if (result.month !== publishReadMonth)
      throw new Error("The returned checklist belongs to a different month. Retry this month before approving or exporting.");
    rotaPublish = result;
    workflowRead.success(result);
  } catch (error) {
    showToast(error instanceof Error ? error.message : "Failed to load publish checklist", "error");
    if (!current()) return;
    workflowRead.failure();
    viewRoot.innerHTML = emptyState({ title: publicationConfirmed ? "Publication recorded; checklist could not refresh" : "Publish unavailable", body: publicationConfirmed ? `The server confirmed publication for ${formatMonth(rotaPublishMonth)}. Retry loading the checklist to review the approval and export.` : "Unable to load final checklist and export controls. Retry loading this month.", tone: publicationConfirmed ? "info" : "danger", actionHtml: `<button type="button" class="primary" data-retry-publish="${publicationConfirmed ? "confirmed" : "initial"}">Retry checklist</button>` });
    return;
  }
  const publish = rotaPublish;
  const canApprove = currentUser?.permissions
    ? currentUser.permissions.includes("publish_rota")
    : ["rota_board_member", "hod", "superadmin"].includes(currentUser?.role ?? "");
  if (!current()) return;
  viewRoot.innerHTML = `
    ${publish.latest_publish
      ? nextStep({ tone: "success", title: `${formatMonth(rotaPublishMonth)} is published`, body: "Download the final workbook below. Any later change needs a new approval.", actionHtml: `<a class="primary" href="#publish-export">Go to export</a>` })
      : publish.can_publish
        ? nextStep({ tone: "success", title: "Ready for board approval", body: publish.warnings.length ? "Confirm the remaining warnings, add an approval note, then publish." : "Add an approval note, then publish." })
        : nextStep({ tone: "danger", title: `${publish.blockers.length} ${publish.blockers.length === 1 ? "item blocks" : "items block"} publishing`, body: "Each blocker below links to the page where it is fixed." })}
    ${publishOverrideNotice(publish)}
    <section class="page-toolbar" aria-label="Publish context">
      <p class="page-toolbar__context"><strong>${escapeHtml(formatMonth(rotaPublishMonth))}</strong> · ${escapeHtml(formatDateRange(publish.rota_period.starts_on, publish.rota_period.ends_on))} · Rules: ${escapeHtml(publish.rule_version.name)}</p>
      <div class="page-toolbar__actions">
        <button class="icon-button" type="button" data-view-shortcut="rota-review">Open review</button>
      </div>
    </section>
    <section class="summary-grid four-col">
      ${metricCard(`${publish.summary.assigned_slots}/${publish.summary.total_slots}`, "Assigned slots")}
      ${metricCard(publish.summary.open_slots, "Open slots", undefined, publish.summary.open_slots ? "is-warn" : "")}
      ${metricCard(publish.blockers.length, "Checklist blockers", undefined, publish.blockers.length ? "is-alert" : "is-good")}
      ${metricCard(publish.warnings.length, "Checklist warnings", undefined, publish.warnings.length ? "is-warn" : "")}
    </section>
    <section class="panel" aria-labelledby="publish-checklist-title">
      <h3 id="publish-checklist-title">Publish checklist</h3>
      <ol class="publish-checklist">
        ${publishChecklistRows(publish)}
      </ol>
      ${publish.warnings.length ? `<h4 class="publish-checklist__sub">Warnings to confirm</h4><ul class="publish-checklist">${publish.warnings.map((item) => `
        <li class="publish-check is-warning${(item.title === OVER_LIMIT_WARNING && publish.over_limit_people?.length) || (item.title === UNEVEN_DUTIES_WARNING && publish.call_level_spread?.length) ? " has-debrief" : ""}">
          <span class="publish-check__icon" aria-hidden="true">!</span>
          <div><strong>${escapeHtml(item.title)}</strong><p>${escapeHtml(item.detail)}</p></div>
          <span class="visually-hidden">Warning</span>
          ${item.title === OVER_LIMIT_WARNING ? overLimitDebrief(publish) : ""}
          ${item.title === UNEVEN_DUTIES_WARNING ? limitsSpreadDebrief(publish.call_level_spread, formatMonth(rotaPublishMonth)) : ""}
        </li>`).join("")}</ul>` : ""}
    </section>
    <section class="panel" aria-labelledby="publish-approval-title">
      <h3 id="publish-approval-title">Board approval</h3>
      <p class="panel-note" data-publish-consequence>Publishing records final board approval for ${escapeHtml(formatMonth(rotaPublishMonth))}. Applying a generated draft does not publish it. The server checks publishing prerequisites again when you confirm.</p>
      ${!canApprove ? `<p class="inline-note">${badge("View only", "neutral")} Final approval needs a rota board member, HOD or superadmin account.</p>` : ""}
      <p>Download the current assignments for review before recording board approval.</p>
      <button type="button" class="quiet-button" id="download-draft-assignment-export" ${publish.summary.total_slots ? "" : "disabled"}>Download draft assignments Excel</button>
      <form class="publish-form" id="rota-publish-form">
        <label class="checkbox-line">
          <input id="publish-confirm-warnings" type="checkbox" ${publish.requires_warning_confirmation ? "" : "checked"} ${canApprove ? "" : "disabled"} />
          I confirm the remaining warnings and override assignments
        </label>
        <label>Approval note<textarea id="publish-approval-note" rows="3" aria-required="true" aria-describedby="publish-approval-help" placeholder="Who approved this rota, and any board note" ${canApprove ? "" : "disabled"}></textarea></label>
        <p id="publish-approval-help" class="muted-text">Required for final board approval.</p>
        <div class="publish-form__actions">
          <button class="primary" type="submit" ${publish.can_publish && canApprove ? "" : "disabled"} aria-describedby="publish-disabled-reason">Publish final rota</button>
          <p id="publish-disabled-reason" class="muted-text">${!publish.can_publish ? "Resolve the checklist blockers above first." : !canApprove ? "Your account can view but not approve." : ""}</p>
        </div>
      </form>
      ${publishAnywayControl(publish, currentUser?.role)}
    </section>
    <section class="panel action-panel" id="publish-export">
      <div>
        <h3>Approved Excel and 360&deg; evaluation</h3>
        <p>Assigned names and dates, member workload, fairness, limits, coverage, compliance, trends and audit history. Unavailable analysis sections are clearly marked in the workbook.</p>
        ${renderLatestPublish(publish)}
      </div>
      <button class="primary" type="button" id="download-rota-export" ${publish.latest_publish ? "" : "disabled"}>Download approved Excel</button>
    </section>
    ${isAdminUser() ? `<section class="panel action-panel" id="publish-audit-report">
      <div><h3>360° audit report</h3><p class="muted-text">Coverage, workload, fairness, extra duties (ledger) and an independent rules check for ${escapeHtml(formatMonth(rotaPublishMonth))}. Ready for sign-off and printing.</p></div>
      ${auditReportLinks(rotaPublishMonth)}
    </section>` : ""}
  `;
}

async function renderAccounts(confirmedCreation = false) {
  const current = renderTicket();
  setHeader("Accounts", "Rota team login accounts");
  if (!viewRoot) return;
  if (!currentUser || !["computer_admin", "superadmin"].includes(currentUser.role)) {
    viewRoot.innerHTML = `<section class="panel"><h3>Access denied</h3><p>Computer admin privilege is required.</p></section>`;
    return;
  }
  try {
    const result = await listUserAccounts();
    if (!current()) return;
    accounts = result;
  } catch (error) {
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Accounts unavailable</h3>${confirmedCreation ? '<p role="status">Account created, but the account list could not be refreshed. Retry loading the list to review it.</p>' : ''}<p role="alert">${escapeHtml(error instanceof Error ? error.message : "Unable to load accounts.")}</p><button type="button" data-retry-accounts>Try again</button></section>`;
    return;
  }
  const accountCards = accounts.map((account) => `
    <article class="data-card">
      <div class="data-card-row"><span class="data-card-label">Username</span><span class="data-card-value">${escapeHtml(account.username)}</span></div>
      <div class="data-card-row"><span class="data-card-label">Name</span><span class="data-card-value">${escapeHtml(account.display_name)}</span></div>
      <div class="data-card-row"><span class="data-card-label">Role</span><span class="data-card-value">${escapeHtml(account.role_label)}</span></div>
      <div class="data-card-row"><span class="data-card-label">Status</span><span class="data-card-value">${badge(codeLabel(account.active_status.toUpperCase()), account.active_status === "active" ? "success" : "neutral")}</span></div><div class="data-card-row">${account.active_status === "active" && (account.role !== "superadmin" || currentUser?.role === "superadmin") ? `<button type="button" class="icon-button" data-account-recovery="${account.id}">Issue Recovery Code</button>` : ""}</div>
    </article>
  `).join("");
  if (!current()) return;
  viewRoot.innerHTML = `
    <section class="panel action-panel">
      <div>
        <h3>Create Account</h3>
        <p>Choose access for the account holder's work. The server checks permissions for every protected action.</p>
        <details class="account-role-guide" id="account-role-guide"><summary>What each role can do</summary>
          <dl>
            <dt>Rota board member</dt><dd>Prepare and review rotas, manage leave and postings, and publish the rota.</dd>
            <dt>Head of Department</dt><dd>Rota workflow and publishing access, plus member profile management.</dd>
            <dt>Computer admin</dt><dd>Manage accounts, member records, imports, rules and diagnostics. This role does not grant rota publishing.</dd>
            ${currentUser.role === "superadmin" ? '<dt>Superadmin</dt><dd>Administrative and publishing access, including granting superadmin access.</dd>' : ""}
          </dl>
        </details>
        ${confirmedCreation ? '<p role="status" data-account-created>Account created. The refreshed list below shows the returned accounts.</p>' : ''}
      </div>
      <form class="account-create-form" id="account-form">
        <div class="account-create-field"><label for="account-username">Username</label>
        <input id="account-username" placeholder="Username" aria-label="Username" />
        </div><div class="account-create-field"><label for="account-display">Display name</label>
        <input id="account-display" placeholder="Display name" aria-label="Display name" /></div>
        <div class="account-create-field"><label for="account-password">Password (required)</label>
        <input id="account-password" type="password" minlength="8" maxlength="128" autocomplete="new-password" required placeholder="Password (8–128 characters)" aria-label="Password" aria-describedby="account-password-hint" />
        <small id="account-password-hint">8–128 characters. Share directly with the account holder.</small></div>
        <div class="account-create-field"><label for="account-role">Role</label>
        <select id="account-role" aria-label="Role" aria-describedby="account-role-guide">
          <option value="rota_board_member">Rota board member</option>
          <option value="hod">Head of Department</option>
          <option value="computer_admin">Computer admin</option>
          ${currentUser.role === "superadmin" ? '<option value="superadmin">Superadmin</option>' : ""}
        </select></div>
        <button class="primary" type="submit" id="create-account">Create</button>
        <p role="status" data-account-create-status aria-atomic="true" hidden></p>
      </form>
    </section>
    <p class="panel" role="status" data-account-recovery-status aria-atomic="true" hidden></p>
    <section class="panel table-panel hide-mobile">
      <table class="accounts-table">
        <thead><tr><th>Username</th><th>Name</th><th>Role</th><th>Status</th><th>Recovery</th></tr></thead>
        <tbody>
          ${accounts.map((account) => `<tr><td>${escapeHtml(account.username)}</td><td>${escapeHtml(account.display_name)}</td><td>${escapeHtml(account.role_label)}</td><td>${badge(codeLabel(account.active_status.toUpperCase()), account.active_status === "active" ? "success" : "neutral")}</td><td>${account.active_status === "active" && (account.role !== "superadmin" || currentUser?.role === "superadmin") ? `<button type="button" class="icon-button" data-account-recovery="${account.id}">Issue Recovery Code</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">No accounts found.</td></tr>`}
        </tbody>
      </table>
    </section>
    <section class="card-list">
      ${accountCards || `<p class="empty">No accounts found.</p>`}
    </section>
  `;
}

async function renderDiagnostics() {
  const current = renderTicket();
  setHeader("Diagnostics", "Software diagnostics");
  if (!viewRoot) return;
  if (!currentUser || !["computer_admin", "superadmin"].includes(currentUser.role)) {
    viewRoot.innerHTML = `<section class="panel"><h3>Access denied</h3><p>Computer admin privilege is required.</p></section>`;
    return;
  }
  viewRoot.innerHTML = `<section class="panel" aria-busy="true"><p role="status">Loading diagnostics…</p></section>`;
  try {
    const response = await getDiagnosticsSummary();
    if (!current()) return;
    const diagnostics = shareableDiagnostics(response);
    const reportedCount = (value: number | null | undefined) => typeof value === "number" && Number.isFinite(value) ? String(value) : "Not reported";
    const breakdown = (title: string, values: Record<string, number | null> | undefined, description: string) => `
      <section class="panel diagnostics-breakdown"><h3>${escapeHtml(title)}</h3><p class="muted">${escapeHtml(description)}</p>
        ${values && Object.keys(values).length ? `<dl class="diagnostics-counts">${Object.entries(values).map(([label, value]) => `<div><dt>${escapeHtml(label.replace(/_/g, " "))}</dt><dd>${escapeHtml(reportedCount(value))}</dd></div>`).join("")}</dl>` : `<p class="empty">No categories reported.</p>`}
      </section>`;
    viewRoot.innerHTML = `
      <section class="panel diagnostics-intro"><span class="board-kicker">Operational snapshot</span><h3>Review the returned counts</h3><p>These counts describe the reported database records and categories. They do not certify system health or rota readiness.</p><p class="muted">Generated at: <span>${escapeHtml(diagnostics.generated_at || "Not reported")}</span> (as reported by the server)</p></section>
      <section class="summary-grid">
        ${metricCard(reportedCount(diagnostics.database_counts?.import_warnings), "Import warning records")}
        ${metricCard(reportedCount(diagnostics.invalid_member_names), "Invalid member names")}
        ${metricCard(reportedCount(diagnostics.database_counts?.user_accounts), "Login accounts")}
      </section>
      <div class="diagnostics-grid">
        ${breakdown("Mapping status", diagnostics.mapping_status, "Records grouped by their saved mapping status.")}
        ${breakdown("Import warning severity", diagnostics.import_warnings, "Warning records grouped by their reported severity.")}
        ${breakdown("Rota period status", diagnostics.rota_period_status, "Rota periods grouped by their saved status.")}
        ${breakdown("Accounts by role", diagnostics.auth_accounts_by_role, "Account counts by saved role; account activity is not reported here.")}
        ${breakdown("Database records", diagnostics.database_counts, "Record counts across the reported database tables.")}
      </div>
      <section class="panel wide diagnostics-support">
        <h3>Inspection and support</h3>
        <details class="support-details diagnostics-rules"><summary>Invalid-name rules</summary><p>${diagnostics.invalid_name_rule_count === null ? "Rule count not reported." : `${diagnostics.invalid_name_rule_count} rule labels reported.`} Rule text is excluded from shared diagnostics.</p></details>
        <details class="support-details diagnostics-raw"><summary>Shareable diagnostics JSON</summary>
          <p class="muted">Aggregate counts are retained. Credentials, member details, rule text and unsupported fields are excluded. Unrecognized category names are withheld; their reported counts remain visible.</p><button type="button" class="icon-button" id="copy-diagnostics">Copy JSON</button>
          <pre id="diagnostics-pre" tabindex="0" aria-label="Diagnostics JSON">${escapeHtml(JSON.stringify(diagnostics, null, 2))}</pre>
        </details>
        <details class="support-details"><summary>Support details</summary><p>Frontend build: ${escapeHtml(frontendBuildIdentity())}</p></details>
      </section>
    `;
  } catch (error) {
    if (!current()) return;
    viewRoot.innerHTML = `<section class="panel"><h3>Diagnostics unavailable</h3><p role="alert">Diagnostics could not be loaded. Try again.</p><button type="button" data-retry-diagnostics>Try again</button></section>`;
  }
}

function guideSteps(items: string[]): string {
  return `<ol class="guide-steps">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ol>`;
}

function guideBullets(items: string[]): string {
  return `<ul class="quality-list guide-list">${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function guideAction(view: string, label: string, variant: "primary" | "secondary" = "secondary"): string {
  return `<button class="${variant === "primary" ? "primary" : "icon-button"}" type="button" data-view-shortcut="${escapeHtml(view)}">${escapeHtml(label)}</button>`;
}

function renderUserGuide() {
  setHeader("User Guide", "End-to-end rota website guide");
  if (!viewRoot) return;
  viewRoot.innerHTML = `
    <section class="board-hero guide-hero">
      <div>
        <span class="board-kicker">Operating guide</span>
        <h3>Plan, review and publish your rota</h3>
        <p>Use this section when a new rota board member needs to understand the whole workflow, the terms on screen, and what to fix when something looks wrong.</p>
        <p>Section help opens this guide in a separate tab. Keep your working tab open and close the guide tab to return. Shortcuts below navigate within the guide tab.</p>
      </div>
      <div class="board-hero-actions">
        <button class="primary" type="button" data-view-shortcut="members">Start With Members</button>
        <button class="icon-button" type="button" data-view-shortcut="rota-template">Open Template</button>
      </div>
    </section>

    <section class="panel wide guide-section guide-jump-panel">
      <h3>Guide Map</h3>
      <div class="guide-jump-grid">
        <a href="#view=user-guide&section=guide-phase-1">Phase 1: Data Readiness</a>
        <a href="#view=user-guide&section=guide-phase-2">Phase 2: Rota Generation</a>
        <a href="#view=user-guide&section=guide-duty-eligibility">Duty Eligibility</a>
        <a href="#view=user-guide&section=guide-monthly-workflow">Monthly Workflow</a>
        <a href="#view=user-guide&section=guide-sections">Website Sections</a>
        <a href="#view=user-guide&section=guide-admin">Admin Tools</a>
        <a href="#view=user-guide&section=guide-terms">Important Terms</a>
        <a href="#view=user-guide&section=guide-suggestions">Scores And Blocks</a>
        <a href="#view=user-guide&section=guide-problems">Problems And Fixes</a>
        <a href="#view=user-guide&section=guide-checklist">Final Checklist</a>
      </div>
    </section>

    <section class="panel wide guide-section guide-phase-panel" id="guide-phase-1">
      <div>
        <span class="board-kicker">Phase 1</span>
        <h3>Data Readiness And Setup</h3>
        <p>Do this before rota generation. If this phase is weak, every later page will show wrong candidates, wrong warnings, or blocked publish.</p>
      </div>
      <div class="guide-phase-grid">
        <article>
          <strong>1. Members</strong>
          <span>Confirm active people, call level, designation, duplicates, and aliases.</span>
          ${guideAction("members", "Open Members", "primary")}
        </article>
        <article>
          <strong>2. Leave</strong>
          <span>Enter or import leave for the target month and resolve unknown names.</span>
          ${guideAction("leave", "Open Leave")}
        </article>
        <article>
          <strong>3. Units</strong>
          <span>Enter or import unit postings and fix unknown units or unmapped people.</span>
          ${guideAction("units", "Open Units")}
        </article>
        <article>
          <strong>4. Rota Setup</strong>
          <span>Select the month scope, included units, and setup rules before template generation.</span>
          ${guideAction("rota-setup", "Open Setup")}
        </article>
      </div>
      ${guideSteps([
        "Start with Department Members because every import depends on clean names.",
        "Load Leave only after member names and aliases are clean enough to match.",
        "Load Unit Management only after members are clean and the target month is selected.",
        "Use Rota Setup last, after people, leave, and unit postings are ready.",
        "Move to Rota Template only when Phase 1 has no unknown names, wrong months, or obvious setup gaps."
      ])}
    </section>

    <section class="panel wide guide-section guide-phase-panel" id="guide-phase-2">
      <div>
        <span class="board-kicker">Phase 2</span>
        <h3>Rota Generation And Assignment</h3>
        <p>Use this phase after Phase 1 is clean. The goal is to create the month template, assign people under each duty in call-wise order, and avoid unsafe shortcuts.</p>
      </div>
      <div class="guide-phase-grid">
        <article>
          <strong>1. Generate Template</strong>
          <span>Open Rota Template, select the correct month, and generate the empty duty structure.</span>
          ${guideAction("rota-template", "Open Template", "primary")}
        </article>
        <article>
          <strong>2. Assign Duty-Wise</strong>
          <span>Open each day and fill Main, CB, RC, PAC, and other duties separately.</span>
          ${guideAction("rota-template", "Assign Duties")}
        </article>
        <article>
          <strong>3. Check Candidates</strong>
          <span>Use suggested candidates, leave warnings, unit fit, call level, and workload signals before saving.</span>
          ${guideAction("rota-review", "Open Review")}
        </article>
        <article>
          <strong>4. Use Auto-Fill Carefully</strong>
          <span>Run Safe Auto-Fill only when source data is clean, then manually review every filled slot.</span>
          ${guideAction("rota-template", "Review Filled Slots")}
        </article>
      </div>
      ${guideSteps([
        "Open Rota Template and confirm the month shown on screen is the month you want.",
        "Generate the empty template only after Phase 1 is complete.",
        "Switch to Statistics to confirm unit-wise, date-wise, weekend, duty-type, and call-level slot distribution.",
        "Read cluster labels beside units: Unit 1 (3A), Unit 1 (3B), or Unit 1 (3C) means that slot is restricted to that 3rd-call subgroup.",
        "Open one day at a time and review duties in fixed duty order.",
        "Under each duty, assign slots call-wise so the day is easy to read and audit.",
        "Prefer candidates without leave, unit mismatch, recent-duty, or workload warnings.",
        "If you override a warning, enter a reason that another board member can understand later.",
        "Use Safe Auto-Fill as a draft helper, not as final approval.",
        "After assignment, open Rota Review before publishing."
      ])}
    </section>

    <section class="panel wide guide-section" id="guide-duty-eligibility">
      <h3>Duty Eligibility: Category, Call Level, And Eligibility Groups</h3>
      <p>Rota Rules has two different ideas that sound similar. Duty category describes the type of duty. Eligibility controls which people can actually do it.</p>
      <div class="guide-term-grid">
        <div><strong>Duty category</strong><span>Used for duty counting and grouping, such as Main duty, RC duty, Shift duty, PAC, or Schell duty. It is not a member list.</span></div>
        <div><strong>Call levels allowed</strong><span>The normal eligibility rule. Main 3rd Call should allow 3rd Call only. Main 1st Call should allow 1st Call only.</span></div>
        <div><strong>Specific groups allowed</strong><span>Use this only when a smaller selected pool inside the allowed call level can do the duty, such as Schell eligible or PAC seniors.</span></div>
        <div><strong>Groups excluded</strong><span>Use this when most of a call level can do a duty, but a named subgroup should not be used.</span></div>
      </div>
      ${guideSteps([
        "For ordinary duties, set Call levels allowed and leave Specific groups allowed blank.",
        "For Main 3rd Call, choose 3rd Call in Call levels allowed. Do not create a separate Main duty member group.",
        "For Schell, PAC, Main Shift, RC Shift, or PB Shift, first create the eligibility group in Admin Tools > Eligibility Groups.",
        "Return to Rota Rules and select that group under Specific groups allowed for the relevant duty.",
        "Remember: Duty category affects rota counting and grouping; it does not decide the member list by itself."
      ])}
    </section>

    <section class="panel wide guide-section" id="guide-monthly-workflow">
      <h3>Monthly Workflow</h3>
      ${guideSteps([
        "Sign in and open Overview to review workload. If data does not load, open Server in the header and choose Check server.",
        "Open Department Members and confirm active people, historical people, position, and call level.",
        "Open Leave and enter or import all leave for the target month.",
        "Open Unit Management and enter or import each person's unit posting for the month.",
        "Open Rota Setup, select included units, confirm rules, and lock the month scope.",
        "Open Rota Template and generate the empty duty template.",
        "Open each day and assign people duty-wise in call order.",
        "Use Safe Auto-Fill only after people, leave, units, and setup are clean.",
        "Open Rota Review and clear open slots, hard blocks, warnings, workload issues, and exchanges.",
        "Open Publish & Export, complete final approval, publish the rota, and download Excel."
      ])}
    </section>

    <section class="analytics-grid guide-grid" id="guide-sections">
      <article class="panel" id="guide-overview">
        <h3>Overview</h3>
        <p>The starting dashboard. Review workload trends and use the shortcuts to begin detailed rota work.</p>
        ${guideBullets(["If Overview cannot load, open Server in the header and choose Check server. A successful check describes the latest connection check; other pages may still be unavailable.", "Use Rota Review to check readiness before final approval in Publish & Export."])}
      </article>
      <article class="panel" id="guide-analysis">
        <h3>Duty Analysis</h3>
        <p>Shows historical duty burden, weekend load, duty categories, postings, promotions, and manual review items.</p>
        ${guideBullets(["Fix invalid names or unmapped duties before trusting historical fairness.", "Open a person profile when a number looks unusual."])}
      </article>
      <article class="panel" id="guide-members">
        <h3>Department Members</h3>
        <p>The master people list. A person must be correct here before they can be safely used in leave, unit posting, and rota assignment.</p>
        ${guideBullets(["Check active status, call level, designation, aliases, and duplicates.", "Historical members should not be used for new monthly duties unless intentionally reactivated."])}
      </article>
      <article class="panel" id="guide-leave">
        <h3>Leave</h3>
        <p>Records who is unavailable and why. Leave affects candidate selection, warnings, hard blocks, and publish readiness.</p>
        ${guideBullets(["Import leave into the correct month.", "Resolve unknown names before generating or reviewing the rota.", "Check leave pressure when many people are unavailable on the same date."])}
      </article>
      <article class="panel" id="guide-units">
        <h3>Unit Management</h3>
        <p>Stores monthly unit postings. Unit availability controls which people are suitable for unit-specific duties.</p>
        ${guideBullets(["Administrators can use Add unit to create a department unit. Open More, then Manage units, to review the unit registry.", "Unit creation and monthly postings are separate: choose the working month before adding or importing postings.", "Import unit postings after member names are clean.", "Resolve unknown units and unknown people.", "Check unit staffing warnings before template generation."])}
      </article>
      <article class="panel" id="guide-rota-setup">
        <h3>Rota Setup</h3>
        <p>Defines the month scope, included units, and configuration used to create the duty template.</p>
        ${guideBullets(["Confirm month, included units, and rules before generating.", "Do not keep changing setup after assignments unless you understand the impact."])}
      </article>
      <article class="panel" id="guide-rota-template">
        <h3>Rota Template</h3>
        <p>The main work area for daily duties. Open a day, review slots under each duty, check allocation statistics, and assign people in call-wise order.</p>
        ${guideBullets(["Look at Main, CB, RC, PAC, and other duty groups separately.", "Unit labels with (3A), (3B), or (3C) are restricted to that matching 3rd-call eligibility subgroup.", "Use Statistics to confirm the split by unit, day, Saturday, Sunday, duty type, call level, and forced review slots.", "Forced review means every unit was hard blocked, so the engine filled the least damaging unit instead of leaving the duty empty.", "Use candidates as guidance; lower priority score means the system prefers that person first.", "Override only with a clear reason.", "Fast mode is useful when a heavy month loads slowly."])}
      </article>
      <article class="panel" id="guide-rota-review">
        <h3>Rota Review</h3>
        <p>The validation dashboard for open slots, warnings, hard blocks, workload balance, and exchange approvals.</p>
        ${guideBullets(["A hard block means fix the rota or enter a justified override.", "Open slots must be assigned before publish.", "If Rota Review does not load, open Server in the header and choose Check server. Ask your department administrator for help if the problem continues."])}
      </article>
      <article class="panel" id="guide-rota-publish">
        <h3>Publish & Export</h3>
        <p>The final approval page. It checks whether the rota is ready, records approval, and exports the Excel output.</p>
        ${guideBullets(["Do not publish with unresolved blockers.", "Warnings should be fixed or intentionally accepted.", "Download Excel only after the final published state is correct."])}
      </article>
    </section>

    <section class="panel wide guide-section" id="guide-admin">
      <h3>Admin Tools</h3>
      <div class="guide-term-grid">
        <div id="guide-rota-rules"><h4>Rota Rules</h4><span>Controls each duty's allowed call levels, restricted eligibility groups, and duty category.</span></div>
        <div id="guide-call-clusters"><h4>Eligibility Groups</h4><span>Creates selected member pools inside a parent call level for special duties such as Schell, PAC, Main Shift, RC Shift, or PB Shift.</span></div>
        <div id="guide-mappings"><h4>Mappings</h4><span>Connects messy imported duty names or member labels to clean system terms.</span></div>
        <div id="guide-imports"><h4>Past Duties</h4><span>Choose the historical month and workbook, then Read Worksheets and Preview Past Duties. Review dates, row actions, warnings and corrections before Apply Reviewed Past Duties. Changing selections requires another preview.</span></div>
        <div id="guide-accounts"><h4>Login Accounts</h4><span>Create accounts with an available role, review the returned status, or issue a recovery code after verifying identity. Available roles include rota board member, HOD and computer admin; only a superadmin can grant superadmin access. The server checks permissions. This page does not offer role-change or activation controls.</span></div>
        <div id="guide-diagnostics"><h4>Diagnostics</h4><span>Review aggregate counts, then expand Shareable diagnostics JSON for support. Personal details, credentials and rule text are excluded from that shared view. Counts do not certify service health or rota readiness.</span></div>
        <div id="guide-limits"><h4>Limits</h4><span>Read each setting's explanation, saved value and validation feedback. Save limits… opens the change review; check the changes, problems and selected month before confirming. This section is available to superadmins.</span></div>
        <div id="guide-compute-settings"><h4>Compute Settings</h4><span>Review Device preferences and the reported readiness before computing. Test Device checks the selected browser device; comparison is a separate step for the selected workload and month. Unavailable or disabled GPU methods are explained on screen. Server computation remains the fallback.</span></div>
        <div id="guide-recycle-bin"><h4>Recycle bin</h4><span>Match the deletion batch, record type and labels before Restore. Conflicts are shown for records that cannot be restored. Delete forever permanently removes that batch from recovery and requires a separate confirmation. Refresh list reloads results without repeating the action.</span></div>
      </div>
    </section>

    <section class="panel wide guide-section" id="guide-terms">
      <h3>Important Terms</h3>
      <div class="guide-term-grid">
        <div><strong>Duty slot</strong><span>One duty requirement on one date that needs one assigned person.</span></div>
        <div><strong>Duty category</strong><span>The category of duty used for counting and grouping. It is not a group of people.</span></div>
        <div><strong>Call level</strong><span>The duty seniority or call category used for matching people to slots.</span></div>
        <div><strong>Eligibility group</strong><span>A selected member pool inside one parent call level for special restricted duties.</span></div>
        <div><strong>Unit posting</strong><span>Where a person is posted for the selected month.</span></div>
        <div><strong>Candidate</strong><span>A person suggested by the system as suitable for a slot, based on unit posting, call level, eligibility group, leave, rest, and workload.</span></div>
        <div><strong>Priority score</strong><span>The ranking number beside a suggested member. Lower is better. The system adds penalty points for same weekday/weekend duty load, total month duties, 24-hour duties, rest concerns, staffing pressure, and override needs.</span></div>
        <div><strong>Safe</strong><span>A suggested member with no known person-specific leave, rest, call-level, subgroup, or validation blocker for that slot.</span></div>
        <div><strong>Needs Review</strong><span>A suggested member may be usable, but the board must review a warning such as pending leave, staffing pressure, or another soft concern.</span></div>
        <div><strong>Blocked</strong><span>A suggested member has a hard conflict such as approved leave, same-day duty, post-24hr rest block, or a validation error. Do not use unless the system allows an override and the board records a reason.</span></div>
        <div><strong>Hard blocked</strong><span>A slot or review item has a serious rule conflict. It normally stops final publish until fixed. Examples include no eligible members, too few available members, hard safety thresholds, wrong call level, or wrong eligibility subgroup.</span></div>
        <div><strong>Forced review slot</strong><span>A generated template slot where all units were hard blocked, but the engine still filled the fairest least-damaging unit so the rota sheet has no empty duty cell.</span></div>
        <div><strong>Warning</strong><span>A softer problem that needs review but may be accepted with judgment.</span></div>
        <div><strong>Override</strong><span>A deliberate decision to keep an assignment despite a rule concern. The reason should be clear enough for another board member to understand later.</span></div>
        <div><strong>Safe Auto-Fill</strong><span>Automatic draft assignment that avoids known unsafe choices where possible.</span></div>
      </div>
    </section>

    <section class="panel wide guide-section" id="guide-suggestions">
      <h3>Suggested Members, Score, And Hard Blocks</h3>
      <p>In the rota day popup, suggested members are only a decision aid. The board still has to decide and save the assignment.</p>
      ${guideSteps([
        "The system first finds people posted to the same unit on the slot date.",
        "It then applies the duty rule: allowed call level, eligibility group, and excluded group.",
        "It separates people into Safe, Needs Review, and Blocked.",
        "It calculates a priority score. Lower score means better suggested order.",
        "The strongest current fairness rule is same weekday/weekend load. For a Friday slot, people with fewer weekday duties rank higher. For a Saturday or Sunday slot, people with fewer weekend duties rank higher.",
        "After that, the score also considers total monthly duties, 24-hour duties, weekend 24-hour duties, same duty category, same campus, rest gap, staffing pressure, and override needs.",
        "Use Safe candidates first. Review candidates need board judgment and usually an override reason. Blocked candidates should normally be avoided.",
        "Hard blocked slots must be fixed before publish unless the workflow explicitly allows a justified override."
      ])}
    </section>

    <section class="analytics-grid guide-grid" id="guide-problems">
      <article class="panel">
        <h3>Common Problems</h3>
        ${guideBullets([
          "Page keeps loading: keep your working tab open to protect unsaved entries. Open Server in the header and choose Check server. If the problem continues, ask your department administrator for help.",
          "Person is missing: open Department Members and confirm active status and spelling.",
          "Wrong call level: update the member call level before assigning duties.",
          "No candidates: check leave, unit posting, call level, and rota setup scope.",
          "Publish disabled: open Rota Review and clear blockers first."
        ])}
      </article>
      <article class="panel">
        <h3>Do Not Do</h3>
        ${guideBullets([
          "Do not publish with unresolved hard blocks or unreviewed forced slots.",
          "Do not import files into the wrong month.",
          "Do not clear generated draft duties casually.",
          "Do not change rota rules mid-month without board agreement.",
          "Do not assume Safe Auto-Fill completed every slot correctly."
        ])}
      </article>
    </section>

    <section class="panel wide guide-section" id="guide-checklist">
      <h3>Final Monthly Checklist</h3>
      ${guideSteps([
        "Members checked.",
        "Leave imported and unresolved rows fixed.",
        "Unit postings imported and unresolved rows fixed.",
        "Rota setup confirmed.",
        "Template generated.",
        "Duty slots assigned call-wise under each duty.",
        "Rota Review warnings and blockers handled.",
        "Exchange requests approved or rejected.",
        "Publish checklist passed.",
        "Final Excel exported."
      ])}
    </section>
  `;
}

async function loadMappings(preserveDrafts = false, contextCurrent: () => boolean = () => true): Promise<boolean> {
  const sequence = ++mappingLoadSequence;
  const account = currentUser;
  const current = () => sequence === mappingLoadSequence && account === currentUser && contextCurrent();
  try {
    const [nextOptions, nextMappings] = await Promise.all([getMappingOptions(), getMappings()]);
    if (!current()) return false;
    options = nextOptions;
    if (preserveDrafts) resetMappingReferenceDetails();
    if (preserveDrafts) {
      const drafts = new Map(mappings.filter(mapping => mappingDraftIds.has(mapping.id)).map(mapping => [mapping.id, mapping]));
      mappings = nextMappings.map(mapping => {
        const draft = drafts.get(mapping.id);
        drafts.delete(mapping.id);
        return draft ? {...mapping, target_key: draft.target_key, target_label: draft.target_label, status: draft.status, notes: draft.notes} : mapping;
      }).concat([...drafts.values()]);
    } else {
      mappings = nextMappings;
      mappingDraftIds.clear();
    }
    mappingLoadError = '';
    mappingScanConfirmed = false;
  } catch (error) {
    if (!current()) return false;
    mappingLoadError = error instanceof Error ? error.message : "Failed to load admin mappings";
  }
  return true;
}

function updateNavigationState(selectedView: string) {
  const mobilePrimaryViews = new Set(MOBILE_PRIMARY_VIEWS);
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((item) => {
    const isSelected = item.dataset.view === selectedView;
    item.classList.toggle("active", isSelected);
    if (isSelected) {
      item.setAttribute("aria-current", "page");
    } else {
      item.removeAttribute("aria-current");
    }
  });
  const moreButton = document.querySelector<HTMLButtonElement>("#mobile-more");
  const moreActive = !mobilePrimaryViews.has(selectedView);
  moreButton?.classList.toggle("active", moreActive);
  if (moreActive) {
    moreButton?.setAttribute("aria-current", "page");
  } else {
    moreButton?.removeAttribute("aria-current");
  }
}

/** Marks a screen as current without loading it, for flows that render it themselves. */
function showView(view: string) {
  interruptWorkflowRead();
  activeView = view;
  viewSeq++;
  updateNavigationState(view);
  const monthField = document.querySelector<HTMLElement>("#working-month-field");
  if (monthField) monthField.hidden = !MONTH_VIEWS.has(view);
}

/** Reveal a known public guide section without replacing the guide or its route. */
function revealGuideSection(): boolean {
  if (activeView !== 'user-guide' || !viewRoot?.isConnected) return false;
  const id = guideSectionFromHash(window.location.hash);
  if (!id) return false;
  const section = document.getElementById(id);
  if (!section || !viewRoot.contains(section)) return false;
  const heading = section.querySelector<HTMLElement>('h3, h4') ?? section;
  cancelScrollRestore?.();
  heading.tabIndex = -1;
  heading.focus({preventScroll: true});
  section.scrollIntoView({block: 'start', behavior: 'instant'});
  return true;
}

/** Explain the existing Overview fallback without exposing arbitrary URL content. */
function updateRouteAvailabilityNotice(requested?: string) {
  const host = document.getElementById("route-availability-notice");
  if (!host) return;
  const unavailable = Boolean(requested && !visibleNavItems().some(item => item.view === requested));
  host.hidden = !unavailable;
  if (!unavailable) { host.replaceChildren(); return; }
  const known = NAV_ITEMS.some(item => item.view === requested);
  host.innerHTML = nextStep({
    tone: "info",
    title: known ? "This section is not available for your account" : "This link is unavailable",
    body: "Overview is shown below. Use the navigation to open an available section.",
    actionHtml: '<button type="button" class="icon-button" data-route-overview>Continue to Overview</button>',
  });
  host.querySelector<HTMLButtonElement>("[data-route-overview]")!.onclick = () => {
    if (host.isConnected && !host.hidden && currentUser) navigateToView("overview");
  };
}

/** Switch visible screens using the existing hash route and in-memory context. */
function navigateToView(selectedView: string, historyMode: "push" | "replace" = "push") {
  const unavailableView = visibleNavItems().some(item => item.view === selectedView) ? undefined : selectedView;
  if (!visibleNavItems().some(item => item.view === selectedView)) {
    selectedView = 'overview';
    historyMode = 'replace';
  }
  // Leaving (or reloading) Rota Rules with unsaved edits asks first; the edits live only on that page.
  if (activeView === "ot-calendars") {
    if (otCalendarIsSaving()) {
      showToast("Wait for the reviewed OT calendar save to finish before leaving this page.");
      writeRoute(activeView, true);
      return;
    }
    if (otCalendarHasUnsavedChanges() && !window.confirm("You have unsaved OT calendar changes. Leave this page and discard them?")) {
      updateNavigationState(activeView);
      writeRoute(activeView, true);
      return;
    }
    disposeOtCalendarPage();
  }
  if (activeView === "rota-rules" && rotaRulesHasUnsavedChanges()
      && !window.confirm("You have unsaved rota rule changes. Leave this page and discard them?")) {
    updateNavigationState(activeView);
    writeRoute(activeView, true);
    return;
  }
  // Same guard for the Limits page, whose edits also live only on that page.
  if (activeView === "limits" && selectedView !== "limits" && limitsHasUnsavedChanges()
      && !window.confirm("You have unsaved limit changes. Leave this page and discard them?")) {
    updateNavigationState(activeView);
    writeRoute(activeView, true);
    return;
  }
  closeRotaDayModal();
  updateRouteAvailabilityNotice(unavailableView);
  if (activeView === 'members') {
    const filterPanel = viewRoot?.querySelector<HTMLDetailsElement>('#member-filter-panel');
    if (filterPanel) memberFilterPanelOpen = filterPanel.open;
    const addPanel = viewRoot?.querySelector<HTMLDetailsElement>('#member-add-panel');
    if (addPanel) memberAddPanelOpen = addPanel.open;
    const memberName = viewRoot?.querySelector<HTMLInputElement>('#new-member-name');
    if (memberName) memberAddDraft = memberName.value;
  }
  if (selectedView !== activeView) viewScrollPositions.set(activeView, {x: window.scrollX, y: window.scrollY});
  cancelScrollRestore?.();
  interruptWorkflowRead();
  if (selectedView !== "mappings") resetMappingReferenceDetails();
  activeView = selectedView;
  viewSeq++;
  writeRoute(selectedView, historyMode === 'replace');
  updateNavigationState(selectedView);
  closeSidebarOnMobile();
  closeMobileMoreMenu();
  const monthField = document.querySelector<HTMLElement>("#working-month-field");
  if (monthField) monthField.hidden = !MONTH_VIEWS.has(selectedView);
  // Focus the stable destination heading once, never on background polling or filter refresh.
  if (sectionTitle && !document.querySelector('dialog[open]')) {
    sectionTitle.tabIndex = -1;
    sectionTitle.focus({ preventScroll: true });
  }
  // Paint the destination immediately so the previous page never lingers while data loads.
  const item = NAV_ITEMS.find((nav) => nav.view === selectedView);
  if (item && viewRoot && selectedView !== "user-guide") {
    setHeader(item.label, item.label);
    viewRoot.innerHTML = pageSkeleton(item.label);
  }
  // The tracker refreshes after a workflow page has loaded (see the renderers), never in
  // parallel with it: on a new month both requests would race to create the rota period.
  if (selectedView === "mappings") {
    void loadMappings().then(loaded => { if (loaded && activeView === "mappings") renderMappings(); });
  } else if (selectedView === "imports") {
    void renderImports();
  } else if (selectedView === "analysis") {
    void renderAnalysis();
  } else if (selectedView === "members") {
    void renderMembers();
  } else if (selectedView === "leave") {
    void renderLeave();
  } else if (selectedView === "units") {
    void renderUnitManagement(true);
  } else if (selectedView === "rota-setup") {
    void renderRotaSetup().finally(() => void refreshWorkflowTracker());
  } else if (selectedView === "rota-template") {
    void renderRotaTemplate().finally(() => void refreshWorkflowTracker());
  } else if (selectedView === "rota-review") {
    void renderRotaReview().finally(() => void refreshWorkflowTracker());
  } else if (selectedView === "rota-publish") {
    void renderRotaPublish().finally(() => void refreshWorkflowTracker());
  } else if (selectedView === "user-guide") {
    renderUserGuide();
  } else if (selectedView === "rota-rules") {
    void renderRotaRules();
  } else if (selectedView === "limits") {
    void renderLimits();
  } else if (selectedView === "call-clusters") {
    void renderCallClusters();
  } else if (selectedView === "accounts") {
    void renderAccounts();
  } else if (selectedView === "compute-settings" && isAdminUser()) {
    if (viewRoot) { const host = document.createElement("section"); viewRoot.replaceChildren(host); void renderComputeSettings(host); }
  } else if (selectedView === "ot-calendars" && isAdminUser()) {
    if (viewRoot) { const host = document.createElement("section"); viewRoot.replaceChildren(host); void renderOtCalendar(host); }
  } else if (selectedView === "diagnostics") {
    void renderDiagnostics();
  } else if (selectedView === "recycle-bin" && isAdminUser()) {
    if (viewRoot) {
      setHeader("Admin tools", "Recycle bin");
      const host = document.createElement('section');
      host.innerHTML = pageSkeleton('Recycle bin');
      viewRoot.replaceChildren(host);
      void import('./recycle-bin').then(module => {
        if (host.isConnected && activeView === 'recycle-bin') return module.renderRecycleBin(host);
      }).catch(error => {
        if (!host.isConnected) return;
        host.innerHTML = emptyState({title:'Recycle bin could not load',body:error instanceof Error?error.message:'Try this section again.',tone:'danger',actionHtml:'<button type="button" data-view-shortcut="recycle-bin">Try again</button>'});
      });
    }
  } else {
    void renderOverview();
  }
  if (viewRoot && !revealGuideSection()) {
    const navigation = viewSeq;
    cancelScrollRestore = restoreViewScroll(viewRoot, viewScrollPositions.get(selectedView) || {x: 0, y: 0}, () => navigation === viewSeq);
  }
}

function bindNavigation() {
  document.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      navigateToView(button.dataset.view ?? "overview");
    });
  });
}

/**
 * Registers handlers for the current shell. Aborting the prior document subscriptions
 * prevents repeated sign-in from multiplying mutations; viewRoot is replaced with its shell.
 */
let viewEventController: AbortController | undefined;
function bindViewEvents() {
  viewEventController?.abort();
  viewEventController = new AbortController();
  const signal = viewEventController.signal;
  bindLeaveCalendarFocus(viewRoot, signal);
  bindUnitModalAccessibility(viewRoot, closeUnitModal, signal);
  document.querySelector<HTMLAnchorElement>('.skip-link')?.addEventListener('click', event => {
    event.preventDefault();
    if (!sectionTitle) return;
    sectionTitle.tabIndex = -1;
    sectionTitle.focus({ preventScroll: true });
    sectionTitle.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, { signal });
  const pendingPasswordForms = new WeakSet<HTMLFormElement>();
  const pendingProfileForms = new WeakSet<HTMLFormElement>();
  document.addEventListener("submit", async (event) => {
    const form = event.target as HTMLFormElement;
    if (form.id === "profile-form") {
      event.preventDefault();
      const dialog = form.closest<HTMLElement>("#profile-modal");
      const operator = currentUser;
      const alive = () => !signal.aborted && Boolean(operator) && currentUser === operator && form.isConnected && dialog?.isConnected && document.querySelector("#profile-modal") === dialog && dialog.querySelector("#profile-form") === form;
      const btn = form.querySelector<HTMLButtonElement>("#profile-submit");
      if (pendingProfileForms.has(form) || btn?.disabled || !alive()) return;
      const displayName = form.querySelector<HTMLInputElement>("#profile-display-name")?.value.trim() ?? "";
      const email = form.querySelector<HTMLInputElement>("#profile-email")?.value.trim() ?? "";
      const message = form.querySelector<HTMLParagraphElement>("#profile-message");
      if (!displayName) {
        if (message) message.textContent = "Display name is required.";
        return;
      }
      pendingProfileForms.add(form);
      if (message) message.textContent = "";
      form.setAttribute("aria-busy", "true");
      setButtonLoading(btn, true, "Save Profile");
      try {
        const updatedUser = await updateCurrentUserProfile({
          display_name: displayName,
          email: email || null,
        });
        if (!alive()) return;
        currentUser = updatedUser;
        closeProfileModal();
        showToast("Profile updated", "success");
      } catch (error) {
        if (!alive()) return;
        if (message) message.textContent = error instanceof Error ? error.message : "Failed to update profile";
        resetButton(btn);
      } finally {
        pendingProfileForms.delete(form);
        if (alive()) form.removeAttribute("aria-busy");
      }
      return;
    }
    if (form.id !== "change-password-form") return;
    event.preventDefault();
    const dialog = form.closest<HTMLElement>("#change-password-modal");
    const operator = currentUser;
    const alive = () => !signal.aborted && Boolean(operator) && currentUser === operator && form.isConnected && dialog?.isConnected && document.querySelector("#change-password-modal") === dialog && dialog.querySelector("#change-password-form") === form;
    const btn = form.querySelector<HTMLButtonElement>("#change-password-submit");
    if (pendingPasswordForms.has(form) || btn?.disabled || !alive()) return;
    const currentPassword = form.querySelector<HTMLInputElement>("#current-password")?.value ?? "";
    const newPassword = form.querySelector<HTMLInputElement>("#new-password")?.value ?? "";
    const confirmPassword = form.querySelector<HTMLInputElement>("#confirm-password")?.value ?? "";
    const message = form.querySelector<HTMLParagraphElement>("#change-password-message");
    if (!currentPassword || !newPassword || !confirmPassword) {
      if (message) message.textContent = "Please complete all password fields.";
      return;
    }
    if (newPassword.length < 8) {
      if (message) message.textContent = "New password must be at least 8 characters.";
      return;
    }
    if (newPassword !== confirmPassword) {
      if (message) message.textContent = "New password and confirmation do not match.";
      return;
    }
    pendingPasswordForms.add(form);
    setButtonLoading(btn, true, "Save Password");
    form.setAttribute("aria-busy", "true");
    try {
      await changePassword(currentPassword, newPassword);
      if (!alive()) return;
      closeChangePasswordModal();
      showToast("Password changed", "success");
    } catch (error) {
      if (!alive()) return;
      if (message) message.textContent = error instanceof Error ? error.message : "Failed to change password";
      resetButton(btn);
    } finally {
      pendingPasswordForms.delete(form);
      if (alive()) form.removeAttribute("aria-busy");
    }
  }, { signal });

  viewRoot?.addEventListener("submit", async (event) => {
    const form = event.target as HTMLFormElement;
    if (form.id === "account-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("#create-account");
      if (btn?.disabled || !form.isConnected) return;
      const submittedView = viewSeq;
      const operator = currentUser;
      const submittedRender = renderSeq;
      const current = () => !signal.aborted && operator === currentUser && submittedView === viewSeq && submittedRender === renderSeq && activeView === 'accounts' && form.isConnected;
      const username = form.querySelector<HTMLInputElement>("#account-username")?.value ?? "";
      const display_name = form.querySelector<HTMLInputElement>("#account-display")?.value ?? "";
      const password = form.querySelector<HTMLInputElement>("#account-password")?.value ?? "";
      const role = form.querySelector<HTMLSelectElement>("#account-role")?.value ?? "rota_board_member";
      if (!username || !password) {
        showToast("Username and password are required", "warning");
        return;
      }
      const createStatus = form.querySelector<HTMLElement>('[data-account-create-status]');
      if (createStatus) { createStatus.hidden = false; createStatus.setAttribute('role', 'status'); createStatus.textContent = `Creating account ${username}…`; }
      setButtonLoading(btn, true, "Create");
      form.setAttribute('aria-busy', 'true');
      try {
        await createUserAccount({ username, display_name, password, role });
        if (!current()) return;
        showToast("Account created", "success");
        await renderAccounts(true);
      } catch (error) {
        if (!current()) return;
        if (createStatus) {
          createStatus.setAttribute('role', 'alert');
          createStatus.textContent = `${error instanceof Error ? error.message : "Failed to create account"} The request was not confirmed. Your entries are retained; check the account list before submitting again.`;
        }
        showToast(error instanceof Error ? error.message : "Failed to create account", "error");
        resetButton(btn);
      } finally {
        if (current()) form.removeAttribute('aria-busy');
      }
      return;
    }
    if (form.id === "call-cluster-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("#save-call-cluster");
      if (btn?.disabled || !form.isConnected) return;
      const operator = currentUser, submittedView = viewSeq, submittedRender = renderSeq;
      const current = () => operator === currentUser && submittedView === viewSeq && submittedRender === renderSeq && activeView === "call-clusters" && form.isConnected;
      const clusterId = form.querySelector<HTMLInputElement>("#call-cluster-id")?.value ?? "";
      const payload = {
        name: form.querySelector<HTMLInputElement>("#call-cluster-name")?.value.trim() ?? "",
        ...(clusterId && activeCallCluster?.key ? { key: activeCallCluster.key } : {}),
        call_level: form.querySelector<HTMLSelectElement>("#call-cluster-level")?.value.trim() ?? "",
        description: form.querySelector<HTMLInputElement>("#call-cluster-description")?.value.trim() || null,
        active: Boolean(form.querySelector<HTMLInputElement>("#call-cluster-active")?.checked),
      };
      if (!payload.name || !payload.call_level) {
        showToast("Group name and parent call are required", "warning");
        return;
      }
      setButtonLoading(btn, true, clusterId ? "Save Group" : "Create Group");
      const unlock = lockCallClusterForms();
      try {
        const savedCluster = clusterId
          ? await updateCallCluster(clusterId, payload)
          : await createCallCluster(payload);
        if (!current()) return;
        activeCallCluster = savedCluster;
        showToast("Eligibility group saved", "success");
        await renderCallClusters(false, "Eligibility group saved.");
      } catch (error) {
        if (!current()) return;
        showToast(error instanceof Error ? error.message : "Failed to save eligibility group", "error");
        unlock();
        resetButton(btn);
      }
      return;
    }
    if (form.id === "call-cluster-members-form") {
      event.preventDefault();
      if (!activeCallCluster) return;
      const btn = form.querySelector<HTMLButtonElement>("#save-call-cluster-members");
      if (btn?.disabled || !form.isConnected) return;
      const operator = currentUser, submittedView = viewSeq, submittedRender = renderSeq;
      const clusterId = activeCallCluster.id;
      const current = () => operator === currentUser && submittedView === viewSeq && submittedRender === renderSeq && activeView === "call-clusters" && form.isConnected;
      const effectiveFrom = form.querySelector<HTMLInputElement>("#cluster-effective-from")?.value || new Date().toISOString().slice(0, 10);
      const selectedMembers = Array.from(form.querySelectorAll<HTMLInputElement>("[data-cluster-member]:checked"))
        .map((input) => ({
          person_id: input.dataset.clusterMember ?? "",
          effective_from: effectiveFrom,
          effective_to: null,
          notes: null,
        }))
        .filter((member) => member.person_id);
      setButtonLoading(btn, true, "Save Members");
      const unlock = lockCallClusterForms();
      try {
        const savedCluster = await updateCallClusterMembers(clusterId, selectedMembers);
        if (!current()) return;
        activeCallCluster = savedCluster;
        showToast("Group members saved", "success");
        await renderCallClusters(false, "Group members saved.");
      } catch (error) {
        if (!current()) return;
        showToast(error instanceof Error ? error.message : "Failed to save group members", "error");
        unlock();
        resetButton(btn);
      }
      return;
    }
    if (form.id === "rota-setup-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("#save-rota-setup");
      const includedUnitIds: string[] = [];
      const excludedUnitIds: string[] = [];
      form.querySelectorAll<HTMLSelectElement>("[data-scope-unit]").forEach((select) => {
        const unitId = select.dataset.scopeUnit;
        if (!unitId) return;
        if (select.value === "included") includedUnitIds.push(unitId);
        if (select.value === "excluded") excludedUnitIds.push(unitId);
      });
      setButtonLoading(btn, true, "Save Scope");
      try {
        rotaSetup = await updateRotaSetupScope(rotaSetupMonth, {
          included_unit_ids: includedUnitIds,
          excluded_unit_ids: excludedUnitIds,
          include_excluded_units_in_safety: Boolean(form.querySelector<HTMLInputElement>("#scope-safety-excluded")?.checked),
          is_locked: Boolean(form.querySelector<HTMLInputElement>("#scope-locked")?.checked),
          lock_reason: form.querySelector<HTMLInputElement>("#scope-lock-reason")?.value || null,
        });
        showToast("Rota setup saved", "success");
        await renderRotaSetup();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to save rota setup", "error");
        resetButton(btn);
      }
      return;
    }
    if (form.id === "rota-template-form") {
      event.preventDefault();
      const submitter = event instanceof SubmitEvent ? event.submitter : null;
      const btn = submitter instanceof HTMLButtonElement
        ? submitter
        : form.querySelector<HTMLButtonElement>("#generate-rota-template");
      const dutyKeys = Array.from(form.querySelectorAll<HTMLInputElement>("[data-template-duty]"))
        .filter((input) => input.checked)
        .map((input) => input.dataset.templateDuty)
        .filter((value): value is string => Boolean(value));
      if (!dutyKeys.length) {
        showToast("Select at least one duty type", "warning");
        return;
      }
      await openRotaCompute(rotaTemplateMonth, isAdminUser(), () => {
        rejectedRotaCandidates.clear(); void renderRotaTemplate();
      }, {
        duty_keys: dutyKeys,
        starts_on: form.querySelector<HTMLInputElement>("#template-start")?.value || null,
        ends_on: form.querySelector<HTMLInputElement>("#template-end")?.value || null,
        include_weekdays: Boolean(form.querySelector<HTMLInputElement>("#template-weekdays")?.checked),
        include_weekends: Boolean(form.querySelector<HTMLInputElement>("#template-weekends")?.checked),
        replace_existing: Boolean(form.querySelector<HTMLInputElement>("#template-replace")?.checked),
        allocation_fairness_policy: form.querySelector<HTMLSelectElement>("#template-fairness-policy")?.value || "hybrid",
      });
      resetButton(btn);
      return;
    }
    if (form.id === "rota-exchange-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const assignmentId = form.querySelector<HTMLSelectElement>("#exchange-assignment")?.value ?? "";
      const toPersonId = form.querySelector<HTMLSelectElement>("#exchange-target")?.value ?? "";
      const reason = form.querySelector<HTMLInputElement>("#exchange-reason")?.value.trim() ?? "";
      if (!assignmentId || !toPersonId || !reason) {
        showToast("Assignment, new member, and reason are required", "warning");
        return;
      }
      const candidate = rotaReview ? exchangeCandidateForTarget(rotaReview, toPersonId) : null;
      if (candidate?.candidate_status === "blocked" && !confirmAction("This exchange target is blocked by the current checks. Request it anyway for audit review?")) {
        return;
      }
      if (candidate?.candidate_status === "needs_review" && !confirmAction("This exchange target needs board review. Continue creating the exchange request?")) {
        return;
      }
      setButtonLoading(btn, true, "Request Exchange");
      try {
        const exchange = await requestRotaExchange({
          assignment_id: assignmentId,
          to_person_id: toPersonId,
          reason,
        });
        showToast(`Exchange request saved: ${exchangeStatusLabel(exchange.status)}`, "success");
        await renderRotaReview();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to request exchange", "error");
        resetButton(btn);
      }
      return;
    }
    if (form.id === "rota-publish-form") {
      event.preventDefault();
      if (pendingPublishForms.has(form)) return;
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const confirmWarnings = Boolean(form.querySelector<HTMLInputElement>("#publish-confirm-warnings")?.checked);
      const approvalNote = form.querySelector<HTMLTextAreaElement>("#publish-approval-note")?.value.trim() ?? "";
      if (!approvalNote) {
        showToast("Approval note is required", "warning");
        const note = form.querySelector<HTMLTextAreaElement>("#publish-approval-note");
        note?.setAttribute("aria-invalid", "true");
        note?.focus();
        return;
      }
      const submittedMonth = rotaPublishMonth, operator = currentUser;
      const current = () => operator === currentUser && activeView === "rota-publish" && rotaPublishMonth === submittedMonth && form.isConnected;
      if (!confirmAction(`Publish ${formatMonth(submittedMonth)} as final?`)) return;
      pendingPublishForms.add(form);
      form.setAttribute("aria-busy", "true");
      setButtonLoading(btn, true, "Publish Final Rota");
      try {
        const result = await publishRotaMonth(submittedMonth, {
          confirm_warnings: confirmWarnings,
          approval_note: approvalNote,
        });
        if (!current()) return;
        rotaPublish = result;
        showToast("Final rota published", "success");
        await renderRotaPublish(true);
      } catch (error) {
        if (!current()) return;
        showToast(error instanceof Error ? error.message : "Failed to publish rota", "error");
        resetButton(btn);
      } finally {
        pendingPublishForms.delete(form);
        form.removeAttribute("aria-busy");
      }
      return;
    }
    if (form.id === "create-member-form") {
      event.preventDefault();
      if (memberCreatePending) return;
      const input = form.querySelector<HTMLInputElement>("#new-member-name");
      const name = input?.value.trim() ?? "";
      if (!name) {
        showToast("Please enter a member name", "warning");
        return;
      }
      const operation = { name };
      const submittedView = viewSeq;
      memberCreatePending = operation;
      syncMemberCreateControls();
      try {
        await createMemberChecked(name, () => memberCreatePending === operation && activeView === 'members' && viewSeq === submittedView);
        if (memberCreatePending !== operation) return;
        if (memberAddDraft.trim() === name) memberAddDraft = "";
        if (input?.value.trim() === name) input.value = "";
        showToast(`Member "${name}" created`, "success");
        if (activeView === 'members') {
          const focusedInput = viewRoot?.querySelector<HTMLInputElement>('#new-member-name');
          const selection = focusedInput && document.activeElement === focusedInput
            ? { start: focusedInput.selectionStart, end: focusedInput.selectionEnd, direction: focusedInput.selectionDirection }
            : null;
          const requestedView = viewSeq;
          const refresh = renderMembers();
          const requestedRender = renderSeq;
          await refresh;
          if (selection && memberCreatePending === operation && requestedView === viewSeq && requestedRender === renderSeq && activeView === 'members' && document.activeElement === document.body) {
            const restoredInput = viewRoot?.querySelector<HTMLInputElement>('#new-member-name');
            restoredInput?.focus({ preventScroll: true });
            if (selection.start !== null && selection.end !== null) restoredInput?.setSelectionRange(selection.start, selection.end, selection.direction ?? undefined);
          }
        }
      } catch (error) {
        if (memberCreatePending !== operation) return;
        if ((error as Error).message !== CANCELLED) {
          showToast(error instanceof Error ? error.message : "Failed to create member", "error");
        }
      } finally {
        if (memberCreatePending === operation) {
          memberCreatePending = null;
          syncMemberCreateControls();
        }
      }
      return;
    }
    if (form.id === "leave-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const personId = form.querySelector<HTMLSelectElement>("#leave-person")?.value ?? "";
      const startsOn = form.querySelector<HTMLInputElement>("#leave-start")?.value ?? "";
      const endsOn = form.querySelector<HTMLInputElement>("#leave-end")?.value ?? "";
      const leaveSlot = form.querySelector<HTMLSelectElement>("#leave-slot")?.value ?? "FULL_DAY";
      const leaveType = form.querySelector<HTMLSelectElement>("#leave-type")?.value ?? "ANNUAL_LEAVE";
      const status = form.querySelector<HTMLSelectElement>("#leave-status")?.value ?? "approved";
      const notes = form.querySelector<HTMLInputElement>("#leave-notes")?.value ?? "";
      if (!personId || !startsOn || !endsOn) {
        showToast("Member and leave dates are required", "warning");
        return;
      }
      setButtonLoading(btn, true, "Add Leave");
      try {
        await createLeaveRequest({
          person_id: personId,
          starts_on: startsOn,
          ends_on: endsOn,
          leave_slot: leaveSlot,
          leave_type: leaveType,
          status,
          notes: notes || null,
        });
        showToast("Leave added", "success");
        await renderLeave();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to add leave", "error");
        resetButton(btn);
      }
      return;
    }
    if (form.id === "leave-import-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const file = form.querySelector<HTMLInputElement>("#leave-import-file")?.files?.[0];
      if (!file) {
        showToast("Choose a CSV or XLSX leave file first", "warning");
        return;
      }
      setButtonLoading(btn, true, "Preview File");
      try {
        leaveImportFile = file;
        leaveImportPreview = await previewLeaveImport(leaveMonth, file);
        dutyImpacts(leaveImportPreview.affected_duties);
        otImpact(leaveImportPreview.ot_impact);
        showToast("Leave import preview ready", "success");
        await renderLeave();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to preview leave file", "error");
        resetButton(btn);
      }
      return;
    }
    if (form.id === "unit-import-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const file = form.querySelector<HTMLInputElement>("#unit-import-file")?.files?.[0];
      unitImportReplaceExisting = form.querySelector<HTMLInputElement>("#unit-import-replace")?.checked ?? false;
      if (!file) {
        showToast("Choose a unitwise XLSX or text file first", "warning");
        return;
      }
      setButtonLoading(btn, true, "Preview File");
      try {
        unitImportFile = file;
        unitImportResolutions = {};
        unitImportPreview = await previewUnitAssignmentImport(
          unitMonth,
          file,
          unitImportReplaceExisting,
          unitImportResolutions,
        );
        setPage(UNIT_IMPORT_TABLE_ID, 0);
        showToast("Unit assignment import preview ready", "success");
        await preserveViewport(() => renderUnitManagement());
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to preview unitwise file", "error");
        resetButton(btn);
      }
      return;
    }
    if (form.id === "unit-settings-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const unitId = form.dataset.unitId ?? "";
      const minimumFreePeople = Number(form.querySelector<HTMLInputElement>("#unit-minimum-free-people")?.value ?? 0);
      if (!unitId) return;
      if (!Number.isFinite(minimumFreePeople) || minimumFreePeople < 0) {
        showToast("Minimum free people must be zero or more", "warning");
        return;
      }
      const callMinimums = Array.from(form.querySelectorAll<HTMLInputElement>("[data-unit-call-minimum]")).map((input) => ({
        call_level: input.dataset.unitCallMinimum ?? "",
        minimum_free_people: Math.floor(Number(input.value ?? 0)),
        max_allowed: Math.floor(Number(input.max ?? 0)),
      }));
      const invalidCallMinimum = callMinimums.find(
        (row) =>
          !row.call_level ||
          !Number.isFinite(row.minimum_free_people) ||
          row.minimum_free_people < 0 ||
          row.minimum_free_people > row.max_allowed,
      );
      if (invalidCallMinimum) {
        showToast("Call-wise minimum cannot be negative or greater than assigned members in that unit/call", "warning");
        return;
      }
      if (!btn) return;
      const settingsAccount = currentUser, settingsView = viewSeq, settingsRender = renderSeq;
      const settingsMonth = unitManagement?.month, settingsRoot = viewRoot;
      const settingsModal = form.closest("#unit-management-modal");
      const current = () => settingsAccount === currentUser && activeView === "units"
        && viewSeq === settingsView && renderSeq === settingsRender && viewRoot === settingsRoot
        && Boolean(settingsRoot?.isConnected) && form.isConnected && unitMonth === settingsMonth
        && unitModalUnitId === unitId && settingsModal === document.querySelector("#unit-management-modal");
      await saveUnitSettingsWithRecovery(form, btn, {
        current,
        save: () => updateUnitSettings(unitId, {
          minimum_free_people: Math.floor(minimumFreePeople),
          call_minimums: callMinimums.map((row) => ({
            call_level: row.call_level,
            minimum_free_people: row.minimum_free_people,
          })),
        }, settingsMonth),
        confirmed: () => { if (settingsAccount === currentUser) invalidateUnitManagementCache(); },
        read: async () => {
          const settingsReadGeneration = ++unitLoadSeq;
          const result = await getUnitManagementMonth(settingsMonth!);
          if (result.month !== settingsMonth)
            throw new Error("The unit report returned a different month. Retry saved rules refresh.");
          if (settingsReadGeneration !== unitLoadSeq)
            throw new Error("A newer unit refresh started. Retry saved rules refresh.");
          return result;
        },
        commit: (result) => {
          unitManagement = result;
          units = result.units;
          unitAssignments = result.assignments;
          unitManagementLoadedMonth = settingsMonth!;
          unitManagementConfirmedAt = Date.now();
          unitManagementRefreshError = "";
          refreshUnitBoardReadback();
          refreshUnitModalReadback(unitId, form);
        },
        refreshed: () => {
          showToast("Unit call-wise rules saved", "success");
          openUnitModal(unitId);
        },
      });
      return;
    }
    if (form.id === "unit-assignment-form") {
      event.preventDefault();
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const formValues = unitAssignmentPayloadFromForm(form);
      const isSpecialPosting = SPECIAL_UNIT_POSTING_KEYS.has(formValues.posting_type);
      if (!formValues.person_id || !formValues.posting_type || !formValues.starts_on || (!isSpecialPosting && !formValues.unit_id)) {
        showToast(isSpecialPosting ? "Member, posting, and start date are required" : "Member, unit, posting, and start date are required", "warning");
        return;
      }
      setButtonLoading(btn, true, "Add Assignment");
      try {
        const payload = {
          person_id: formValues.person_id,
          unit_id: isSpecialPosting ? null : formValues.unit_id,
          posting_type: formValues.posting_type,
          starts_on: formValues.starts_on,
          ends_on: formValues.ends_on || null,
          notes: formValues.notes || null,
        };
        await createUnitAssignment(payload);
        showToast("Unit assignment added", "success");
        unitModalUnitId = payload.unit_id;
        unitModalSpecialPostingType = isSpecialPosting ? payload.posting_type : null;
        unitEditingAssignmentId = null;
        invalidateUnitManagementCache();
        await preserveViewport(() => renderUnitManagement(true));
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to save unit assignment", "error");
        resetButton(btn);
      }
      return;
    }
    if (form.id === "unit-import-correction-form") {
      event.preventDefault();
      const rowKey = form.dataset.rowKey;
      if (!rowKey) return;
      const postingType = form.querySelector<HTMLSelectElement>("[name='posting_type']")?.value || undefined;
      const specialPosting = postingType ? SPECIAL_UNIT_POSTING_KEYS.has(postingType) : false;
      const resolution: UnitImportResolution = {
        person_id: form.querySelector<HTMLSelectElement>("[name='person_id']")?.value || undefined,
        posting_type: postingType,
        unit_id: specialPosting ? undefined : form.querySelector<HTMLSelectElement>("[name='unit_id']")?.value || undefined,
        skip: form.querySelector<HTMLInputElement>("[name='skip']")?.checked || undefined,
      };
      unitImportResolutions[rowKey] = resolution;
      unitImportCorrectionRowKey = rowKey;
      await preserveViewport(() => refreshUnitImportPreview("Import row correction applied"));
      return;
    }
    if (form.dataset.unitRowForm) {
      event.preventDefault();
      const assignmentId = form.dataset.unitRowForm;
      const btn = form.querySelector<HTMLButtonElement>("button[type='submit']");
      const formValues = unitAssignmentPayloadFromForm(form);
      const isSpecialPosting = SPECIAL_UNIT_POSTING_KEYS.has(formValues.posting_type);
      if (!formValues.person_id || !formValues.posting_type || !formValues.starts_on || (!isSpecialPosting && !formValues.unit_id)) {
        showToast(isSpecialPosting ? "Member, posting, and start date are required" : "Member, unit, posting, and start date are required", "warning");
        return;
      }
      setButtonLoading(btn, true, "Save");
      try {
        const payload = {
          person_id: formValues.person_id,
          unit_id: isSpecialPosting ? null : formValues.unit_id,
          posting_type: formValues.posting_type,
          starts_on: formValues.starts_on,
          ends_on: formValues.ends_on || null,
          notes: formValues.notes || null,
        };
        await updateUnitAssignment(assignmentId, payload);
        unitModalUnitId = payload.unit_id;
        unitModalSpecialPostingType = isSpecialPosting ? payload.posting_type : null;
        showToast("Unit assignment updated", "success");
        invalidateUnitManagementCache();
        await preserveViewport(() => renderUnitManagement(true));
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to save unit assignment", "error");
        resetButton(btn);
      }
      return;
    }
  });

  const handleViewClick = async (event: Event) => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-create-import-mapping]")) {
      if (mappingScanPending && activeView === 'mappings') return;
      const mappingAccount = currentUser, mappingView = viewSeq, mappingRender = renderSeq;
      const mappingRoot = viewRoot;
      const mappingCurrent = () => currentUser === mappingAccount && activeView === 'mappings'
        && viewSeq === mappingView && renderSeq === mappingRender && viewRoot === mappingRoot
        && Boolean(mappingRoot?.isConnected);
      void openMappingCreator(() => {
        if (!mappingCurrent()) return;
        void loadMappings(true, mappingCurrent).then(loaded => {
          if (loaded && mappingCurrent()) renderMappings();
        });
      }); return;
    }
    if (target.closest("[data-manage-reference-catalog]")) {
      if (mappingScanPending && activeView === 'mappings') return;
      const referenceTools = target.closest<HTMLElement>('[aria-label="Leave actions"], [aria-label="Unit actions"]');
      const referenceOpener = referenceTools?.querySelector<HTMLElement>('details.row-menu > summary')
        ?? target.closest<HTMLElement>('[data-manage-reference-catalog]');
      referenceOpener?.focus({ preventScroll: true });
      void openReferenceCatalog(() => { invalidateUnitManagementCache(); }); return;
    }
    const recordButton = target.closest<HTMLElement>("[data-add-operational-record], [data-edit-operational-record]");
    if (recordButton) {
      const kind = (recordButton.dataset.addOperationalRecord || recordButton.dataset.recordKind) as "units" | "leave";
      if (kind === "units") recordButton.focus({ preventScroll: true });
      const recordAccount = currentUser;
      const recordView = activeView;
      const recordSequence = viewSeq;
      const recordRender = renderSeq;
      const recordRoot = viewRoot;
      const recordMonth = kind === "units" ? unitMonth : leaveMonth;
      // A dated Leave action intentionally closes its day overlay. Capture the
      // retained parent only after that close, so its owner is the surviving view.
      if (recordButton.dataset.initialDate) closeLeaveDayModal();
      const recordParent = recordView === kind ? createNestedReferenceParentLifecycle(
        "Changes saved. The current view will refresh when the editor closes, retaining unrelated edits.",
      ) : undefined;
      void openRecordEditor(kind, undefined, recordButton.dataset.editOperationalRecord, isAdminUser(), () => {
        if (recordParent) return;
        if (recordAccount !== currentUser) return;
        invalidateUnitManagementCache();
        if (recordView !== kind || activeView !== recordView || viewSeq !== recordSequence
            || renderSeq !== recordRender || viewRoot !== recordRoot || !recordRoot?.isConnected
            || recordMonth !== (kind === "units" ? unitMonth : leaveMonth)) return;
        if (kind === "leave") void renderLeave(); else void renderUnitManagement(true);
      }, kind === "units"
        ? {unit_id: recordButton.dataset.initialUnit || "", posting_type: recordButton.dataset.initialPosting || "2ND_CALL", starts_on:unitManagement?.starts_on || `${unitMonth}-01`, ends_on:unitManagement?.ends_on || ""}
        : recordButton.dataset.initialDate ? { starts_on: recordButton.dataset.initialDate, ends_on: recordButton.dataset.initialDate } : undefined, recordParent);
      return;
    }
    const operationalImport = target.closest<HTMLElement>("[data-open-normalized-import]");
    if (operationalImport) {
      const kind = operationalImport.dataset.openNormalizedImport as "units" | "leave";
      const importAccount = currentUser;
      const importView = activeView;
      const importSequence = viewSeq;
      const importRoot = viewRoot;
      const importMonth = kind === "units" ? unitMonth : leaveMonth;
      let importRender = renderSeq;
      // One dialog owns one deferred parent refresh. Multiple accepted batches
      // mark this same owner dirty; final close coalesces its latest read.
      const importParent = importView === kind ? createNestedReferenceParentLifecycle(
        "Changes saved. This view will refresh when the import review closes; unrelated edits are retained.",
      ) : undefined;
      void openOperationalImport(kind, importMonth, () => {
        if (importParent) return;
        if (importAccount !== currentUser) return;
        invalidateUnitManagementCache();
        if (importView !== kind || activeView !== importView || viewSeq !== importSequence
            || renderSeq !== importRender || viewRoot !== importRoot || !importRoot?.isConnected
            || importMonth !== (kind === "units" ? unitMonth : leaveMonth)) return;
        const refresh = kind === "units" ? renderUnitManagement(true) : renderLeave();
        // A completed import may be followed by another file in this same dialog.
        importRender = renderSeq;
        void refresh;
      }, isAdminUser(), importParent ? {
        confirmed: () => { importParent.confirmed(); },
        referenceConfirmed: change => { importParent.referenceConfirmed(change); },
        closed: () => { importParent.closed(); },
      } : undefined);
      return;
    }
    if (target.closest("[data-add-department-unit], [data-manage-department-units]")) {
      target.closest<HTMLElement>("[data-add-department-unit], [data-manage-department-units]")?.focus({ preventScroll: true });
      const registryAccount = currentUser;
      const registryView = activeView;
      const registrySequence = viewSeq;
      const registryRoot = viewRoot;
      let registryRender = renderSeq;
      const fallbackHost = registryRoot?.querySelector<HTMLElement>("#unit-fallbacks-host");
      const registryParent = registryView === "units" ? createDependentParentLifecycle(
        "Unit changes saved. This view will refresh when unit management closes; unrelated drafts are retained.",
        fallbackHost ? () => prepareUnitFallbackReadback(fallbackHost) : undefined,
      ) : undefined;
      void openUnitRegistry(() => {
        if (registryParent) return;
        if (registryAccount !== currentUser) return;
        invalidateUnitManagementCache();
        if (registryView !== "units" || activeView !== registryView || viewSeq !== registrySequence
            || renderSeq !== registryRender || viewRoot !== registryRoot || !registryRoot?.isConnected) return;
        const refresh = renderUnitManagement(true);
        // This registry retains ownership of its own refresh, so later saves can refresh again.
        registryRender = renderSeq;
        void refresh;
      }, undefined, Boolean(target.closest("[data-add-department-unit]")), registryParent ? {
        confirmed: () => { registryParent.confirmed(); },
        closed: () => { registryParent.closed(); },
      } : undefined);
      return;
    }

    const qualityButton = target.closest<HTMLButtonElement>("[data-member-quality]");
    if (qualityButton?.dataset.memberQuality) {
      const kind = qualityButton.dataset.memberQuality;
      if (kind === "duplicates") {
        // Duplicates are decided pair by pair in the reviewed merge window.
        void import("./member-duplicates").then(({ openSuspectedDuplicates }) =>
          openSuspectedDuplicates(async () => {
            members = await getMembers();
            await renderMembers();
          }));
        return;
      }
      try {
        const candidate = kind === "invalid" ? invalidMembers.people[0]
          : members.find(m => kind === "positions" ? !latestDesignation(m) : !(m.effective_call_level ?? m.call_level));
        if (candidate) void openMemberWorkspaceWithParent(candidate.id, isAdminUser(), onMemberWorkspaceChanged, filteredMembers().map(m => m.id), kind === "positions" ? "roles" : "details");
      } catch (error) { showToast(error instanceof Error ? error.message : "Unable to open member review", "error"); }
      return;
    }
    const profileButton = target.closest<HTMLButtonElement>("[data-open-member]");
    if (profileButton?.dataset.openMember) {
      void openMemberWorkspaceWithParent(profileButton.dataset.openMember, isAdminUser(), onMemberWorkspaceChanged, filteredMembers().map(m => m.id), profileButton.dataset.profileTab || "overview");
      return;
    }

    const rejectedRowsButton = target.closest<HTMLButtonElement>("[data-preview-rejections]");
    if (rejectedRowsButton) {
      const preview = rejectedRowsButton.dataset.previewRejections === "leave" ? leaveImportPreview : unitImportPreview;
      if (preview) downloadPreviewIssues(preview.rows, `${rejectedRowsButton.dataset.previewRejections}_rejected_rows.csv`);
      return;
    }
    const recoveryButton = target.closest<HTMLButtonElement>("[data-account-recovery]");
    if (recoveryButton?.dataset.accountRecovery) {
      if (!isAdminUser() || recoveryButton.disabled || !recoveryButton.isConnected) return;
      const account = accounts.find(item => item.id === recoveryButton.dataset.accountRecovery);
      if (!account || !window.confirm(`Issue a recovery code for ${account.username}? Verify the person's identity before sharing the code.`)) return;
      const operator = currentUser, submittedView = viewSeq, submittedRender = renderSeq;
      const current = () => !signal.aborted && operator === currentUser && submittedView === viewSeq && submittedRender === renderSeq && activeView === 'accounts' && recoveryButton.isConnected;
      const recoveryStatus = viewRoot?.querySelector<HTMLElement>('[data-account-recovery-status]');
      if (recoveryStatus) { recoveryStatus.hidden = false; recoveryStatus.setAttribute('role', 'status'); recoveryStatus.textContent = `Requesting a recovery code for ${account.username}…`; }
      recoveryButton.disabled = true;
      recoveryButton.setAttribute('aria-busy', 'true');
      try {
        const result = await issueAccountRecoveryCode(account.id);
        if (!current()) return;
        if (recoveryStatus) recoveryStatus.textContent = `Recovery code issued for ${account.username}. Expires in ${result.expires_in_minutes} minutes. Share directly after verifying identity.`;
        window.prompt(`Recovery code for ${account.username}. Expires in ${result.expires_in_minutes} minutes. Share directly after verifying identity.`, result.reset_token);
      } catch (error) {
        if (current()) {
          if (recoveryStatus) { recoveryStatus.setAttribute('role', 'alert'); recoveryStatus.textContent = `Recovery for ${account.username} was not confirmed. ${error instanceof Error ? error.message : "Recovery failed"} No automatic retry was sent.`; }
          showToast(error instanceof Error ? error.message : "Recovery failed", "error");
        }
      }
      finally { if (current()) { recoveryButton.disabled = false; recoveryButton.removeAttribute('aria-busy'); } }
      return;
    }
    const legacyProfileButton = target.closest<HTMLButtonElement>("[data-member-profile]");
    if (legacyProfileButton?.dataset.memberProfile) {
      await openMemberProfile(legacyProfileButton.dataset.memberProfile, currentUser?.role ?? "rota_board_member", renderMembers);
      return;
    }
    const memberSection = target.closest<HTMLAnchorElement>(".member-section-nav a");
    if (memberSection) {
      event.preventDefault();
      const href = memberSection.getAttribute("href")!;
      memberPageTab = href === "#member-import-host" ? "import" : href === "#member-history-host" ? "history" : "list";
      document.querySelector<HTMLElement>(".members-page")?.setAttribute("data-member-page", memberPageTab);
      document.querySelectorAll<HTMLAnchorElement>(".member-section-nav a").forEach(link => {
        if (link === memberSection) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
      });
      const section = document.querySelector<HTMLElement>(href);
      const disclosure = section?.querySelector<HTMLDetailsElement>("details");
      if (disclosure) disclosure.open = true;
      return;
    }
    const reviewAction = target.closest<HTMLElement>("[data-open-review-action]");
    if (reviewAction?.dataset.openReviewAction) {
      openReviewActionModal(reviewAction.dataset.openReviewAction);
      return;
    }

    const personButton = target.closest<HTMLButtonElement>("[data-analysis-person]");
    if (personButton?.dataset.analysisPerson) {
      openAnalysisPersonModal(personButton);
      return;
    }

    const publishRetry = target.closest<HTMLButtonElement>("[data-retry-publish]");
    if (publishRetry && viewRoot) {
      const restore = retainActionFocus(viewRoot, publishRetry, () => document.querySelector<HTMLElement>("[data-retry-publish]") ?? document.querySelector<HTMLElement>("#download-rota-export:not(:disabled)") ?? document.querySelector<HTMLElement>("#publish-approval-note:not(:disabled)"));
      await renderRotaPublish(publishRetry.dataset.retryPublish === "confirmed");
      restore();
      return;
    }

    const viewShortcut = target.closest<HTMLButtonElement>("[data-view-shortcut]");
    if (viewShortcut?.dataset.viewShortcut) {
      const view = viewShortcut.dataset.viewShortcut;
      document.querySelector<HTMLButtonElement>(`[data-view="${view}"]`)?.click();
      return;
    }

    const openCallCluster = target.closest<HTMLButtonElement>("[data-open-call-cluster]");
    if (openCallCluster?.dataset.openCallCluster) {
      await renderCallClusters(false, "", openCallCluster.dataset.openCallCluster);
      return;
    }

    const retryCallClusters = target.closest<HTMLButtonElement>("[data-call-clusters-retry]");
    if (retryCallClusters) {
      await renderCallClusters(retryCallClusters.dataset.createNew === "true", retryCallClusters.dataset.savedMessage ?? "", retryCallClusters.dataset.requestedId || undefined);
      return;
    }

    if (target.closest<HTMLButtonElement>("#new-call-cluster")) {
      activeCallCluster = null;
      await renderCallClusters(true);
      return;
    }

    const pageBtn = target.closest<HTMLButtonElement>("[data-set-page]");
    if (pageBtn?.dataset.setPage) {
      const [tableId, pageStr] = pageBtn.dataset.setPage.split(":");
      setPage(tableId, parseInt(pageStr, 10));
      if (tableId === UNIT_IMPORT_TABLE_ID) {
        await preserveViewport(() => renderUnitManagement());
        return;
      }
      refreshAnalysisTabContent();
      return;
    }

    const refreshUnitBoard = target.closest<HTMLButtonElement>('[data-refresh-unit-board]');
    if (refreshUnitBoard) {
      const requestedView = viewSeq;
      const requestedMonth = unitMonth;
      refreshUnitBoard.disabled = true;
      refreshUnitBoard.textContent = "Refreshing…";
      await renderUnitManagement(true);
      if (requestedView === viewSeq && requestedMonth === unitMonth && activeView === "units" && document.activeElement === document.body)
        viewRoot?.querySelector<HTMLElement>('[data-refresh-unit-board]')?.focus({ preventScroll: true });
      return;
    }

    const unitImportFilterButton = target.closest<HTMLButtonElement>("[data-unit-import-filter]");
    if (unitImportFilterButton?.dataset.unitImportFilter) {
      unitImportFilter = unitImportFilterButton.dataset.unitImportFilter as UnitImportFilter;
      setPage(UNIT_IMPORT_TABLE_ID, 0);
      await renderUnitManagement();
      return;
    }

    const openImportCorrection = target.closest<HTMLButtonElement>("[data-open-unit-import-correction]");
    if (openImportCorrection?.dataset.openUnitImportCorrection) {
      unitImportCorrectionRowKey = openImportCorrection.dataset.openUnitImportCorrection;
      await preserveViewport(() => renderUnitManagement());
      return;
    }

    const closeImportCorrection = target.closest<HTMLElement>("[data-close-unit-import-correction]");
    if (closeImportCorrection) {
      unitImportCorrectionRowKey = null;
      await preserveViewport(() => renderUnitManagement());
      return;
    }

    const clearImportCorrection = target.closest<HTMLButtonElement>("[data-clear-unit-import-correction]");
    if (clearImportCorrection?.dataset.clearUnitImportCorrection) {
      const rowKey = clearImportCorrection.dataset.clearUnitImportCorrection;
      delete unitImportResolutions[rowKey];
      unitImportCorrectionRowKey = null;
      await preserveViewport(() => refreshUnitImportPreview("Import row correction cleared"));
      return;
    }

    const acceptSuggested = target.closest<HTMLButtonElement>("[data-unit-import-accept-suggested]");
    if (acceptSuggested?.dataset.unitImportAcceptSuggested) {
      const rowKey = acceptSuggested.dataset.unitImportAcceptSuggested;
      const row = unitImportRowByKey(rowKey);
      if (!row?.suggested_person_id) return;
      unitImportResolutions[rowKey] = { ...unitImportResolutionFor(rowKey), person_id: row.suggested_person_id };
        await preserveViewport(() => refreshUnitImportPreview("Suggested member selected"));
      return;
    }

    const createImportMember = target.closest<HTMLButtonElement>("[data-unit-import-create-member]");
    if (createImportMember?.dataset.unitImportCreateMember) {
      const rowKey = createImportMember.dataset.unitImportCreateMember;
      const row = unitImportRowByKey(rowKey);
      if (!row) return;
      const name = (row.cleaned_person_name || row.raw_person_name).trim();
      if (!name) {
        showToast("No member name found in this row", "warning");
        return;
      }
      if (!confirmAction(`Create a new active department member named "${name}"?`)) return;
      setButtonLoading(createImportMember, true, "Create member");
      try {
        const member = await createMemberChecked(name);
        members = await getMembers();
        unitImportResolutions[rowKey] = { ...unitImportResolutionFor(rowKey), person_id: member.id };
        await preserveViewport(() => refreshUnitImportPreview("Member created and selected"));
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to create member", "error");
        resetButton(createImportMember);
      }
      return;
    }

    const saveAlias = target.closest<HTMLButtonElement>("[data-unit-import-save-alias]");
    if (saveAlias?.dataset.unitImportSaveAlias) {
      const rowKey = saveAlias.dataset.unitImportSaveAlias;
      const row = unitImportRowByKey(rowKey);
      const personId = unitImportResolutionFor(rowKey).person_id || row?.person_id || row?.suggested_person_id;
      if (!row || !personId) return;
      setButtonLoading(saveAlias, true, "Save alias");
      try {
        await addMemberAlias(personId, row.raw_person_name);
        members = await getMembers();
        unitImportResolutions[rowKey] = { ...unitImportResolutionFor(rowKey), person_id: personId };
        await preserveViewport(() => refreshUnitImportPreview("Alias saved for future imports"));
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to save alias", "error");
        resetButton(saveAlias);
      }
      return;
    }

    const saveUnitMap = target.closest<HTMLButtonElement>("[data-unit-import-save-unit-map]");
    if (saveUnitMap?.dataset.unitImportSaveUnitMap) {
      const rowKey = saveUnitMap.dataset.unitImportSaveUnitMap;
      const row = unitImportRowByKey(rowKey);
      const unitId = unitImportResolutionFor(rowKey).unit_id || row?.unit_id;
      const unit = units.find((item) => item.id === unitId);
      if (!row || !unit) return;
      setButtonLoading(saveUnitMap, true, "Save unit map");
      try {
        const existingMapping = mappings.find(
          (mapping) => mapping.mapping_type === "unit_label" && mapping.source_label === row.raw_unit_label,
        );
        const mappingPayload = {
          mapping_type: "unit_label",
          source_label: row.raw_unit_label,
          target_key: unit.code,
          target_label: unit.name,
          status: "reviewed",
          notes: `Saved from unit import preview for ${unitMonth}`,
        } as const;
        if (existingMapping) {
          await updateMapping({ ...existingMapping, ...mappingPayload });
        } else {
          await createMapping(mappingPayload);
        }
        if (isAdminUser()) {
          mappings = await getMappings();
        }
        await preserveViewport(() => refreshUnitImportPreview("Unit mapping saved for future imports"));
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to save unit mapping", "error");
        resetButton(saveUnitMap);
      }
      return;
    }

    const cancelLeaveBtn = target.closest<HTMLButtonElement>("[data-cancel-leave]");
    if (cancelLeaveBtn?.dataset.cancelLeave) {
      if (cancelLeaveBtn.disabled || !cancelLeaveBtn.isConnected || signal.aborted || activeView !== "leave") return;
      const leave = leaveRequests.find((record) => record.id === cancelLeaveBtn.dataset.cancelLeave);
      if (!leave) {
        showToast("This leave record is no longer available in this view. Refresh Leave before cancelling.", "error");
        return;
      }
      const operator = currentUser, submittedView = viewSeq, submittedRender = renderSeq;
      const submittedMonth = leaveMonth, submittedRoot = viewRoot;
      const current = () => !signal.aborted && Boolean(operator) && currentUser === operator
        && activeView === "leave" && viewSeq === submittedView && renderSeq === submittedRender
        && leaveMonth === submittedMonth && viewRoot === submittedRoot && Boolean(submittedRoot?.isConnected);
      if (!current() || !confirmAction(`Cancel leave for ${leave.person.canonical_name}?\nFrom: ${formatDate(leave.starts_on, { weekday: false })}\nUntil: ${formatDate(leave.ends_on, { weekday: false })}\nCategory: ${leaveTypeLabel(leave.leave_type)}\nSlot: ${leaveSessionLabel(leave.leave_slot)}\nStatus: ${leaveStatusLabel(leave.status)}\nRecord ID: ${leave.id}\n\nHistory is retained. Existing duties remain assigned and may need review.`)) return;
      const cancelParent = createDependentParentLifecycle(
        "Cancellation confirmed. Refreshing this view while retaining unrelated selections and controls.",
      );
      setButtonLoading(cancelLeaveBtn, true, "Cancel");
      try {
        await cancelLeaveRequest(leave.id);
        if (!current()) return;
        showToast("Leave cancelled", "success");
        if (cancelParent) {
          // The accepted cancellation must not remain a replayable loading action
          // in last-known rows while a read-only refresh is pending or unavailable.
          try {
            submittedRoot?.querySelectorAll<HTMLButtonElement>("[data-cancel-leave]").forEach(button => {
              if (button.dataset.cancelLeave === leave.id) {
                button.textContent = "Cancellation saved";
                button.disabled = true;
              }
            });
          } catch {
            // A cosmetic action-label failure must not suppress saved-data recovery.
          }
          try { cancelParent.confirmed(); cancelParent.closed(); }
          catch { showToast("Cancellation is saved, but the view refresh could not start. Reopen this month to load current information.", "warning"); }
        } else await renderLeave();
      } catch (error) {
        if (!current()) return;
        showToast(error instanceof Error ? error.message : "Failed to cancel leave", "error");
        if (cancelLeaveBtn.isConnected) resetButton(cancelLeaveBtn);
      }
      return;
    }

    const leaveCalendarViewBtn = target.closest<HTMLButtonElement>("[data-leave-calendar-view]");
    if (leaveCalendarViewBtn) {
      leaveCalendarView = leaveCalendarViewBtn.dataset.leaveCalendarView === "list" ? "list" : "month";
      document.querySelectorAll<HTMLButtonElement>("[data-leave-calendar-view]").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.leaveCalendarView === leaveCalendarView));
      });
      const monthView = document.getElementById("leave-month-view");
      const listView = document.getElementById("leave-day-list-view");
      if (monthView) monthView.hidden = leaveCalendarView !== "month";
      if (listView) listView.hidden = leaveCalendarView !== "list";
      return;
    }

    const leaveDayBtn = target.closest<HTMLButtonElement>("[data-leave-day]");
    if (leaveDayBtn?.dataset.leaveDay) {
      leaveDayBtn.focus({ preventScroll: true });
      openLeaveDayModal(leaveDayBtn.dataset.leaveDay);
      return;
    }

    const overviewModeBtn = target.closest<HTMLButtonElement>("[data-rota-overview-mode]");
    if (overviewModeBtn?.dataset.rotaOverviewMode) {
      rotaTemplateOverviewMode = overviewModeBtn.dataset.rotaOverviewMode as RotaTemplateOverviewMode;
      safeLocalStorage.setItem("duty_rota_template_overview_mode", rotaTemplateOverviewMode);
      await renderRotaTemplate();
      return;
    }

    const rotaDayViewModeBtn = target.closest<HTMLButtonElement>("[data-rota-day-view-mode]");
    if (rotaDayViewModeBtn?.dataset.rotaDayViewMode) {
      rotaDayModalViewMode = rotaDayViewModeBtn.dataset.rotaDayViewMode as RotaDayModalViewMode;
      safeLocalStorage.setItem("duty_rota_day_modal_view_mode", rotaDayModalViewMode);
      const modal = rotaDayViewModeBtn.closest<HTMLElement>("#rota-day-modal");
      if (modal) rememberRotaDayControls(modal);
      modal?.querySelectorAll<HTMLButtonElement>("[data-rota-day-view-mode]").forEach(button => {
        const selected = button.dataset.rotaDayViewMode === rotaDayModalViewMode;
        button.classList.toggle("selected", selected);
        button.setAttribute("aria-pressed", String(selected));
      });
      const content = modal?.querySelector<HTMLElement>("[data-rota-day-view-content]");
      const day = rotaDayViewModeBtn.dataset.rotaDayViewDate ?? "";
      if (content) content.innerHTML = rotaDayModalViewMode === "compact" ? renderRotaDayCompactList(day) : rotaDayModalViewMode === "eagle" ? renderRotaDayEagleView(day) : renderRotaDayDutyGroups(day);
      if (modal) restoreRotaDayControls(modal);
      return;
    }

    const retryDayCandidates = target.closest<HTMLButtonElement>("[data-retry-rota-day-candidates]");
    if (retryDayCandidates?.dataset.retryRotaDayCandidates) {
      if (retryDayCandidates.disabled) return;
      const day = retryDayCandidates.dataset.retryRotaDayCandidates;
      const modal = retryDayCandidates.closest<HTMLElement>("#rota-day-modal");
      retryDayCandidates.disabled = true;
      retryDayCandidates.textContent = "Loading candidate suggestions…";
      await ensureRotaDayCandidates(day);
      if (modal?.isConnected && modal.dataset.rotaDayModalDay === day && document.activeElement === document.body) {
        (modal.querySelector<HTMLButtonElement>("[data-retry-rota-day-candidates]:not(:disabled)") ?? modal.querySelector<HTMLButtonElement>(`[data-rota-day-view-mode="${rotaDayModalViewMode}"]`))?.focus({ preventScroll: true });
      }
      return;
    }

    const rotaSuggestionsToggleBtn = target.closest<HTMLButtonElement>("[data-toggle-rota-suggestions]");
    if (rotaSuggestionsToggleBtn?.dataset.toggleRotaSuggestions) {
      rotaSuggestionsExpanded = rotaSuggestionsToggleBtn.dataset.toggleRotaSuggestions === "expand";
      safeLocalStorage.setItem("duty_rota_suggestions_expanded", rotaSuggestionsExpanded ? "1" : "0");
      const candidatesBySlot = templateCandidatesBySlot();
      document.querySelectorAll<HTMLElement>("[data-rota-suggestion-slot]").forEach((section) => {
        const slotId = section.dataset.rotaSuggestionSlot ?? "";
        const slot = rotaTemplate?.slots.find((item) => item.id === slotId);
        if (slot) {
          section.outerHTML = renderCandidateSuggestionSection(slot, candidatesBySlot.get(slot.id));
        }
      });
      return;
    }

    const templateDutySelectBtn = target.closest<HTMLButtonElement>("[data-template-duty-select]");
    if (templateDutySelectBtn?.dataset.templateDutySelect) {
      const group = templateDutySelectBtn.dataset.templateDutySelect;
      document.querySelectorAll<HTMLInputElement>(`[data-template-duty-group="${CSS.escape(group)}"]`).forEach((input) => {
        input.checked = true;
      });
      return;
    }

    const templateDutyClearBtn = target.closest<HTMLButtonElement>("[data-template-duty-clear]");
    if (templateDutyClearBtn?.dataset.templateDutyClear) {
      const group = templateDutyClearBtn.dataset.templateDutyClear;
      document.querySelectorAll<HTMLInputElement>(`[data-template-duty-group="${CSS.escape(group)}"]`).forEach((input) => {
        input.checked = false;
      });
      return;
    }

    const rotaDayNavBtn = target.closest<HTMLButtonElement>("[data-rota-day-modal-nav]");
    if (rotaDayNavBtn?.dataset.rotaDayModalNav) {
      openRotaDayModal(rotaDayNavBtn.dataset.rotaDayModalNav);
      return;
    }

    const rotaDayBtn = target.closest<HTMLElement>("[data-rota-day]");
    if (rotaDayBtn?.dataset.rotaDay) {
      openRotaDayModal(rotaDayBtn.dataset.rotaDay);
      return;
    }

    const memberListAction = target.closest<HTMLButtonElement>('[data-unit-member-action]');
    if (memberListAction) { activateUnitMemberList(memberListAction); return; }

    const unitOpenBtn = target.closest<HTMLElement>("[data-open-unit-modal]");
    if (unitOpenBtn?.dataset.openUnitModal) {
      openUnitModal(unitOpenBtn.dataset.openUnitModal);
      return;
    }

    const specialUnitOpenBtn = target.closest<HTMLElement>("[data-open-special-unit-modal]");
    if (specialUnitOpenBtn?.dataset.openSpecialUnitModal) {
      openSpecialPostingModal(specialUnitOpenBtn.dataset.openSpecialUnitModal);
      return;
    }

    const unitNavBtn = target.closest<HTMLButtonElement>("[data-unit-modal-nav]");
    if (unitNavBtn?.dataset.unitModalNav) {
      openUnitModal(unitNavBtn.dataset.unitModalNav);
      return;
    }

    const scrollUnitAssignmentBtn = target.closest<HTMLButtonElement>("[data-scroll-unit-assignment]");
    if (scrollUnitAssignmentBtn?.dataset.scrollUnitAssignment) {
      scrollUnitAssignmentIntoView(scrollUnitAssignmentBtn.dataset.scrollUnitAssignment);
      return;
    }

    const unitDeleteBtn = target.closest<HTMLButtonElement>("[data-delete-unit-assignment]");
    if (unitDeleteBtn?.dataset.deleteUnitAssignment) {
      // Goes through the recycle bin (restorable for 30 days), like every admin delete.
      const id = unitDeleteBtn.dataset.deleteUnitAssignment;
      await runAdminDelete("posting", { ids: [id] }, "Remove posting", async () => {
        if (unitEditingAssignmentId === id) unitEditingAssignmentId = null;
        await refreshUnitsAfterDelete();
      });
      return;
    }

    // Admin delete (recycle bin): single rows, selected rows, or a whole month.
    const adminDeleteRow = target.closest<HTMLButtonElement>("[data-delete-member], [data-delete-leave], [data-delete-posting]");
    if (adminDeleteRow && isAdminUser()) {
      adminDeleteRow.closest<HTMLDetailsElement>("details.row-menu")?.removeAttribute("open");
      const { deleteMember, deleteLeave, deletePosting } = adminDeleteRow.dataset;
      if (deleteMember) await runAdminDelete("member", { ids: [deleteMember] }, "Delete member", refreshMembersAfterDelete);
      else if (deleteLeave) await runAdminDelete("leave", { ids: [deleteLeave] }, "Delete leave", () => renderLeave());
      else if (deletePosting) await runAdminDelete("posting", { ids: [deletePosting] }, "Delete posting", refreshUnitsAfterDelete);
      return;
    }
    const adminDeleteSelected = target.closest<HTMLButtonElement>("[data-delete-selected]");
    if (adminDeleteSelected && isAdminUser()) {
      const kind = adminDeleteSelected.dataset.deleteSelected as AdminSelectKind;
      const ids = [...adminSelection[kind]];
      if (!ids.length) return;
      const [one, many] = ADMIN_DELETE_NOUN[kind];
      const refresh = kind === "member" ? refreshMembersAfterDelete : kind === "leave" ? () => renderLeave() : refreshUnitsAfterDelete;
      await runAdminDelete(kind, { ids }, `Delete ${ids.length} selected ${ids.length === 1 ? one : many}`, refresh);
      return;
    }
    const adminDeleteMonth = target.closest<HTMLButtonElement>("[data-delete-month]");
    if (adminDeleteMonth && isAdminUser()) {
      adminDeleteMonth.closest<HTMLDetailsElement>("details.row-menu")?.removeAttribute("open");
      if (adminDeleteMonth.dataset.deleteMonth === "leave") {
        adminDeleteMonth.closest<HTMLElement>('[aria-label="Leave actions"]')
          ?.querySelector<HTMLElement>('details.row-menu > summary')?.focus({ preventScroll: true });
      }
      if (adminDeleteMonth.dataset.deleteMonth === "leave") {
        await runAdminDelete("leave", { month: leaveMonth }, `Delete all leave for ${formatMonth(leaveMonth)}`, () => renderLeave());
      } else if (adminDeleteMonth.dataset.deleteMonth === "posting") {
        await runAdminDelete("posting", { month: unitMonth }, `Delete all postings for ${formatMonth(unitMonth)}`, refreshUnitsAfterDelete);
      }
      return;
    }

    if (target.id === "cancel-unit-edit") {
      unitEditingAssignmentId = null;
      await preserveViewport(() => renderUnitManagement());
      return;
    }

    if (target.id === "clone-rota-scope") {
      const btn = target.closest<HTMLButtonElement>("#clone-rota-scope");
      setButtonLoading(btn, true, "Clone Previous");
      try {
        rotaSetup = await clonePreviousRotaSetupScope(rotaSetupMonth);
        showToast("Previous month scope cloned", "success");
        await renderRotaSetup();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to clone previous scope", "error");
        resetButton(btn);
      }
      return;
    }

    if (target.closest("[data-leave-repairs]") && isAdminUser()) {
      const repairMonth = leaveMonth;
      const repairAccount = currentUser;
      const repairRoot = viewRoot;
      const { openLeaveRepairs } = await import("./leave-repair");
      if (repairAccount !== currentUser || activeView !== "leave" || leaveMonth !== repairMonth || viewRoot !== repairRoot) return;
      openLeaveRepairs(repairMonth, () => {
        if (repairAccount !== currentUser || activeView !== "leave" || leaveMonth !== repairMonth || viewRoot !== repairRoot || !repairRoot?.isConnected) return;
        showToast("Reviewed duty repairs applied. The month remains unpublished.", "success");
        const parent = createDependentParentLifecycle("Duty repairs applied. Refreshing current leave information.");
        if (parent) { parent.confirmed(); parent.closed(); } else void renderLeave();
      }, () => viewRoot?.querySelector<HTMLElement>("[data-leave-repairs]") ?? null);
      return;
    }

    if (target.closest("[data-approve-month-leave]") && isAdminUser()) {
      const approvalMonth = leaveMonth;
      const approvalAccount = currentUser;
      const approvalView = activeView;
      const approvalSequence = viewSeq;
      const approvalRender = renderSeq;
      const approvalRoot = viewRoot;
      const approvalParent = createDependentParentLifecycle(
        "Approval confirmed. Refreshing this view while retaining unrelated selections and controls.",
      );
      openMonthlyLeaveApproval(approvalMonth, count => {
        if (approvalAccount !== currentUser || approvalView !== "leave" || activeView !== approvalView
            || viewSeq !== approvalSequence || renderSeq !== approvalRender || viewRoot !== approvalRoot
            || !approvalRoot?.isConnected || leaveMonth !== approvalMonth) return;
        showToast(`${count} leave request${count === 1 ? "" : "s"} approved for ${formatMonth(approvalMonth)}`, "success");
        if (approvalParent) {
          try { approvalParent.confirmed(); approvalParent.closed(); }
          catch { showToast("Approval is saved, but the view refresh could not start. Reopen this month to load current information.", "warning"); }
        } else void renderLeave();
      });
      return;
    }

    if (target.id === "apply-leave-import") {
      const btn = target.closest<HTMLButtonElement>("#apply-leave-import");
      if (!leaveImportFile) {
        showToast("Preview a leave file before applying import", "warning");
        return;
      }
      let acknowledgeDuties=false;
      try {
        const duties=dutyImpacts(leaveImportPreview?.affected_duties);
        const impact=otImpact(leaveImportPreview?.ot_impact);
        const detail=duties.map(row=>`${row.person_name}: ${row.date} ${row.duty}; ${row.month} ${row.period_status}${row.protected_period?' (protected)':''}.`).join('\n');
        const coverageState=(status:string)=>status==='feasible'?'feasible':status==='infeasible'?'shortage':'unknown';
        const coverage=impact.status==='disabled'?'OT impact was not evaluated: integration disabled.':impact.months.length
          ?impact.months.map(row=>`${row.month}: before ${coverageState(row.before.status)}, after ${coverageState(row.after.status)}.`).join('\n')
          :'OT impact is unknown; this review does not certify adequate coverage.';
        if (!confirmAction(`${coverage}\n${detail}\nCreate leave records for all safely matched preview rows? Existing duties remain unchanged; protected periods need separate authorized resolution.`)) return;
        acknowledgeDuties=duties.length>0;
      } catch(error) {
        showToast(error instanceof Error?error.message:'Refresh the leave impact preview before applying.', 'warning');
        return;
      }
      setButtonLoading(btn, true, "Apply Matched Rows");
      try {
        const result = await applyLeaveImport(leaveMonth, leaveImportFile, leaveImportPreview?.preview_hash ?? "", acknowledgeDuties);
        leaveImportPreview = result.preview;
        showToast(result.replayed ? "This reviewed leave batch was already applied; no additional records created." : `Imported ${result.created_rows} leave row(s); skipped ${result.skipped_rows}`, "success");
        await renderLeave();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to apply leave import", "error");
        resetButton(btn);
      }
      return;
    }

    if (target.id === "apply-unit-import") {
      const btn = target.closest<HTMLButtonElement>("#apply-unit-import");
      if (!unitImportFile) {
        showToast("Preview a unitwise file before applying import", "warning");
        return;
      }
      const action = unitImportReplaceExisting
        ? "Replace current month unit-board assignments and auto-assign ready rows?"
        : "Auto-assign all ready preview rows and keep doubtful rows for review?";
      if (!confirmAction(action)) return;
      setButtonLoading(btn, true, "Auto-Assign Ready Rows");
      try {
        const result = await applyUnitAssignmentImport(
          unitMonth,
          unitImportFile,
          unitImportReplaceExisting,
          unitImportResolutions,
          unitImportPreview?.preview_hash ?? "",
        );
        unitImportPreview = result.preview;
        setPage(UNIT_IMPORT_TABLE_ID, 0);
        unitModalUnitId = null;
        unitModalSpecialPostingType = null;
        showToast(
          result.replayed ? "This reviewed unit batch was already applied; no additional postings created." : `Auto-assigned ${result.auto_assigned_rows ?? result.created_rows} row(s); learned ${result.learned_mappings ?? 0} mapping(s); ${result.skipped_rows} need review`,
          "success",
        );
        invalidateUnitManagementCache();
        await renderUnitManagement(true);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to apply unitwise import", "error");
        resetButton(btn);
      }
      return;
    }

    if (target.id === 'run-intelligent-rota') {
      const button = target.closest<HTMLButtonElement>('button');
      if (button?.disabled) return;
      const month = rotaTemplateMonth;
      const requestView = viewSeq;
      setButtonLoading(button, true);
      try {
        const module = await import('./rota-intelligence');
        if (requestView !== viewSeq || month !== rotaTemplateMonth) return;
        await module.openIntelligentRota(month, isAdminUser(), () => {
          rejectedRotaCandidates.clear(); closeRotaDayModal(); void renderRotaTemplate();
        });
      } catch (error) {
        if (requestView === viewSeq) showToast(error instanceof Error ? error.message : 'Planning tools could not load. Try again.', 'error');
      } finally { resetButton(button); }
      return;
    }

    if (target.hasAttribute("data-early-build") && rotaTemplate) {
      const summary=rotaTemplate.latest_run?.summary || {};
      const configuration={duty_keys:summary.duty_keys || [...latestTemplateDutyKeys(rotaTemplate)],replace_existing:true,
        allocation_fairness_policy:summary.allocation_fairness_policy || "hybrid"};
      void openRotaCompute(rotaTemplateMonth,isAdminUser(),()=>{void renderRotaTemplate();},configuration,generationFocusReturn("generate-rota-template",rotaTemplateMonth));return;
    }
    if (target.closest("[data-fill-all]")) {
      void openFillAll(rotaTemplateMonth, () => { closeRotaDayModal(); void renderRotaTemplate(); });
      return;
    }
    if (target.closest("[data-balance-duties]")) {
      void openBalanceDuties(rotaTemplateMonth, () => { closeRotaDayModal(); void renderRotaTemplate(); });
      return;
    }
    if (target.closest("[data-extra-duty]")) {
      void openExtraDuty(rotaTemplateMonth, () => { closeRotaDayModal(); void renderRotaTemplate(); });
      return;
    }
    if (target.id === "run-safe-auto-fill") {
      void openAutoassign(rotaTemplateMonth, isAdminUser(), () => {
        rejectedRotaCandidates.clear(); closeRotaDayModal(); void renderRotaTemplate();
      }, generationFocusReturn("run-safe-auto-fill", rotaTemplateMonth));
      return;
    }

    if (target.id === "clear-rota-template-cache") {
      const btn = target.closest<HTMLButtonElement>("#clear-rota-template-cache");
      if (!confirmAction("Clear generated rota template slots and generation history for this month? Assigned slots cannot be cleared.")) return;
      setButtonLoading(btn, true, "Clear Draft Duties");
      try {
        const result = await clearRotaTemplateCache(rotaTemplateMonth);
        rejectedRotaCandidates.clear();
        closeRotaDayModal();
        showToast(`Cleared ${result.cleared_slots} generated slot(s)`, "success");
        await renderRotaTemplate();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to clear generated draft duties", "error");
        resetButton(btn);
      }
      return;
    }

    if (target.id === "clear-rota-template-with-assignments") {
      const btn = target.closest<HTMLButtonElement>("#clear-rota-template-with-assignments");
      const assignedCount = rotaTemplate?.slots.filter((slot) => slot.assignments.length > 0).length ?? 0;
      if (!confirmAction(`Clear generated duties AND all saved assignments for ${rotaTemplateMonth}? This will remove assignments from ${assignedCount} assigned slot(s) so the rota can be regenerated with new rules.`)) return;
      if (!confirmAction("Final confirmation: this cannot be undone from this screen. Continue clearing assigned duties?")) return;
      setButtonLoading(btn, true, "Clear Assignments");
      try {
        const result = await clearRotaTemplateCache(rotaTemplateMonth, { clear_assignments: true });
        rejectedRotaCandidates.clear();
        closeRotaDayModal();
        showToast(`Cleared ${result.cleared_slots} generated slot(s) and ${result.cleared_assignments} assignment(s)`, "success");
        await renderRotaTemplate();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to clear assigned generated duties", "error");
        resetButton(btn);
      }
      return;
    }

    const assignSlotBtn = target.closest<HTMLButtonElement>("[data-assign-slot]");
    if (assignSlotBtn?.dataset.assignSlot) {
      const slotId = assignSlotBtn.dataset.assignSlot;
      const personId = document.querySelector<HTMLSelectElement>(`[data-assign-person="${slotId}"]`)?.value ?? "";
      const overrideReason = document.querySelector<HTMLInputElement>(`[data-assign-override="${slotId}"]`)?.value.trim() ?? "";
      const replaceExisting = Boolean(document.querySelector<HTMLInputElement>(`[data-assign-replace="${slotId}"]`)?.checked);
      if (!personId) {
        showToast("Select a member to assign", "warning");
        return;
      }
      setButtonLoading(assignSlotBtn, true, replaceExisting ? "Replace" : "Assign");
      try {
        const result = await assignRotaSlot(slotId, {
          person_id: personId,
          replace_existing: replaceExisting,
          override_reason: overrideReason || null,
        });
        showToast(result.status === "unchanged" ? "Member is already assigned to this slot" : "Rota assignment saved", "success");
        closeRotaDayModal();
        await renderRotaTemplate();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to save rota assignment", "error");
        resetButton(assignSlotBtn);
      }
      return;
    }

    const acceptCandidateBtn = target.closest<HTMLButtonElement>("[data-accept-candidate]");
    if (acceptCandidateBtn?.dataset.acceptCandidate) {
      const [slotId, personId] = acceptCandidateBtn.dataset.acceptCandidate.split(":");
      const slot = rotaTemplate?.slots.find((item) => item.id === slotId);
      if (!slot || !personId) return;
      setButtonLoading(acceptCandidateBtn, true, "Use");
      try {
        await assignRotaSlot(slotId, {
          person_id: personId,
          replace_existing: slot.assignments.length > 0,
          override_reason: null,
        });
        showToast("Suggested candidate assigned", "success");
        closeRotaDayModal();
        await renderRotaTemplate();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to use suggestion", "error");
        resetButton(acceptCandidateBtn);
      }
      return;
    }

    const selectCandidateBtn = target.closest<HTMLButtonElement>("[data-select-candidate]");
    if (selectCandidateBtn?.dataset.selectCandidate) {
      const [slotId, personId] = selectCandidateBtn.dataset.selectCandidate.split(":");
      const select = document.querySelector<HTMLSelectElement>(`[data-assign-person="${slotId}"]`);
      const reason = document.querySelector<HTMLInputElement>(`[data-assign-override="${slotId}"]`);
      if (select && personId) {
        select.value = personId;
        reason?.focus();
        showToast("Suggestion selected. Add an override reason before assigning.", "info");
      }
      return;
    }

    const rejectCandidateBtn = target.closest<HTMLButtonElement>("[data-reject-candidate]");
    if (rejectCandidateBtn?.dataset.rejectCandidate) {
      rejectedRotaCandidates.add(rejectCandidateBtn.dataset.rejectCandidate);
      rejectCandidateBtn.closest<HTMLElement>("[data-candidate-card]")?.remove();
      showToast("Suggestion hidden for this session", "info");
      return;
    }

    const clearAssignmentBtn = target.closest<HTMLButtonElement>("[data-clear-rota-assignment]");
    if (clearAssignmentBtn?.dataset.clearRotaAssignment) {
      if (!confirmAction("Clear this rota assignment?")) return;
      setButtonLoading(clearAssignmentBtn, true, "Clear");
      try {
        await clearRotaAssignment(clearAssignmentBtn.dataset.clearRotaAssignment);
        showToast("Rota assignment cleared", "success");
        closeRotaDayModal();
        await renderRotaTemplate();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to clear rota assignment", "error");
        resetButton(clearAssignmentBtn);
      }
      return;
    }

    const approveExchangeBtn = target.closest<HTMLButtonElement>("[data-approve-exchange]");
    if (approveExchangeBtn?.dataset.approveExchange) {
      const exchangeId = approveExchangeBtn.dataset.approveExchange;
      const decisionReason = document.querySelector<HTMLInputElement>(
        `[data-exchange-decision="${exchangeId}"]`,
      )?.value.trim() ?? "";
      if (!confirmAction("Approve this exchange and replace the current assignment?")) return;
      setButtonLoading(approveExchangeBtn, true, "Approve");
      try {
        await approveRotaExchange(exchangeId, decisionReason || null);
        showToast("Exchange approved and assignment updated", "success");
        await renderRotaReview();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to approve exchange", "error");
        resetButton(approveExchangeBtn);
      }
      return;
    }

    const rejectExchangeBtn = target.closest<HTMLButtonElement>("[data-reject-exchange]");
    if (rejectExchangeBtn?.dataset.rejectExchange) {
      const exchangeId = rejectExchangeBtn.dataset.rejectExchange;
      const decisionReason = document.querySelector<HTMLInputElement>(
        `[data-exchange-decision="${exchangeId}"]`,
      )?.value.trim() ?? "";
      if (!confirmAction("Reject this exchange request?")) return;
      setButtonLoading(rejectExchangeBtn, true, "Reject");
      try {
        await rejectRotaExchange(exchangeId, decisionReason || null);
        showToast("Exchange rejected", "success");
        await renderRotaReview();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to reject exchange", "error");
        resetButton(rejectExchangeBtn);
      }
      return;
    }

    if (target.closest("#open-leave-register")) {
      const year = Number(target.closest<HTMLElement>("#open-leave-register")?.dataset.year) || new Date().getFullYear();
      openLeaveRegister(year, () => { void renderLeave(); });
      return;
    }

    if (target.closest("#download-leave-entry-sheet")) {
      const btn = target.closest<HTMLButtonElement>("#download-leave-entry-sheet");
      const month = btn?.dataset.month || "";
      setButtonLoading(btn, true, "Preparing leave entry sheet");
      try {
        const {blob,filename} = await downloadLeaveEntrySheet(month);
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        showToast('Leave entry sheet sent to your browser. Upload it from Import leave when filled.', 'success');
      } catch (error) { showToast(error instanceof Error ? error.message : 'Unable to download the leave entry sheet', 'error'); }
      finally { resetButton(btn); }
      return;
    }

    if (target.id === "download-elective-members-export") {
      const starts = document.querySelector<HTMLInputElement>('#elective-export-start')?.value || '';
      const ends = document.querySelector<HTMLInputElement>('#elective-export-end')?.value || '';
      if (!starts || !ends || starts >= ends) { showToast('Choose an increasing same-day elective window.', 'error'); return; }
      const btn = target.closest<HTMLButtonElement>('button');
      setButtonLoading(btn, true, 'Preparing elective members');
      try {
        const {blob,filename} = await downloadElectiveMembersExport(rotaReviewMonth, starts, ends);
        const url = URL.createObjectURL(blob), link = document.createElement('a');
        link.href=url;link.download=filename;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
        showToast('Elective list members Excel sent to your browser', 'success');
      } catch (error) { showToast(error instanceof Error ? error.message : 'Unable to export elective members', 'error'); }
      finally { resetButton(btn); }
      return;
    }

    if (target.id === "download-rota-export" || target.id === "download-review-rota-export") {
      const reviewDownload = target.id === "download-review-rota-export";
      const btn = target.closest<HTMLButtonElement>("button");
      setButtonLoading(btn, true, "Download Excel");
      try {
        const { blob, filename } = await (reviewDownload ? downloadRotaReviewExport(rotaReviewMonth) : downloadRotaExport(rotaPublishMonth));
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast(reviewDownload ? "Draft Excel workbook sent to your browser for review" : "Final Excel export sent to your browser", "success");
        resetButton(btn);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to download export", "error");
        resetButton(btn);
      }
      return;
    }

    if (target.id === "download-eagle-eye-export" || target.id === "download-draft-assignment-export" || target.id === "download-review-eagle-eye-export") {
      const btn = target.closest<HTMLButtonElement>("button");
      setButtonLoading(btn, true, "Export Eagle Eye");
      try {
        const { blob, filename } = await downloadRotaTemplateEagleEyeExport(target.id === "download-review-eagle-eye-export" ? rotaReviewMonth : target.id === "download-draft-assignment-export" ? rotaPublishMonth : rotaTemplateMonth);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast("Eagle eye Excel export sent to your browser", "success");
        resetButton(btn);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to download eagle eye export", "error");
        resetButton(btn);
      }
      return;
    }

    if (target.id === "download-call-wise-template-export") {
      const btn = target.closest<HTMLButtonElement>("#download-call-wise-template-export");
      setButtonLoading(btn, true, "Export Call-Wise");
      try {
        const { blob, filename } = await downloadRotaTemplateCallWiseExport(rotaTemplateMonth);
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
        showToast("Call-wise template Excel export sent to your browser", "success");
        resetButton(btn);
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to download call-wise export", "error");
        resetButton(btn);
      }
      return;
    }

    const analysisTabBtn = target.closest<HTMLButtonElement>("[data-analysis-tab]");
    if (analysisTabBtn?.dataset.analysisTab) {
      analysisTab = analysisTabBtn.dataset.analysisTab;
      resetPages();
      refreshAnalysisTabContent();
      return;
    }

    const personSortBtn = target.closest<HTMLButtonElement>("[data-person-sort]");
    if (personSortBtn?.dataset.personSort) {
      const nextSort = personSortBtn.dataset.personSort as keyof AnalysisPerson;
      if (analysisPersonSort === nextSort) {
        analysisPersonSortDir = analysisPersonSortDir === "desc" ? "asc" : "desc";
      } else {
        analysisPersonSort = nextSort;
        analysisPersonSortDir = "desc";
      }
      refreshAnalysisTabContent();
      return;
    }

    const filter = target.closest<HTMLButtonElement>("[data-filter]");
    if (filter?.dataset.filter && activeView === 'mappings' && viewRoot?.contains(filter)) {
      activeMappingType = filter.dataset.filter as MappingType | "all";
      renderMappings();
      return;
    }

    if (target.closest('#scan-mappings')) {
      if (mappingScanPending || activeView !== 'mappings' || !isAdminUser()) return;
      if (mappingSavePending.size) { showToast('Wait for the mapping save to finish before scanning historical files.', 'warning'); return; }
      const btn = target.closest<HTMLButtonElement>("#scan-mappings");
      const account = currentUser, requestedView = viewSeq, requestedRender = renderSeq, root = viewRoot;
      const operation = ++mappingScanSequence;
      const current = () => operation === mappingScanSequence && account === currentUser && requestedView === viewSeq && requestedRender === renderSeq && root === viewRoot && Boolean(root?.isConnected) && activeView === 'mappings';
      mappingScanPending = true;
      mappingScanConfirmed = false;
      lockMappingScanControls(true);
      renderMappings();
      try {
        await scanHistoricalMappings();
        if (!current()) return;
        mappingScanConfirmed = true;
        const loaded = await loadMappings(true, current);
        if (!loaded || !current()) return;
        showToast(mappingLoadError ? 'Historical scan completed. Reload the mapping list with Try again; do not repeat the scan.' : 'Historical scan complete. Unsaved edits have been kept.', mappingLoadError ? 'warning' : 'success');
      } catch (error) {
        if (current()) showToast(error instanceof Error ? error.message : "Scan failed", "error");
      } finally {
        if (operation === mappingScanSequence) {
          mappingScanPending = false;
          lockMappingScanControls(false);
          if (account === currentUser && activeView === 'mappings') viewRoot?.querySelector('[data-mapping-scan-status]')?.remove();
          if (current()) {
            const recoverFocus = document.activeElement === document.body || document.activeElement === btn;
            renderMappings();
            if (recoverFocus) viewRoot?.querySelector<HTMLButtonElement>('[data-retry-mappings], #scan-mappings')?.focus();
          }
        }
      }
      return;
    }

    if (target.id === "run-historical-import") {
      if (!confirmAction("This will run a full historical import and may modify the database. Continue?")) return;
      const btn = target.closest<HTMLButtonElement>("#run-historical-import");
      setButtonLoading(btn, true, "Run Historical Import");
      try {
        const result = await runHistoricalImport();
        const output = document.querySelector<HTMLPreElement>("#import-result");
        if (output) output.textContent = JSON.stringify(result, null, 2);
        showToast(`Import complete: ${result.import.duty_assignments_created ?? 0} assignments`, "success");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Import failed", "error");
      } finally {
        resetButton(btn);
      }
      return;
    }

    const removeMemberFilter = target.closest<HTMLButtonElement>('[data-remove-member-filter]');
    if (removeMemberFilter) {
      const key = removeMemberFilter.dataset.removeMemberFilter;
      if (key === 'search') memberSearch = '';
      else if (key === 'status') memberStatusFilter = 'active';
      else if (key === 'position') memberPositionFilter = 'all';
      else if (key === 'call') memberCallLevelFilter = 'all';
      renderMembersView();
      document.getElementById('member-search')?.focus({preventScroll:true});
      return;
    }

    if (target.id === "clear-member-filters") {
      memberSearch = "";
      memberStatusFilter = "active";
      memberPositionFilter = "all";
      memberCallLevelFilter = "all";
      memberSort = "name";
      memberSortDirection = "asc";
      saveFocus();
      renderMembersView();
      restoreFocus();
      return;
    }

    const statusToggle = target.closest<HTMLButtonElement>("[data-member-status]");
    if (statusToggle?.dataset.memberStatus) {
      memberStatusFilter = statusToggle.dataset.memberStatus as typeof memberStatusFilter;
      saveFocus();
      renderMembersView();
      restoreFocus();
      return;
    }

    if (target.closest("#import-member-csv")) {
      const csvAccount = currentUser, csvView = viewSeq, csvRoot = viewRoot;
      openMemberCsvImport(() => { void renderMembers(); }, () => {
        if (currentUser !== csvAccount || activeView !== "members" || viewSeq !== csvView
          || viewRoot !== csvRoot || !csvRoot?.isConnected) return;
        void renderMembers();
      });
      return;
    }
    const statusAction = target.closest<HTMLButtonElement>("[data-archive-member], [data-restore-member]");
    if (statusAction) {
      const id = statusAction.dataset.archiveMember || statusAction.dataset.restoreMember;
      if (id) void openMemberWorkspaceWithParent(id, isAdminUser(), onMemberWorkspaceChanged, filteredMembers().map(m => m.id), "details", statusAction.dataset.archiveMember ? "archived" : "active");
      return;
    }

    const callChip = target.closest<HTMLButtonElement>("[data-call-chip]");
    if (callChip?.dataset.callChip) {
      const clicked = callChip.dataset.callChip;
      memberCallLevelFilter = memberCallLevelFilter === clicked ? "all" : clicked;
      saveFocus();
      renderMembersView();
      restoreFocus();
      return;
    }

    const memberSortButton = target.closest<HTMLButtonElement>("[data-member-sort]");
    if (memberSortButton?.dataset.memberSort) {
      const nextSort = memberSortButton.dataset.memberSort;
      if (memberSort === nextSort) {
        memberSortDirection = memberSortDirection === "asc" ? "desc" : "asc";
      } else {
        memberSort = nextSort;
        memberSortDirection = "asc";
      }
      updateMemberResults();
      return;
    }

    if (target.id === "create-member") {
      return;
    }

    // Member admin tools: the server previews first and changes nothing until confirmed.
    if (target.id === "cleanup-members") {
      void reviewAndApply<CleanupMembersResult>({
        title: "Clean invalid member names",
        intro: "Tidies stray marks and labels from member names. Names that would clash with another member are listed, never merged.",
        confirmLabel: "Apply name clean-up",
        run: cleanupInvalidMembers,
        changeCount: (p) => (p.renames?.length ?? 0) + (p.to_delete?.length ?? 0),
        sections: (p) => [
          { title: "Will be renamed", tone: "success", rows: p.renames ?? [], note: "Renamed when you confirm." },
          { title: "Will be removed", tone: "danger", rows: p.to_delete ?? [], note: "Not real people (placeholders); removed when you confirm." },
          { title: "Clashes: not changed", tone: "warning", rows: p.collisions ?? [], note: "Left alone. Merge by hand if they are the same person." },
        ],
        onApplied: async (r) => {
          showToast(`${r.normalized} names cleaned, ${r.deleted} removed`, "success");
          await renderMembers();
        },
      });
      return;
    }

    if (target.id === "archive-all-members") {
      void openArchiveAll(async () => {
        members = await getMembers();
        await renderMembers();
      });
      return;
    }

    if (target.id === "review-duplicates") {
      void import("./member-duplicates").then(({ openSuspectedDuplicates }) =>
        openSuspectedDuplicates(async () => {
          members = await getMembers();
          await renderMembers();
        }));
      return;
    }

    if (target.id === "prefill-call-levels") {
      void reviewAndApply<CallLevelPrefillResult>({
        title: "Prefill call levels",
        intro: "Reads the trusted unitwise list. Only names that certainly match one member are changed; everything else needs your decision.",
        confirmLabel: "Set these call levels",
        run: prefillCallLevels,
        changeCount: (p) => p.changes ?? (p.rows ?? []).filter((r) => r.action === "set").length,
        sections: (p) => [
          { title: "Will change", tone: "success", rows: (p.rows ?? []).filter((r) => r.action === "set"), note: "Set when you confirm." },
          { title: "Needs a decision: not changed", tone: "warning", rows: (p.rows ?? []).filter((r) => r.action === "review"),
            note: "The name is shared, unknown or listed at two levels. Set these in each member's profile." },
        ],
        onApplied: async (r) => {
          showToast(`${r.changes ?? r.matched} call levels set`, "success");
          await renderMembers();
        },
      });
      return;
    }

    if (target.id === "reconcile-roster") {
      void reviewAndApply<RosterReconciliationResult>({
        title: "Reconcile with the trusted roster",
        intro: "Matches the department's trusted list to member records. Only certain matches are renamed or merged; similar names are listed for you to decide.",
        confirmLabel: "Apply roster changes",
        run: reconcileTrustedRoster,
        changeCount: (p) => p.created_people + p.renamed_people + p.merged_people + p.aliases_created + p.designations_created,
        sections: (p) => {
          const rows = p.rows ?? [];
          return [
            { title: "Will be merged", tone: "danger", rows: rows.filter((r) => r.action === "merge"), note: "Records with the identical name are combined into one member." },
            { title: "Will be renamed", tone: "success", rows: rows.filter((r) => r.action === "rename"), note: "Renamed to the roster spelling; the old name is kept as an alias." },
            { title: "Will be created", tone: "success", rows: rows.filter((r) => r.action === "create"), note: "Not in the member list and not close to anyone." },
            { title: "Needs a decision: not changed", tone: "warning",
              rows: rows.filter((r) => r.status !== "matched" && r.action !== "create"),
              note: "Close to an existing member, shared or conflicting. Resolve by hand." },
          ];
        },
        onApplied: async (r) => {
          showToast(`Roster applied: ${r.renamed_people} renamed, ${r.merged_people} merged, ${r.created_people} created`, "success");
          await renderMembers();
        },
      });
      return;
    }

    if (target.id === "create-account") {
      return;
    }

    if (target.closest('[data-retry-accounts]')) {
      if (activeView === 'accounts') {
        const button = target.closest<HTMLButtonElement>('[data-retry-accounts]')!;
        button.disabled = true;
        try { await renderAccounts(); }
        finally { if (button.isConnected) button.disabled = false; }
      }
      return;
    }

    if (target.closest('[data-retry-mappings]')) {
      if (activeView === 'mappings' && !mappingScanPending) {
        const button = target.closest<HTMLButtonElement>('[data-retry-mappings]')!;
        if (button.disabled) return;
        const account = currentUser, requestedView = viewSeq, requestedRender = renderSeq, root = viewRoot;
        const current = () => account === currentUser && requestedView === viewSeq && requestedRender === renderSeq && root === viewRoot && Boolean(root?.isConnected) && activeView === 'mappings';
        button.disabled = true;
        button.textContent = 'Refreshing…';
        try {
          const loaded = await loadMappings(true, current);
          if (loaded && current()) {
            const recoverFocus = document.activeElement === document.body || document.activeElement === button;
            renderMappings();
            if (recoverFocus) viewRoot?.querySelector<HTMLButtonElement>('[data-retry-mappings], #scan-mappings')?.focus();
          }
        } finally {
          if (button.isConnected) { button.disabled = false; button.textContent = 'Try again'; }
        }
      }
      return;
    }

    if (target.closest('[data-retry-diagnostics]')) {
      if (activeView === 'diagnostics') await renderDiagnostics();
      return;
    }

    if (target.id === "copy-diagnostics") {
      const pre = document.querySelector<HTMLPreElement>("#diagnostics-pre");
      const button = target as HTMLButtonElement;
      if (pre && button.isConnected && !button.disabled) {
        const operator = currentUser, submittedView = viewSeq, submittedRender = renderSeq, submittedRoot = viewRoot;
        const current = () => !signal.aborted && Boolean(operator) && currentUser === operator
          && activeView === "diagnostics" && viewSeq === submittedView && renderSeq === submittedRender
          && viewRoot === submittedRoot && pre.isConnected;
        if (!current()) return;
        let interactionMoved = false;
        const trackFocus = (event: FocusEvent) => {
          if (event.target !== button && event.target !== document.body) interactionMoved = true;
        };
        const trackPointer = (event: PointerEvent) => {
          if (event.target instanceof Node && !button.contains(event.target)) interactionMoved = true;
        };
        document.addEventListener("focusin", trackFocus, { signal });
        document.addEventListener("pointerdown", trackPointer, { signal });
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        button.textContent = "Copying…";
        try {
          if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
          await navigator.clipboard.writeText(pre.textContent || "");
          if (current()) showToast("Diagnostics copied to clipboard", "success");
        } catch {
          if (!current()) return;
          if (!interactionMoved && pre.closest<HTMLDetailsElement>("details")?.open) {
            pre.focus();
            const range = document.createRange();
            range.selectNodeContents(pre);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
          }
          showToast("Copy unavailable. Select the diagnostics text and copy it manually.", "error");
        } finally {
          document.removeEventListener("focusin", trackFocus);
          document.removeEventListener("pointerdown", trackPointer);
          // Release only this original control, even after a same-account profile
          // update replaces currentUser. Feedback and focus still require current().
          if (button.isConnected && document.getElementById("copy-diagnostics") === button) {
            button.disabled = false;
            button.removeAttribute("aria-busy");
            button.textContent = "Copy JSON";
          }
        }
      }
      return;
    }

    const designationButton = target.closest<HTMLButtonElement>("[data-add-designation]");
    if (designationButton?.dataset.addDesignation) {
      const personId = designationButton.dataset.addDesignation;
      const designation = document.querySelector<HTMLInputElement>(
        `[data-designation="${personId}"]`,
      )?.value;
      const effectiveFrom = document.querySelector<HTMLInputElement>(
        `[data-designation-date="${personId}"]`,
      )?.value;
      if (!designation || !effectiveFrom) {
        showToast("Please enter designation and effective date", "warning");
        return;
      }
      try {
        await addMemberDesignation(personId, designation, effectiveFrom);
        showToast("Designation added", "success");
        await renderMembers();
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Failed to add designation", "error");
      }
      return;
    }


    const referenceRetry = target.closest<HTMLButtonElement>("[data-retry-mapping-references]");
    if (referenceRetry) {
      if (referenceRetry.disabled || activeView !== "mappings" || !mappingReferenceDetails || !mappingReferenceOwnerCurrent?.()) return;
      const details = mappingReferenceDetails, current = mappingReferenceOwnerCurrent;
      const ownedFocus = document.activeElement === referenceRetry;
      mappingReferenceRetrying = true;
      try { await details.load(); }
      finally {
        if (current() && mappingReferenceDetails === details) {
          mappingReferenceRetrying = false;
          paintMappingReferenceDetails();
          if (ownedFocus && (document.activeElement === referenceRetry || document.activeElement === document.body)) {
            (referenceRetry.hidden ? viewRoot?.querySelector<HTMLElement>("[data-manage-reference-catalog]") : referenceRetry)?.focus({preventScroll: true});
          }
        }
      }
      return;
    }
    const save = target.closest<HTMLButtonElement>("[data-save]");
    if (save?.dataset.save) {
      if (mappingScanPending || mappingSavePending.has(save.dataset.save) || save.disabled || activeView !== 'mappings' || !isAdminUser()) return;
      const mapping = mappings.find((item) => item.id === save.dataset.save);
      if (!mapping) return;
      const account = currentUser, requestedView = viewSeq, root = viewRoot;
      const operation = {token: Symbol('mapping-save'), controls: new Map<HTMLInputElement | HTMLSelectElement | HTMLButtonElement, boolean>()};
      const current = () => account === currentUser && requestedView === viewSeq && root === viewRoot && Boolean(root?.isConnected) && activeView === 'mappings' && mappingSavePending.get(mapping.id)?.token === operation.token;
      mappingSavePending.set(mapping.id, operation);
      lockPendingMappingSaves();
      setButtonLoading(save, true, "Save");
      try {
        const saved = await updateMapping(mapping);
        if (!current()) return;
        updateLocalMapping(saved.id, saved, false);
        showToast("Mapping saved", "success");
        renderMappings();
      } catch (error) {
        if (!current()) return;
        showToast(error instanceof Error ? error.message : "Save failed", "error");
        resetButton(save);
      } finally {
        if (mappingSavePending.get(mapping.id)?.token === operation.token) {
          mappingSavePending.delete(mapping.id);
          operation.controls.forEach((disabled, control) => { if (control.isConnected) control.disabled = disabled; });
          if (account === currentUser && activeView === 'mappings') lockPendingMappingSaves();
        }
      }
    }
  };
  viewRoot?.addEventListener("click", handleViewClick);
  // The day overlay lives outside the inert app shell; retain its existing action handlers.
  document.addEventListener("click", event => {
    const target = event.target as HTMLElement;
    if (target.closest("#rota-day-modal, #leave-day-modal") && !viewRoot?.contains(target)) void handleViewClick(event);
  }, { signal });

  document.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-startup-retry]')) { void bootApp(); return; }
    const help = target.closest<HTMLButtonElement>('[data-help]');
    if (help && !help.matches('.rr-help')) {
      const open = help.getAttribute('aria-expanded') === 'true';
      help.setAttribute('aria-expanded', String(!open));
      help.parentElement?.querySelector('[data-help-content]')?.remove();
      if (!open) {
        const explanation = document.createElement('span');
        explanation.dataset.helpContent = '';
        explanation.className = 'help-content';
        explanation.setAttribute('role', 'status');
        explanation.textContent = help.dataset.help || '';
        help.after(explanation);
      }
      return;
    }
    const memberLink = target.closest<HTMLButtonElement>("[data-open-member]");
    if (memberLink?.dataset.openMember && !viewRoot?.contains(memberLink) && !memberLink.closest("#rota-day-modal")) {
      void openMemberWorkspaceWithParent(memberLink.dataset.openMember, isAdminUser(), onMemberWorkspaceChanged, [], memberLink.dataset.profileTab || "overview");
      return;
    }

    const mobileMoreView = target.closest<HTMLButtonElement>("[data-mobile-more-view]");
    if (mobileMoreView?.dataset.mobileMoreView) {
      navigateToView(mobileMoreView.dataset.mobileMoreView);
      return;
    }
    if (target.matches("[data-close-mobile-more]") || target.id === "mobile-more-menu") {
      closeMobileMoreMenu();
      return;
    }
    const reviewActionButton = target.closest<HTMLElement>("[data-review-action-kind]");
    if (reviewActionButton) {
      void runReviewAction(reviewActionButton);
      return;
    }
    const reviewFilterButton = target.closest<HTMLButtonElement>("[data-rota-review-filter]");
    if (reviewFilterButton?.dataset.rotaReviewFilter) {
      rotaReviewFilter = reviewFilterButton.dataset.rotaReviewFilter as RotaReviewFilter;
      void renderRotaReview();
      return;
    }
    const reviewSlotButton = target.closest<HTMLButtonElement>("[data-open-rota-review-slot]");
    if (reviewSlotButton?.dataset.openRotaReviewSlot) {
      const slotId = reviewSlotButton.dataset.openRotaReviewSlot;
      openRotaReviewSlotModal(slotId);
      void loadReviewSlotCandidates(slotId);
      return;
    }
    const reviewCandidateButton = target.closest<HTMLButtonElement>("[data-load-review-slot-candidates]");
    if (reviewCandidateButton?.dataset.loadReviewSlotCandidates) {
      void loadReviewSlotCandidates(reviewCandidateButton.dataset.loadReviewSlotCandidates);
      return;
    }
    const acceptReviewIssueButton = target.closest<HTMLButtonElement>("[data-accept-review-issue]");
    if (acceptReviewIssueButton?.dataset.acceptReviewIssue && acceptReviewIssueButton.dataset.reviewIssueCode) {
      void acceptReviewIssueFromPrompt(
        acceptReviewIssueButton.dataset.acceptReviewIssue,
        acceptReviewIssueButton.dataset.reviewIssueCode,
      );
      return;
    }
    const reviewDayButton = target.closest<HTMLButtonElement>("[data-open-rota-day-for-slot]");
    if (reviewDayButton?.dataset.openRotaDayForSlot) {
      closeRotaReviewSlotModal();
      openRotaDayModal(reviewDayButton.dataset.openRotaDayForSlot);
      return;
    }
    const reviewOpener = target.closest<HTMLElement>("[data-open-review-action]");
    if (reviewOpener?.dataset.openReviewAction && !viewRoot?.contains(reviewOpener)) {
      openReviewActionModal(reviewOpener.dataset.openReviewAction);
      return;
    }
    if (target.matches("[data-close-review-slot-modal]") || target.id === "rota-review-slot-modal") {
      closeRotaReviewSlotModal();
    }
    if (target.matches("[data-close-review-action]") || target.id === "review-action-modal") {
      closeReviewActionModal();
    }
    if (target.matches("[data-close-change-password]") || target.id === "change-password-modal") {
      closeChangePasswordModal();
    }
    if (target.matches("[data-close-profile]") || target.id === "profile-modal") {
      closeProfileModal();
    }
    if (target.matches("[data-close-leave-day-modal]") || target.id === "leave-day-modal") {
      closeLeaveDayModal();
    }
    if (target.matches("[data-close-rota-day-modal]") || target.id === "rota-day-modal") {
      closeRotaDayModal();
    }
    if (target.matches("[data-close-unit-modal]") || target.id === "unit-management-modal") {
      closeUnitModal();
    }
  }, { signal });

  document.addEventListener("keydown", (event) => {
    const expandedHelp = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-help][aria-expanded="true"]');
    if (event.key === 'Escape' && expandedHelp && !expandedHelp.matches('.rr-help')) {
      event.preventDefault();
      expandedHelp.setAttribute('aria-expanded', 'false');
      expandedHelp.parentElement?.querySelector('[data-help-content]')?.remove();
      return;
    }
    if (event.key === 'Tab' && sidebarOpen && !document.querySelector('dialog[open], body > .modal-backdrop, body > .mobile-more-backdrop')) {
      const items = [...document.querySelectorAll<HTMLElement>('.sidebar button:not(:disabled), .sidebar a[href]')].filter((item) => item.getClientRects().length);
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    if (event.key === "Escape" && !event.defaultPrevented) {
      // Native dialogs and open menus own Escape; dismiss only the upper legacy overlay.
      if (document.querySelector('dialog[open]')) return;
      const overlays = [...document.querySelectorAll<HTMLElement>('body > .modal-backdrop, body > .mobile-more-backdrop')];
      const top = overlays[overlays.length - 1];
      const closers: Record<string, () => void> = {
        'rota-review-slot-modal': closeRotaReviewSlotModal,
        'review-action-modal': closeReviewActionModal,
        'change-password-modal': closeChangePasswordModal,
        'profile-modal': closeProfileModal,
        'mobile-more-menu': closeMobileMoreMenu,
        'leave-day-modal': closeLeaveDayModal,
        'rota-day-modal': closeRotaDayModal,
        'unit-management-modal': closeUnitModal,
      };
      if (top && closers[top.id]) { event.preventDefault(); closers[top.id](); return; }
      if (sidebarOpen) { event.preventDefault(); toggleSidebar(false); }
    }
    const target = event.target as HTMLElement;
    if (target.closest('[data-unit-member-action]')) return;
    if (target.closest("[data-open-member]")) return;
    const unitOpener = target.closest<HTMLElement>("[data-open-unit-modal]");
    if (unitOpener?.dataset.openUnitModal && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openUnitModal(unitOpener.dataset.openUnitModal);
    }
    const specialUnitOpener = target.closest<HTMLElement>("[data-open-special-unit-modal]");
    if (specialUnitOpener?.dataset.openSpecialUnitModal && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openSpecialPostingModal(specialUnitOpener.dataset.openSpecialUnitModal);
    }
    const rotaDayOpener = target.closest<HTMLElement>("[data-rota-day]");
    if (rotaDayOpener?.dataset.rotaDay && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openRotaDayModal(rotaDayOpener.dataset.rotaDay);
    }
    const reviewOpener = target.closest<HTMLElement>("[data-open-review-action]");
    if (reviewOpener?.dataset.openReviewAction && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      openReviewActionModal(reviewOpener.dataset.openReviewAction);
    }
  }, { signal });

  viewRoot?.addEventListener("change", async (event) => {
    const target = event.target as HTMLInputElement | HTMLSelectElement;
    if (target instanceof HTMLInputElement && target.dataset.adminSelect) {
      const kind = target.dataset.adminSelect as AdminSelectKind;
      if (target.checked) adminSelection[kind].add(target.value);
      else adminSelection[kind].delete(target.value);
      syncAdminSelection(kind);
      return;
    }
    if (target.id === "member-sort") {
      const [key, direction] = target.value.split(":");
      if (!["name", "call_level", "status"].includes(key) || !["asc", "desc"].includes(direction)) return;
      memberSort = key;
      memberSortDirection = direction as "asc" | "desc";
      updateMemberResults();
      return;
    }
    if (target.id === "member-position-filter") {
      memberPositionFilter = target.value;
      saveFocus();
      renderMembersView();
      restoreFocus();
      return;
    }
    if (target.id === "member-call-filter") {
      memberCallLevelFilter = target.value;
      saveFocus();
      renderMembersView();
      restoreFocus();
      return;
    }
    if (target.id === "leave-month") {
      if (!applyWorkingMonth(target.value)) return;
      leaveImportPreview = null;
      leaveImportFile = null;
      await renderLeave();
      return;
    }
    if (target.id === "unit-month") {
      if (!applyWorkingMonth(target.value)) return;
      unitImportPreview = null;
      unitImportFile = null;
      unitImportFilter = "all";
      unitImportSearch = "";
      unitImportResolutions = {};
      setPage(UNIT_IMPORT_TABLE_ID, 0);
      closeUnitModal();
      unitEditingAssignmentId = null;
      invalidateUnitManagementCache();
      await renderUnitManagement(true);
      return;
    }
    if (target instanceof HTMLSelectElement && target.dataset.unitImportPerson) {
      const rowKey = target.dataset.unitImportPerson;
      unitImportResolutions[rowKey] = { ...unitImportResolutionFor(rowKey), person_id: target.value || undefined };
      await preserveViewport(() => refreshUnitImportPreview(target.value ? "Member selected for import row" : "Member resolution cleared"));
      return;
    }
    if (target instanceof HTMLSelectElement && target.dataset.unitImportUnit) {
      const rowKey = target.dataset.unitImportUnit;
      unitImportResolutions[rowKey] = { ...unitImportResolutionFor(rowKey), unit_id: target.value || undefined };
      await preserveViewport(() => refreshUnitImportPreview(target.value ? "Unit selected for import row" : "Unit resolution cleared"));
      return;
    }
    if (target instanceof HTMLSelectElement && target.dataset.unitImportPosting) {
      const rowKey = target.dataset.unitImportPosting;
      unitImportResolutions[rowKey] = { ...unitImportResolutionFor(rowKey), posting_type: target.value || undefined };
      await preserveViewport(() => refreshUnitImportPreview(target.value ? "Posting selected for import row" : "Posting resolution cleared"));
      return;
    }
    if (target instanceof HTMLSelectElement && target.name === "posting_type") {
      const correctionForm = target.closest<HTMLFormElement>("#unit-import-correction-form");
      if (correctionForm) {
        const unitSelect = correctionForm.querySelector<HTMLSelectElement>("[name='unit_id']");
        if (unitSelect) {
          const specialPosting = SPECIAL_UNIT_POSTING_KEYS.has(target.value);
          unitSelect.disabled = specialPosting;
          if (specialPosting) unitSelect.value = "";
        }
        return;
      }
    }
    if (target.id === "rota-setup-month") {
      if (!applyWorkingMonth(target.value)) return;
      await renderRotaSetup();
      return;
    }
    if (target.id === "rota-template-month") {
      if (!applyWorkingMonth(target.value)) return;
      rejectedRotaCandidates.clear();
      closeRotaDayModal();
      await renderRotaTemplate();
      return;
    }
    if (target.id === "rota-template-fast-mode" && target instanceof HTMLInputElement) {
      rotaTemplateFastMode = target.checked;
      safeLocalStorage.setItem("duty_rota_template_fast_mode", rotaTemplateFastMode ? "1" : "0");
      rejectedRotaCandidates.clear();
      closeRotaDayModal();
      await renderRotaTemplate();
      return;
    }
    if (target.id === "rota-review-month") {
      if (!applyWorkingMonth(target.value)) return;
      exchangeSelectedAssignmentId = "";
      await renderRotaReview();
      return;
    }
    if (target.id === "exchange-assignment") {
      await loadExchangeCandidatesForAssignment(target.value);
      return;
    }
    if (target.id === "rota-publish-month") {
      if (!applyWorkingMonth(target.value)) return;
      await renderRotaPublish();
      return;
    }
    if (target.dataset.callLevel) {
      if (!isAdminUser()) return;
      const member = members.find((item) => item.id === target.dataset.callLevel);
      if (!member) return;
      const proposed = { ...member, call_level: target.value || null };
      saveFocus();
      try {
        const saved = await updateMember(proposed);
        Object.assign(member, saved);
        memberAudit = await getMemberAudit();
        showToast("Call level updated", "success");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Update failed", "error");
        renderMembersView();
      }
      restoreFocus();
      return;
    }

    const id = target.dataset.id;
    const field = target.dataset.field as keyof AdminMapping | undefined;
    if (!id || !field) return;
    if (mappingScanPending || mappingSavePending.has(id)) return;

    const patch: Partial<AdminMapping> = { [field]: target.value || null };
    if (field === "target_key") {
      patch.target_label = targetLabelForKey(target.value);
      patch.status = target.value ? "reviewed" : "needs_review";
    }
    updateLocalMapping(id, patch);
    const row = target.closest("tr");
    if (row) {
      row.classList.add("dirty");
      if (field === "target_key") {
        const review = row.querySelector<HTMLSelectElement>('[data-field="status"]');
        const label = row.querySelector<HTMLInputElement>('[data-field="target_label"]');
        if (review) review.value = patch.status ?? "needs_review";
        if (label) label.value = patch.target_label ?? "";
      }
    }
    paintMappingReferenceDetails();
  });

  viewRoot?.addEventListener("input", (event) => {
    const target = event.target as HTMLInputElement;
    if (target.id === 'new-member-name') {
      memberAddDraft = target.value;
      syncMemberCreateControls();
      return;
    }
    if (target.id === "publish-approval-note") {
      target.removeAttribute("aria-invalid");
      return;
    }
    if (target.id === "analysis-person-search") {
      analysisPersonSearch = target.value;
      setPage("personnel", 0);
      refreshPersonnelResultsInPlace();
      return;
    }
    if (target.id === "mapping-search") {
      mappingSearch = target.value;
      renderMappings();
      return;
    }
    if (target.id === "eligibility-group-search") {
      filterEligibilityGroups(target.value);
      return;
    }
    if (target.id === "cluster-member-search") {
      filterClusterMembers(target.value);
      return;
    }
    if (target.id === "unit-import-search") {
      unitImportSearch = target.value;
      setPage(UNIT_IMPORT_TABLE_ID, 0);
      scheduleUnitImportPreviewRender();
      return;
    }
    if (target.id !== "member-search") return;
    memberSearch = target.value;
    updateMemberResults();
  });
}

/** Build the signed-in shell, load the first screen and wire events (called at startup and after sign-in). */
async function bootApp() {
  connectionStatus?.dispose();
  renderShell();
  refreshShellRefs();
  const root = viewRoot;
  let account = currentUser;
  const startedView = viewSeq;
  const checker = bindConnectionStatus(document.querySelector<HTMLDetailsElement>('#connection-checker')!);
  connectionStatus = checker;
  const current = () => root === viewRoot && Boolean(root?.isConnected) && account === currentUser && connectionStatus === checker;
  // Navigation works immediately; it must not wait for the first screen's data.
  bindNavigation();
  bindViewEvents();
  if (viewRoot) viewRoot.innerHTML = pageSkeleton("Overview");
  try {
    const health = await checker.check();
    if (!current()) return;
    if (!health.ok) throw health.error;
    const loadedAccount = currentUser ?? await getCurrentUser();
    if (!current()) return;
    currentUser = loadedAccount;
    account = loadedAccount;
    if (isAdminUser()) {
      void loadMappings().catch(() => undefined);
    }
    if (startedView !== viewSeq) return;
    const requested = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('view');
    const linked = routeFromHash(window.location.hash, visibleNavItems().map(item => item.view)) || 'overview';
    if (activeView === "overview" && linked === "overview") {
      await renderOverview();
      if (!current() || startedView !== viewSeq) return;
    }
    else navigateToView(linked, 'replace');
    if (!current()) return;
    if (activeView === linked) updateRouteAvailabilityNotice(requested ?? undefined);
  } catch (error) {
    if (!current() || startedView !== viewSeq) return;
    if (viewRoot) {
      viewRoot.innerHTML = `
        <section class="panel">
          <h3>Startup unavailable</h3>
          <p role="alert">${escapeHtml(error instanceof Error ? error.message : "Unable to load admin data")}</p>
          <button type="button" class="primary" data-startup-retry>Retry startup</button>
        </section>
      `;
    }
  }
}

/**
 * Wide tables scroll inside their panel on small screens. Keyboard users need to be able to
 * focus such a region to scroll it, so any panel that actually overflows gets a tab stop and
 * a name taken from its heading.
 */
function labelScrollableRegions(root: ParentNode) {
  root.querySelectorAll<HTMLElement>(".table-panel, .table-scroll, .member-import-table, .bar-chart").forEach((region) => {
    const scrolls = region.scrollWidth > region.clientWidth + 1 || region.scrollHeight > region.clientHeight + 1;
    if (!scrolls || region.hasAttribute("tabindex")) return;
    region.tabIndex = 0;
    if (!region.hasAttribute("aria-label") && !region.hasAttribute("aria-labelledby")) {
      const heading = (region.querySelector("h3, h4, caption") ?? region.closest(".panel")?.querySelector("h3"))?.textContent?.trim();
      region.setAttribute("role", "region");
      region.setAttribute("aria-label", heading ? `${heading} (scrollable)` : "Scrollable table");
    }
  });
}

let scrollRegionFrame = 0;
const scrollRegionObserver = new MutationObserver(() => {
  cancelAnimationFrame(scrollRegionFrame);
  scrollRegionFrame = requestAnimationFrame(() => labelScrollableRegions(document));
});
scrollRegionObserver.observe(document.body, { childList: true, subtree: true });
window.addEventListener("resize", () => {
  labelScrollableRegions(document);
  revealAnalysisTab(document.querySelector<HTMLElement>('.analysis-tabs [role="tab"]:focus') ?? document.querySelector<HTMLElement>('.analysis-tabs [aria-selected="true"]'));
  toggleSidebar(sidebarOpen);
  if (window.innerWidth > 768) {
    closeMobileMoreMenu();
  }
});

/** Entry point: try the stored token; fall back to the login screen. */
async function boot() {
  try {
    currentUser = await getCurrentUser();
    await bootApp();
  } catch {
    renderLogin();
  }
}

window.addEventListener('popstate', () => {
  if (!currentUser) return;
  const requested = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('view');
  const linked = routeFromHash(window.location.hash, visibleNavItems().map(item => item.view)) || 'overview';
  if (linked !== activeView) navigateToView(linked, 'replace');
  else if (linked === 'user-guide' && !revealGuideSection()) {
    cancelScrollRestore?.();
    sectionTitle?.focus({preventScroll: true});
    window.scrollTo({top: 0, left: 0, behavior: 'instant'});
  }
  if (activeView === linked) updateRouteAvailabilityNotice(requested ?? undefined);
});

function resetPrivateSessionView() {
  resetMappingReferenceDetails();
  disposeRotaRulesPage();
  disposeLimitsPage();
  sessionRecoveryObserver?.disconnect();
  sessionRecoveryObserver = undefined;
  document.getElementById('session-expiry-recovery')?.remove();
  // Clear private surfaces immediately. Do not auto-submit drafts under another account.
  viewSeq++;
  cancelScrollRestore?.();
  viewScrollPositions.clear();
  viewEventController?.abort();
  accountMenuEvents?.abort();
  toggleSidebar(false);
  document.querySelectorAll('dialog, body > .modal-backdrop, body > .mobile-more-backdrop').forEach(element => element.remove());
  resetMemberImport();
  currentUser = null;
  mappingLoadSequence++;
  mappingLoadError = '';
  mappingDraftIds.clear();
  mappingScanSequence++;
  mappingScanPending = false;
  mappingScanConfirmed = false;
  mappingScanControls.clear();
  mappingSavePending.clear();
  mappings = [];
  options = {duty_types: [], mapping_types: []};
  members = [];
  memberAddDraft = "";
  memberAddPanelOpen = null;
  memberCreatePending = null;
  invalidMembers = {count: 0, people: []};
  accounts = [];
  analysis = null;
  analysisManualReview = null;
  analysisPreflight = null;
  memberAudit = null;
  invalidateUnitManagementCache();
  unitLoadSeq++;
  unitManagement = null;
  units = [];
  unitAssignments = [];
  rotaSetup = null;
  rotaTemplate = null;
  rotaTemplateStats = null;
  rotaSafety = null;
  rotaCandidates = null;
  rotaAutoFill = null;
  rotaReview = null;
  rotaPublish = null;
  leaveRequests = [];
  leaveCalendar = null;
  leaveCalendarView = "month";
  leavePressure = null;
  leaveImportPreview = null;
  leaveImportFile = null;
  unitImportPreview = null;
  unitImportFile = null;
  unitImportResolutions = {};
  unitImportCorrectionRowKey = null;
  unitBoardSearch = "";
  unitBoardCampus = "";
  unitBoardPostingsPage = 0;
  resetUnitMemberLists(true);
  unitManagementConfirmedAt = null;
  unitManagementRefreshError = "";
  unitModalUnitId = null;
  unitModalSpecialPostingType = null;
  unitEditingAssignmentId = null;
  callClusters = [];
  activeCallCluster = null;
  reviewCandidateSlots.clear();
  loadingReviewCandidateSlots.clear();
  rejectedRotaCandidates.clear();
  loadingRotaCandidateSlots.clear();
  loadingRotaCandidateRequests.clear();
  failedExchangeCandidateSlots.clear();
  reviewActionContexts.clear();
  workflowStatus.clear();
  workflowFreshness.clear();
  workflowReadSeq++;
  Object.values(adminSelection).forEach(selection => selection.clear());
  renderLogin();
}

window.addEventListener("duty-rota:session-changed", () => {
  resetPrivateSessionView();
  showToast("Your session changed in another tab. Sign in again before continuing. Any in-flight save must be checked before resubmitting.", "warning");
});

window.addEventListener('duty-rota:session-expired', () => {
  if (!currentUser || document.getElementById('session-expiry-recovery')) return;
  const panel = document.createElement('aside');
  panel.id = 'session-expiry-recovery';
  panel.className = 'frontend-recovery session-recovery';
  panel.setAttribute('aria-label', 'Session recovery');
  const details = document.createElement('details');
  details.open = true;
  const summary = document.createElement('summary');
  summary.textContent = 'Session expired';
  const message = document.createElement('p');
  message.setAttribute('role', 'alert');
  message.textContent = 'Your session was refused by the server. Copy any unsaved work before signing in again. Changes will not be submitted again automatically.';
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'primary';
  action.textContent = 'Sign in again';
  action.onclick = () => {
    if (!window.confirm('Signing in clears the current screen and unsaved drafts. Have you saved or copied your work?')) return;
    clearAuthToken();
    resetPrivateSessionView();
  };
  details.append(summary, message, action);
  panel.append(details);
  const placePanel = () => {
    if (!currentUser) { sessionRecoveryObserver?.disconnect(); return; }
    const nativeDialogs = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]')];
    const legacyDialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')]
      .filter(element => element.getClientRects().length && !element.closest('[inert]'));
    const native = nativeDialogs[nativeDialogs.length - 1];
    const legacy = legacyDialogs[legacyDialogs.length - 1];
    const activeDialog = native ?? legacy;
    const host = activeDialog?.querySelector<HTMLElement>('.mw-content, .person-modal-body') ?? activeDialog ?? document.querySelector<HTMLElement>('.content') ?? document.body;
    if (panel.parentElement !== host) {
      const content = host === document.querySelector('.content') ? document.querySelector('#view-root') : null;
      host.insertBefore(panel, content);
    }
  };
  sessionRecoveryObserver?.disconnect();
  sessionRecoveryObserver = new MutationObserver(placePanel);
  sessionRecoveryObserver.observe(document.body, {childList:true,subtree:true,attributes:true,attributeFilter:['open','inert']});
  placePanel();
});

void boot().finally(markFrontendReady);

installTableReadability();
installListPagination();
document.addEventListener("change", event => {
  const select = event.target as HTMLSelectElement;
  const tableId = select.dataset?.pageSize;
  if (!tableId || ![10, 20, 30, 50, 100].includes(Number(select.value))) return;
  tablePageSizes[tableId] = Number(select.value);
  setPage(tableId, 0);
  refreshAnalysisTabContent();
});
