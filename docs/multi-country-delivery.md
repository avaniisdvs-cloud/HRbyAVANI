# Multi-country delivery requirements and evidence register

Source baseline: e980d3c9f2dd93b3f82980eedbcbb1f9a1d087d5. A complete Git bundle was verified before product edits. Work proceeds on feat/multi-country-core-hr. No live HR data is needed for the test suite.

## Execution prompt

Deliver one HR workspace per customer group with local employment, policies and payroll context. Use a guided Setup Center operated by HR. Implement the packages below in dependency order. At each gate run the new tests and rerun prior gates; continue automatically only when the gate passes. Capture commit, route, role, test command, outcome and remaining risks. Use only isolated synthetic data. Never treat a draft statutory template as operational or change a live customer database to demonstrate a feature. Deploy accepted builds to a dedicated Vercel Preview with an isolated database and verify its matching commit and routes. Preserve existing UAE behavior, identifiers, business history and current access controls. Follow the companion implementation brief for source and migration details.

| ID | Traceable requirements | Gate | Status |
|---|---|---|---|
| MC-01 | 01a guided country/entity/worksite setup; 01b stable IDs and additive entity context; 01c activation preview and migration dry run | HR can preview India and UAE without code; persisted setup and UAE parity proven against isolated DB before activation | 01a–01c draft flow implemented; isolated migration rehearsal and UAE baseline passed; Preview acceptance pending |
| MC-02 | 02a trusted tenant resolution; 02b Group HR/Entity HR/Payroll/Manager/Employee templates and scope previews; 02c privilege-denial coverage | Two tenants isolated across data surfaces, cross-entity rights limited to duties | Pending |
| MC-03 | 03a effective-dated sequential transfer; 03b employer vs host and service continuity; 03c concurrent jobs as separate capability | Transfer preserves past data and reporting; no overlapping versions within one assignment | Pending |
| MC-04 | 04a reviewed jurisdiction templates; 04b typed policies and effective dates; 04c draft/review/publish, impact preview and compliance dashboard | No draft rule affects requests or pay; explain matched rule and jurisdiction | Pending |
| MC-05 | 05a conditional profile fields; 05b documents and renewals; 05c sensitive field controls, retention and read audit | Appropriate forms and scope, no identifiers in logs, reports or prompts | Pending |
| MC-06 | 06a site calendars and rotating schedules; 06b attendance timezones; 06c leave rules and transfer ledger | India and UAE local date, shift and leave outcomes; UAE parity | Pending |
| MC-07 | 07a workflow templates and routing preview; 07b unified inbox and scoped decisions; 07c delegation, escalation and notifications | Bidirectional India/UAE reporting approvals; unrelated users denied | Pending |
| MC-08 | 08a project timesheet lines with context; 08b line decisions, resubmission and locks | Pune-to-UAE project chain passes; attendance unaffected | Pending |
| MC-09 | 09a performance cycle templates and entity variants; 09b feedback, calibration and acknowledgement | Scoped cross-entity review with approved outcome and no pay updates | Pending |
| MC-10 | 10a scopes/pay groups, contract-currency compensation, components and service records; 10b reporting FX | Fixture amounts reconcile, no operations or statutory rates activated | Pending |
| MC-11 | 11a locale/currency/timezone throughout; 11b scoped group reporting; 11c migration rehearsal, UAE regression and 10k-worker tests | End-to-end evidence and agreed scale budgets | Pending; localization starts in MC-01 |
| MC-12 | 12a learning catalogue, enrolment and training assignments; 12b completions and reminders | HR assigns by group/entity/role; employee sees own learning | Pending |
| MC-13 | 13a talent pools and succession slates; 13b readiness and restricted access | Authorized talent team can plan without exposing confidential evaluations | Pending |
| MC-14 | 14a native versus provider decision per country; 14b payroll review, reconciliation and controlled release | Isolated parallel run reconciles, approval segregation enforced; production release separately controlled | Pending |

