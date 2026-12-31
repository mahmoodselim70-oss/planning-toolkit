# Planning Toolkit Lite

**Version 0.9.0 · Local-first project controls**

A free, open-source browser-based schedule review utility for planning engineers, construction teams and project controls professionals working with Primavera P6 XER exports.

**[Try the live demo — no installation or account required](https://mahmoodselim70-oss.github.io/planning-toolkit/)** · [Download offline version](https://github.com/mahmoodselim70-oss/planning-toolkit/releases/latest) · [دليل الاستخدام بالعربي](docs/quick-start-ar.md)

### Try a 3-minute planning exercise

Open the demo, choose **Update reconciliation** and click **Load sample project**. The fictional water-network schedule demonstrates an actual quantity increase of **+200** and an actual cost increase of **+20,000** for activity A120 / resource EXC. Switch the measure and export the CSV for review in Excel.

**[Share your test result or suggest the next feature](https://github.com/mahmoodselim70-oss/planning-toolkit/issues/6).** Real feedback from planning engineers is especially welcome; no real project file is required. Please use fictional or authorized anonymized data for public reports.

## Why this project exists

Planning engineers frequently need to inspect schedule exports and compare progress updates without installing another scheduling platform. This project provides a transparent, local-first starting point for these review tasks. All computations are performed in the browser. No server, account, subscription, telemetry, or upload to a third party is required by the application.

## Features

- Read XER activity, project, WBS, relationship and assignment records.
- Run a whole-export preflight to detect structural, WBS, activity, assignment and date integrity issues.
- Evaluate an 11-check schedule health scorecard with configurable screening limits, known eligible denominators and explicit incomplete/unavailable statuses.
- Compare finish-date movements between consecutive updates, separating target-only changes from forecast/actual shifts, and review supporting float, duration and progress changes.
- Review missing predecessors/successors, high and negative total float, long remaining durations, mandatory and other constraints, duplicate IDs and activity codes.
- Flag duplicate, self, unknown-type, negative-lag, or external/missing-endpoint relationships.
- Flag activities blocked by cycles in the activity relationship graph.
- Compare two schedule exports by activity code, including additions, removals, changes to selected date fields, duration, float, physical progress, status and constraints.
- Compare internal relationships by activity code and type, including added/removed links and changed lag in hours.
- Compare activity-level assignment budget, actual and remaining costs; show aggregate actual cost changes when all included numeric values are known.
- Review open-end rates, positive/negative lag counts, non-FS relationship rate and missing float counts with documented denominators.
- Show numeric differences alongside before/after values.
- Analyze incremental monthly EVM data and optional cash disbursements, with cumulative S-curves, trends, forecasts, and CSV reports.
- Review interactive reference/current Gantt bars and activity-level calendar-day start/finish variances.
- Calculate a simplified remaining-duration CPM network with FS/SS/FF/SF relationships and fixed lags.
- Test prospective single-activity delay/recovery scenarios and report impact on logic finish and critical membership.
- Run seeded Monte Carlo duration simulations with optimistic, most-likely and pessimistic factors; view P10/P50/P80/P90 and target probability.
- Summarize and compare resource quantities and costs by unique resource code without aggregating incompatible quantities.
- Reconcile monthly updates at activity × resource level, including before/after quantities and costs, added/removed pairs, decreases, incomplete data and diagnostic CSVs.
- Filter, search, and export review findings in CSV format.
- Use a fully fictional water-network example to explore the schedule review modes without sharing project data.

## Quick start

1. Use the [live demo](https://mahmoodselim70-oss.github.io/planning-toolkit/) or download/clone this repository.
2. Open **standalone.html** in a modern desktop browser. It contains the HTML, CSS and JavaScript needed to run offline.
3. Choose **Load sample project**, or choose your own XER export and select **Run review**.
4. For update comparisons, choose **Compare updates**, select a reference XER and a current XER, then run the review.
5. For EVM and cash outflow, choose **Cost & EVM** and load the fictional example or import your own monthly CSV.
6. Choose **Timeline & logic** for Gantt, date variance, simplified CPM and Monte Carlo risk. A reference schedule is optional.
7. Choose **Resources** for assignment totals and optional reference matching.
8. Choose **Update reconciliation** to compare the previous and current monthly XERs (one project in each) by activity and resource.
9. Choose **XER preflight** before analysis to screen the entire export for integrity findings.
10. Choose **Health scorecard** to check one project against configurable thresholds and export both summary and supporting records.
11. Choose **Delay movement** with previous/current exports of the same project scope.

Alternatively, launch the modular source with a local web server:

```bash
python3 -m http.server 8080
```

Open http://localhost:8080 in your browser. No Python package installation is necessary. The root index.html also works as a static GitHub Pages site.

## Monthly earned value and cash outflow

The Cost & EVM module uses explicit, user-supplied monthly data rather than guessing historical values from a single XER file. Enter the same approved scope and currency for BAC, planned value (PV), earned value (EV) and actual incurred cost (AC). The CSV format is:

```csv
period,planned_value,earned_value,actual_cost,planned_cash,actual_cash
2027-01,100000,80000,90000,90000,85000
2027-02,150000,130000,145000,140000,130000
2027-03,200000,,,180000,
```

- Amounts are **monthly increments**, not cumulative amounts. Use decimal numbers without thousands separators, consecutive YYYY-MM periods, and explicit zeroes for reported zero amounts.
- Leave EV and AC blank for future periods; the chart does not invent future actuals. Enter both optional cash columns or omit both. If included, cash paid is reported for the same completed reporting periods and is separate from incurred AC.
- BAC is the approved Budget at Completion. The tool reports a warning if the total planned-value horizon differs from BAC. EV/BAC is a cost-weighted earned-value ratio, not necessarily physical progress.
- SV = EV − PV, CV = EV − AC, SPI = EV/PV, CPI = EV/AC, EAC = AC + (BAC − EV)/CPI, ETC = EAC − AC, VAC = BAC − EAC and TCPI to BAC = (BAC − EV)/(BAC − AC).
- Forecasts are trend-based, not guaranteed. Undefined ratios and estimates are shown as N/A. A forecast is suppressed if earned value exceeds BAC. The completed-scope case uses AC as EAC.
- Planned and actual cash outflows are independent user inputs. Cash variance is planned paid less actual paid; it is not a profitability measure and must not be confused with cost variance.
- The chart is cumulative, and the monthly table and CSV preserve the underlying values. The sample CSV is fictional.

## Timeline, logic and duration risk

The timeline reads target start/finish fields from the reference schedule (or the current target fields if there is no reference). Current dates prefer actual, then early, then target fields independently for start and finish. Comparisons match activity codes. Missing/invalid or unmatched dates are shown as unavailable. Variances use calendar hours divided by 24, not working days; timezone-free XER clock values are interpreted consistently without local-time conversion. The latest-finish variance uses only matched activities with valid date pairs, not a contractual completion milestone.

The CPM model builds a directed acyclic graph using remaining duration hours (zero for completed activities and milestones) and FS/SS/FF/SF links and fixed lag hours. It calculates earliest and latest start/finish offsets and zero-float activities relative to a common origin and network finish. It stops on cycles, invalid durations and unsupported or missing internal relationship information. Missing/external endpoints and exact duplicate relationships are counted and excluded. It does **not** replicate P6 calendar, actual-date, constraint, resource-leveling or longest-path scheduling behavior.

The what-if duration scenario changes one incomplete non-milestone activity by a user-supplied number of hours and compares network finish, affected activity dates, float changes and newly/no-longer zero-float activities. It is a prospective logic sensitivity screen, not a formal forensic delay analysis, entitlement assessment or time-impact calculation using contractual calendars. No source XER is modified.

The Monte Carlo module uses independent triangular multipliers for every positive remaining duration, with fixed relationship lags. A random seed makes results reproducible. P80 is the 80th percentile of simulated logic finish durations, not a promised finish date. Target probability is the share of runs at or below the user's hours/day-converted duration. Cross-activity correlation, discrete risk events, calendars and resource limits are not modeled. The simulation workload is bounded for browser performance.

## Resource analysis

Resource totals are grouped by `TASKRSRC.rsrc_id`. Quantities use target_qty, act_reg_qty + act_ot_qty, and remain_qty where the fields are present; costs use target_cost, act_reg_cost + act_ot_cost, and remain_cost. The app never combines quantities across resource groups. Confirm the underlying native units, currency and scope. Missing amounts remain unavailable; assignments without a resource ID are counted and excluded. Reference comparisons require unique `RSRC.rsrc_short_name` values; raw internal IDs are not treated as stable cross-export identities. Current-only resources and reference-only resources are not interpreted as zero. Role-only assignments are not compared.

## Monthly update reconciliation

Use the **Update reconciliation** tab for a quantity and cost review before reconciling monthly progress reports or payment-supporting schedules.

1. Select the previous update as the reference XER and the new update as the current XER.
2. Select the same project scope in each and run the review. Both exports need TASKRSRC assignment and RSRC resource metadata.
3. Choose one of six measures: planned, actual or remaining quantity; budget, actual or remaining cost.
4. Search an activity or resource code, filter changes/decreases/incomplete records, and export every comparable field or the filtered measure to CSV. The excluded-records export lists unresolved identities for follow-up.

Matching uses unique `TASK.task_code` and `RSRC.rsrc_short_name`, not database-specific IDs or individual assignment IDs. Multiple assignments to the same activity and resource are summed. A missing numeric field remains unknown; zero is used on an absent side only when the identity is resolved and the pair is absent from that export. Unresolved records may suppress affected totals, or all totals for one side when an activity is unknown. Changes are current minus reference; a decrease is a review signal, not automatically an error. Potentially in-scope orphan records are included in diagnostics; assignments belonging to known out-of-scope activities are excluded.

Confirm that both files use the same native units, currency, resource codes and project scope. Resource-type changes suppress quantity deltas; different units within the same type cannot be detected reliably. Quantities are never summed across unlike resources. A renamed activity or resource may appear as a removal and an addition. Records in a pair are aggregated, so the report cannot identify individual assignment replacement. Quantities and costs are rounded to six decimals for delta reporting. These checks support reconciliation; they do not establish measured quantities, payment entitlement or contractual certification.

**Fictional example:** A120 / EXC moves from 350 to 550 actual quantity and from 35,000 to 55,000 actual cost. Load the sample to reproduce the +200 quantity and +20,000 cost differences. The unchanged A130 / PIPE row can be viewed by choosing All pairs.

## XER preflight

The **XER preflight** tab reviews the entire current export (not just the selected project), including PROJWBS membership/parent references and cycles, duplicate internal IDs and activity codes, malformed row widths and headers, invalid supplied dates, reversed date pairs, actual date/status consistency when both actual-date columns are present, progress percentage/duration range checks, and assignment/link references. Findings are filterable and exported as CSV.

Missing optional table headers are reported rather than interpreted as a clean check. External ties and omitted project root parents can be legitimate; actual milestone dates can differ in representation. The tool flags them for review rather than deleting or changing any source records. It does not enforce all P6 schema rules or certify compliance with a contract or owner standard. The fictional demo intentionally includes activity A150 referring to absent WBS ID 999; use it to reproduce one error.

## Schedule health scorecard

Choose one project and select Health scorecard. Set hours/day, high-float and remaining-duration cutoffs, plus maximum percentages for missing predecessors/successors, high float, long duration, positive lag and non-FS links. Defaults (8 hours/day, 44 days, 5%, 5%, 5%, 5%, 10%) are illustrative and **not** a formal DCMA, NWC or contractual standard. Negative float, primary/secondary mandatory constraints, negative lag and duplicate relationship rows use a zero-percent limit.

Each check presents flagged count, known eligible count, unknown count, observed percentage (flagged / known eligible × 100), limit and result. A percentage equal to the limit is within limit. Unknown values or unknown eligibility cause Incomplete even if known rows alone appear within limit. Missing required columns or malformed relationship structure are Unavailable; zero eligible records are Not applicable. Malformed TASK structures or duplicate activity IDs require preflight review first. A malformed export may have risks outside the scorecard: use the separate whole-file preflight.

Activity checks exclude completed activities. Open-end checks exclude the relevant start/finish milestones and count recorded external connections, but not self-links. Long duration excludes milestones; unsupported activity types cannot reliably determine milestone exemptions. Relationship rates use recorded rows touching selected activities; duplicate rows can influence those rates and are flagged separately. The secondary constraint check needs the secondary column to be exported. No composite numeric compliance grade is calculated.

The summary CSV includes definitions, limits and counts; **Export flagged / unknown records** provides the activity or relationship identifiers and associated check for review. The fictional update has 1 of 5 open activities with high total float (20%), 1 of 4 non-milestone open activities with long duration (25%) and one non-FS link in 7 (about 14.29%). Review the underlying project requirements, calendars, external logic and missing values before interpreting the report.

## Update-to-update delay movement

Select the previous update as Reference and the current update as Current, using the same project scope. The **Delay movement** tab compares stable unique activity codes; added and removed codes have no inferred date movement. Malformed activity records, ambiguous codes or multi-project selection are rejected.

For incomplete activities, the selected finish is the early finish when present, otherwise the target finish. Completed activities require actual finish (actual start may serve for a start milestone). Unknown status, invalid preferred dates, missing fields and changed activity types prevent comparable movement. Target-only dates are compared only to other target-only dates, never against actual or early finish. A positive difference is a later finish, negative is earlier; days are elapsed calendar days including fractions, not working days. A target-only slip is not evidence of forecast delay.

Review finish milestones individually and supporting changes to total float and remaining duration (hours), and physical progress (percentage points). Missing/invalid amounts, negative remaining duration, or progress outside 0–100 stay unknown. The built-in example shows a +5-day target finish shift for A130 and a +20-point progress movement for A120. The full CSV retains before/after dates, date basis and supporting values. Use the search and movement filter to isolate activities or milestones.

Do not sum activity slips as a project delay, infer delay causes from correlation, or use the report as an extension-of-time assessment. Actual calendar-aware rescheduling, contemporaneous critical path, causation, concurrency, and entitlement analysis remain outside this tool.

## GitHub Pages

The project includes a Pages deployment workflow for a static, public demo with no file-upload backend. In repository **Settings → Pages**, select **GitHub Actions** as the publishing source if Pages has not already been enabled. After changes reach main, the workflow builds, tests, uploads and deploys the static files. No private project data is included. Local processing still applies when using the hosted version.

## Versioned downloads

The release workflow validates the committed build, tests and headless browser checks before publishing a new package.json version with the standalone HTML and source ZIP in GitHub Releases. Use [Releases](https://github.com/mahmoodselim70-oss/planning-toolkit/releases) to download published artifacts.

## Development and tests

Node.js 20 or newer; no npm dependencies.

```bash
npm test
npm run build
npm run test:browser  # requires Chrome/Chromium and Node 22+
```

The build recreates standalone.html from the modular source. Keep it committed alongside source changes.

- `src/core.mjs`: parser, audit, comparison and CSV utilities
- `src/app.mjs`: browser interaction
- `src/demo.mjs`: fictional schedule data
- `src/evm.mjs`: validated monthly EVM and cash calculations
- `src/evm-ui.mjs`: charts, data entry and export
- `src/analysis.mjs`: date comparison, simplified CPM, risk and resource analysis
- `src/analysis-ui.mjs`: Gantt, risk and resource reporting UI
- `src/reconcile.mjs`: monthly activity-resource reconciliation and data-quality diagnostics
- `src/reconcile-ui.mjs`: reconciliation filtering, paging and export
- `src/preflight.mjs`: whole-export integrity checks
- `src/scorecard.mjs`: configurable health metrics and evidence rows
- `src/delay.mjs`: update-to-update finish movement and supporting variance calculations
- `tests/delay.test.mjs`: date basis, movement and scope regression tests
- `tests/scorecard.test.mjs`: scorecard thresholds, coverage and denominator regression tests
- `tests/preflight.test.mjs`: structural and reference integrity regression tests
- `tests/reconcile.test.mjs`: stable matching, numeric validation, aggregation and ambiguity regressions
- `tests/analysis.test.mjs`: schedule logic, risk and resource regression tests
- `scripts/browser-smoke.mjs`: headless Chrome smoke tests for every review tab, upload handling and mobile layout
- `tests/evm.test.mjs`: EVM validation and arithmetic tests
- `tests/standalone.test.mjs`: bundled UI event-wiring smoke tests using a mock DOM, not a real browser
- `tests/core.test.mjs`: automated core unit tests

## Scope and limitations

This is an early-stage, independent review tool—not a scheduling engine, a substitute for professional review, or an official Oracle/Primavera product.

- Days are converted using a user-selected hours-per-day value (default: 8), rather than activity-specific calendars. High float and duration thresholds default to 44 days and are configurable examples, not mandated standards.
- In this tool, the float-at-or-below-zero metric is not equivalent to P6's actual critical path or longest path calculation.
- Most activity checks exclude completed activities. Start milestones are exempt from the missing-predecessor check; finish milestones are exempt from the missing-successor check.
- Missing relationship endpoints may be external ties, rather than invalid data; they are flagged for manual review. Cycle-blocked counts may include downstream activities.
- Activity comparisons are limited to supported TASK fields and match activity codes in one selected project per export. The relationship comparison uses internal activity codes and normalized relationship type; external endpoints, duplicate pair/type keys and unknown relationship types are excluded and counted. Unknown lag values are not guessed.
- Cost comparison requires TASKRSRC columns task_id, target_cost, act_reg_cost, act_ot_cost and remain_cost in both exports. Values are aggregated per activity and compared to two decimals. Missing or nonnumeric cost fields make an activity pair unavailable; project totals for the affected export are suppressed. No assignment records for an activity are treated as zero only when the required assignment tables/columns are present. Check both exports have the same currency and assignment scope. This is not a payment certification.
- WBS, calendars and individual assignment identity changes are not compared. Separate reports provide resource summaries and activity-resource pair reconciliation.
- Missing-predecessor rate uses incomplete activities excluding start milestones. Missing-successor rate uses incomplete activities excluding finish milestones. High-float rate uses all incomplete activities; non-FS rate uses all recorded relationships including external ties. Rates are not an official compliance score.
- No Primavera-compatible schedule recalculation, forensic delay causation, automatic EVM extraction from XER, XER modification, or official DCMA/NWC compliance certification is provided. Monthly EVM accepts nonnegative increments only; negative cost corrections and mixed currency conversions are not supported.
- The parser handles tab-delimited text. **Auto** tries UTF-8 first and falls back to Windows-1252; this behavior is unchanged. For legacy Arabic exports choose **Windows-1256 (legacy Arabic)** from the XER text encoding selector before selecting the current and reference (baseline or previous) schedules. Changing the selection clears both loaded schedules; select them again. Single-byte encodings cannot be reliably detected automatically, so choose the known export code page and check that activity names are correct. Other encodings and XER export variations may require further work. Files are decoded locally in the browser.
- The browser imposes an 80 MB file limit; large schedules may take time to process.

## Roadmap

- Broader real-world XER compatibility testing with synthetic or authorized anonymized files.
- Individual assignment identity comparison (beyond activity-resource pair totals) and calendar-aware checks.
- User-defined activity-level risk factors, correlated scenarios and documented delay methodology extensions.
- More accessible and localized UI.

Contributions and reproducible bug reports are welcome. Never attach confidential client XER exports, credentials or proprietary information to public issues.

## Security

See [SECURITY.md](SECURITY.md) for the local-processing design and security review limits.

## License

MIT — see LICENSE. Confirm that you own or have permission to release all additional code and data contributed to this project.
