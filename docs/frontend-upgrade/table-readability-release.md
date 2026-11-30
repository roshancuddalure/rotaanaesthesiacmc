# Table readability and pagination release

Ordinary table words wrap at spaces, and short unit labels such as Unit4 or Unit 4 remain together. Semantic column widths and table-local scrolling preserve readable contents on narrow screens. Existing responsive card layouts remain fluid.

Long shared lists retain original records and controls while paging, with 10/20/30/50/100 rows, First/Previous/Next/Last and page entry. Short tables avoid unnecessary paging. External filters, dynamic row removal, multiple tbody groups, collapsed sections and native pagers are respected. Printing exposes all retained rows. Analysis and unit posting lists gain 50/100-row options and boundary controls.

## Verification

- TypeScript and production build pass; 188 unit tests pass.
- Shared pagination browser regression passes, including retained form edits and printing.
- All 18 actual app sections: 72 phone/desktop light/dark cases pass against a real isolated FastAPI fixture. Source changed during this initial run; the final unchanged-source delta covers Review, Units, Analysis and Mappings at phone/tablet/desktop in both themes: 24 cases and 58 interactions pass.
- Actual November production Review before fix: 351 phone and 101 desktop fragmented tokens, including 20 broken unit labels at each width. Candidate with GET-only production data: zero fragmented words or unit labels at both widths; no document overflow.
- Full database backup restored in isolation: 52 tables / 11,631 rows with matching content. Archive and manifest independently rehashed before release; private archive excluded from Git.

Combined Chromium/Firefox/WebKit stress passes all 18 viewport/theme cases; independent WebKit retry also passes all six. Live deployment receipts are separate gates; see their final JSON status. A WebKit collapsed-summary actionability timeout occurred once; its focused retry passed. Earlier fixture-only accessibility failures and the initial stale unit-test expectation are preserved in local diagnostic evidence. No allocation rules, saved policy or institute rota are changed by this UI release.

## Limits

Automated browser engines and emulated widths were tested; physical devices, software keyboards and human screen-reader audio were not. Existing build bundle-size warnings remain.