## Test scenario

Use synthetic employers UAE and India, Dubai, Bengaluru and Pune sites, and a second unrelated tenant. Include a UAE manager with India direct reports and a different India manager with UAE direct reports, avoiding reporting cycles. Include local reporting in both countries. Use synthetic compensation metadata with AED and INR, no bank details or statutory identifiers. Verify correct context resolution, both directions of approval, unrelated-tenant denial, transfers, and UAE unchanged behavior. Fixture and smoke tests must be labeled separately from live authenticated Preview acceptance.

## Evidence — MC-01a first slice

- Backup: verified Git bundle at baseline e980d3c. This is a source backup, not a database snapshot.
- HR Administration → Setup Center (`/settings/setup`): India and UAE defaults, examples and guided steps. HR Admin, HR Director and Super Admin only. No writes, no activation, no policy or payroll execution.
- Synthetic fixture: six workers in the demo group and one unrelated worker. Includes local and cross-border reporting in both directions and AED/INR compensation metadata. The fixture is not installed in any deployed database.
- TypeScript passed. Four targeted suites passed (42 tests): Setup Center rules, Administration visibility, access guards and effective-date queries. This verifies the fixture shape and access checks under test; it does not certify authenticated cross-border workflow or payroll.
- Next gate: persisted draft employer and worksite context, isolated database migration dry run and UAE regression baseline. MC-02 must pass before enabling cross-entity operations. Preview deployment requires isolated data; no Vercel build was pushed for this slice.


## MC-01 gate — draft configuration and impact preview

- Screen and action: `/settings/setup` lists legal employers in scope. HR Admin can edit their own employer. HR Director and Super Admin can edit employers in the existing customer tenant after an active account check. The same scope applies to the save action.
- Saved settings: proposed effective date, employer jurisdiction, time zone and country currency, plus subdivision and time zone for each registered worksite. References use existing UUIDs. The impact preview uses assignments effective on the proposed date and lists worker numbers and worksites. Stale edits are rejected and successful saves are audited in the same transaction.
- Database: `0068_multi_country_setup_drafts.sql` adds the draft table without backfilling legacy rows. The in-memory PostgreSQL rehearsal applied `0005`, `0063` and `0064` on the generated pre-change schema, loaded three employers, four worksites, seven workers and assignments, and two contractual compensation records. It applied `0068` twice, exercised both countries, validated tenant and entity denials and audit rollback, and compared operational rows before and after.
- Tests: 194 passed across nine suites, including the database rehearsal. The UAE regression set includes effective dates, schedules, leave balances, payroll engine fixtures and access guards. No authenticated cross-country approval or payroll run was exercised.
- Migration risk: clean replay of the historical journal failed at `0029_aria_login_settings.sql` with PostgreSQL `42703`, because `policy_settings.created_at` is absent from the journal's schema. The additive migration rehearsal used the repository schema and the relevant integrity migrations. Repeat upgrade checks against the isolated hosted database before Preview acceptance.
- Rollout: `ENABLE_MULTI_COUNTRY_SETUP_DRAFTS` defaults off. After applying `0068` to the isolated Preview database, enable it only for that Preview. Turning it off returns the Setup Center to the read-only country preview while preserving draft and audit history. Activation of country context waits for downstream access and policy gates.

Reproduce the isolated rehearsal from the repository root:

```sh
rehearsal_dir="$(mktemp -d)"
pnpm --dir "$rehearsal_dir" add @electric-sql/pglite@0.6.1 @electric-sql/pglite-socket@0.3.1
pnpm exec drizzle-kit generate --dialect postgresql --schema ./drizzle/schema/index.ts --out "$rehearsal_dir/baseline" --name schema_baseline
MC01_SCHEMA_BASELINE="$rehearsal_dir/baseline/0000_schema_baseline.sql" \
  MC01_PGLITE_RUNTIME="$rehearsal_dir" pnpm vitest run tests/rehearsal/mc01-database.test.ts
```
