# Changelog

## 0.9.0
- Add update-to-update finish movement reporting with separate target-only and forecast/actual date comparisons.
- Show activity and finish milestone shifts, added/removed codes, supporting float/remaining-duration/progress movement and CSV export.
- Preserve unknown values, reject incompatible date bases and document the limits of observational delay review.
- Merge external contributor qianeric-backup's UTF-8 and Windows-1252 regression tests and shared decoding helper (#10, closes #8).
- Add delay-movement tests and browser integration coverage.

## 0.8.0
- Add a configurable 11-check health scorecard with transparent counts, denominators, percentages and limits.
- Distinguish incomplete, unavailable and not applicable checks from within-limit results.
- Export summary and flagged/unknown activity or relationship records as separate CSVs.
- Add scorecard regression tests, real-browser coverage and English/Arabic documentation.

## 0.7.0
- Add whole-export XER preflight for structural/header diagnostics, duplicate identifiers, WBS membership and hierarchy cycles, unresolved links and resource assignments, numeric ranges, dates and status consistency.
- Add searchable findings and CSV export with explicit missing-data and external-scope caveats.
- Include reproducible fictional WBS examples, regression tests and integration coverage.

## 0.6.0
- Reconcile previous and current monthly XERs by stable activity and resource codes, with six quantity/cost measures and signed differences.
- Aggregate multiple assignment records without mixing resource quantities; flag added/removed pairs, decreases and incomplete data.
- Exclude unresolved identities with diagnostic exports and withhold affected totals rather than guessing.
- Add searchable, paginated reporting and complete/filtered CSV exports, a reproducible fictional example and regression/browser integration coverage.
- Add issue templates for authorized synthetic bug reports and feature requests.

## 0.5.0
- Add prospective single-activity delay/recovery duration scenarios, network finish impact, float changes and critical-membership changes.
- Export scenario results without modifying input schedules.
- Add regression and real-browser smoke checks for the scenario workflow.
- Publish verified versioned standalone and source archives through GitHub Releases.

## 0.4.0
- Add interactive Gantt timelines, reference/current date variance, simplified logic CPM and exports.
- Add reproducible triangular Monte Carlo duration risk with percentiles, distribution and target probability.
- Add resource-level quantity and cost summaries with unique-code reference matching and unknown-data handling.
- Add XER/CSV browser integration smoke tests and mobile layout checks, a local-processing CSP and privacy/security documentation.
- Configure GitHub Pages workflow and document enablement.

## 0.3.0
- Add monthly earned value and cost performance module with BAC, PV, EV, AC, SV, CV, CPI, SPI, EAC, ETC, VAC and TCPI.
- Display cumulative S-curves and independent planned/actual cash outflow charts.
- Import validated monthly CSV increments, leave future actuals unknown, and export the calculated report.
- Add fictional data, documentation, arithmetic and validation tests, and standalone event-wiring smoke tests.

## 0.2.0
- Add internal relationship comparison by activity code and type.
- Detect added and removed relationships and modified lag values.
- Compare assignment budget, actual (regular plus overtime), and remaining costs by activity.
- Include numeric differences, cost totals when known, and explicit warnings for incomplete data.
- Expand health-check metrics with open-end ratios, lag counts and relationship-type proportions.
- Add regression tests for comparison edge cases and restore continuous integration configuration.
- Expand synthetic water-network sample to demonstrate new features.

## 0.1.0
- Initial local XER parser, activity audit, update comparison and CSV exports.
