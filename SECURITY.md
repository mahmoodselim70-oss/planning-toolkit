# Security and privacy

Planning Toolkit Lite is a local-first static browser application. It does not contain server-side storage, analytics, account collection, telemetry, or third-party runtime dependencies.

## Review boundaries

- Activity and resource text from imported data is rendered through DOM text nodes, not HTML interpolation.
- File input sizes, numeric parsing and Monte Carlo workload are bounded. CSV export quotes cells and prefixes untrusted text starting with spreadsheet formula characters.
- The Content Security Policy disallows network connections from the app; inline code and styles are allowed to support the local standalone edition and dynamic chart layout. The policy is a supplemental defense, not a guarantee of security.
- The intentional download of local reports uses browser-generated object URLs.
- Automated tests cover parser edge cases, calculations, and actual browser smoke checks in CI, including uploaded text and local operation.
- This is a best-effort code review and test strategy, not an independent penetration test or formal security certification.

Do not post confidential XER/CSV data, client information, passwords or tokens to public issues. Report a reproducible vulnerability using a synthetic input and request a private reporting channel from the maintainer if necessary.
