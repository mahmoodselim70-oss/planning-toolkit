# Planning Toolkit Lite

**Version 0.3.0 · Local-first project controls**

A lightweight, browser-based schedule review utility for construction and project controls professionals working with Primavera P6 XER exports.

## Why this project exists

Planning engineers frequently need to inspect schedule exports and compare progress updates without installing another scheduling platform. This project provides a transparent, local-first starting point for these review tasks. All computations are performed in the browser. No server, account, subscription, telemetry, or upload to a third party is required by the application.

## Features

- Read XER activity, project, relationship and assignment records.
- Review missing predecessors/successors, high and negative total float, long remaining durations, mandatory and other constraints, duplicate IDs and activity codes.
- Flag duplicate, self, unknown-type, negative-lag, or external/missing-endpoint relationships.
- Flag activities blocked by cycles in the activity relationship graph.
- Compare two schedule exports by activity code, including additions, removals, changes to selected date fields, duration, float, physical progress, status and constraints.
- Compare internal relationships by activity code and type, including added/removed links and changed lag in hours.
- Compare activity-level assignment budget, actual and remaining costs; show aggregate actual cost changes when all included numeric values are known.
- Review open-end rates, positive/negative lag counts, non-FS relationship rate and missing float counts with documented denominators.
- Show numeric differences alongside before/after values.
- Analyze incremental monthly EVM data and optional cash disbursements, with cumulative S-curves, trends, forecasts, and CSV reports.
- Filter, search, and export review findings in CSV format.
- Use a fully fictional water-network example to explore both review modes without sharing project data.

## Quick start

1. Download or clone this repository.
2. Open **standalone.html** in a modern desktop browser. It contains the HTML, CSS and JavaScript needed to run offline.
3. Choose **Load sample project**, or choose your own XER export and select **Run review**.
4. For update comparisons, choose **Compare updates**, select a reference XER and a current XER, then run the review.
5. For EVM and cash outflow, choose **Cost & EVM** and load the fictional example or import your own monthly CSV.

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

## Development and tests

Node.js 20 or newer; no npm dependencies.

```bash
npm test
npm run build
```

The build recreates standalone.html from the modular source. Keep it committed alongside source changes.

- `src/core.mjs`: parser, audit, comparison and CSV utilities
- `src/app.mjs`: browser interaction
- `src/demo.mjs`: fictional schedule data
- `src/evm.mjs`: validated monthly EVM and cash calculations
- `src/evm-ui.mjs`: charts, data entry and export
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
- WBS, calendars, resource quantities and individual resource assignment changes are not compared.
- Missing-predecessor rate uses incomplete activities excluding start milestones. Missing-successor rate uses incomplete activities excluding finish milestones. High-float rate uses all incomplete activities; non-FS rate uses all recorded relationships including external ties. Rates are not an official compliance score.
- No schedule recalculation, automatic EVM extraction from XER, XER modification, or official DCMA/NWC compliance certification is provided. Monthly EVM accepts nonnegative increments only; negative cost corrections and mixed currency conversions are not supported.
- The parser handles tab-delimited text with UTF-8 or a Windows-1252 fallback. Other encodings and XER export variations may require further work.
- The browser imposes an 80 MB file limit; large schedules may take time to process.

## Roadmap

- Broader real-world XER compatibility testing with synthetic or authorized anonymized files.
- Resource quantity and assignment-level comparisons.
- Calendar-aware checks and relationship date/logic validation.
- More accessible and localized UI.

Contributions and reproducible bug reports are welcome. Never attach confidential client XER exports, credentials or proprietary information to public issues.

## License

MIT — see LICENSE. Confirm that you own or have permission to release all additional code and data contributed to this project.
