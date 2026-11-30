# Multi-country delivery requirements and evidence register

Source baseline: e980d3c9f2dd93b3f82980eedbcbb1f9a1d087d5. A complete Git bundle was verified before product edits. Work proceeds on feat/multi-country-core-hr. No live HR data is needed for the test suite.

## Execution prompt

Deliver one HR workspace per customer group with local employment, policies and payroll context. Use a guided Setup Center operated by HR. Implement the packages below in dependency order. At each gate run the new tests and rerun prior gates; continue automatically only when the gate passes. Capture commit, route, role, test command, outcome and remaining risks. Use only isolated synthetic data. Never treat a draft statutory template as operational or change a live customer database to demonstrate a feature. Deploy accepted builds to a dedicated Vercel Preview with an isolated database and verify its matching commit and routes. Preserve existing UAE behavior, identifiers, business history and current access controls. Follow the companion implementation brief for source and migration details.

| ID | Traceable requirements | Gate | Status |
|---|---|---|---|
| MC-01 | 01a guided country/entity/worksite setup; 01b stable IDs and additive entity context; 01c activation preview and migration dry run | HR can preview India and UAE without code; persisted setup and UAE parity proven against isolated DB before activation | Draft, migration rehearsal and UAE regression passed; hosted Setup Center verified at 33ff0fc |
| MC-02 | 02a trusted tenant resolution; 02b Group HR/Entity HR/Payroll/Manager/Employee templates and scope previews; 02c privilege-denial coverage | Two tenants isolated across data surfaces, cross-entity rights limited to duties | Setup, access preview, employee reads, people search and direct file reads pass scoped checks; other surfaces remain open |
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

- Source commit: `464542b` on `feat/multi-country-core-hr`. The production build passed in a detached worktree using disposable PostgreSQL 16.16 and Node 24.22.1.
- Screen and action: `/settings/setup` lists legal employers in scope. HR Admin can edit their own employer. HR Director and Super Admin can edit employers in the existing customer tenant after an active account check. The same scope applies to the save action.
- Saved settings: proposed effective date, employer jurisdiction, time zone and country currency, plus subdivision and time zone for each registered worksite. References use existing UUIDs. The impact preview uses assignments effective on the proposed date and lists worker numbers and worksites. Stale edits are rejected and successful saves are audited in the same transaction.
- Database: `0068_multi_country_setup_drafts.sql` adds the draft table without backfilling legacy rows. The in-memory PostgreSQL rehearsal applied `0005`, `0063` and `0064` on the generated pre-change schema, loaded three employers, four worksites, seven workers and assignments, and two contractual compensation records. It applied `0068` twice, exercised both countries, validated tenant and entity denials and audit rollback, and compared operational rows before and after.
- Tests: 194 passed across nine suites, including the database rehearsal. The UAE regression set includes effective dates, schedules, leave balances, payroll engine fixtures and access guards. No authenticated cross-country approval or payroll run was exercised.
- Migration risk: clean replay of the historical journal failed at `0029_aria_login_settings.sql` with PostgreSQL `42703`, because `policy_settings.created_at` is absent from the journal's schema. The additive migration rehearsal used the repository schema and the relevant integrity migrations. The dedicated hosted database was bootstrapped from that schema and the same integrity migrations.
- Rollout: `ENABLE_MULTI_COUNTRY_SETUP_DRAFTS` defaults off. After applying `0068` to the isolated Preview database, enable it only for that Preview. Turning it off returns the Setup Center to the read-only country preview while preserving draft and audit history. Activation of country context waits for downstream access and policy gates.

Reproduce the isolated rehearsal from the repository root:

```sh
rehearsal_dir="$(mktemp -d)"
pnpm --dir "$rehearsal_dir" add @electric-sql/pglite@0.6.1 @electric-sql/pglite-socket@0.3.1
pnpm exec drizzle-kit generate --dialect postgresql --schema ./drizzle/schema/index.ts --out "$rehearsal_dir/baseline" --name schema_baseline
MC01_SCHEMA_BASELINE="$rehearsal_dir/baseline/0000_schema_baseline.sql" \
  MC01_PGLITE_RUNTIME="$rehearsal_dir" pnpm vitest run tests/rehearsal/mc01-database.test.ts
```


## MC-02 work in progress — scoped Setup Center and access previews

- Screens: `/settings/setup` and `/settings/setup/access`. Setup requires an active account that agrees with the authenticated person, role and primary entity. Tenant membership is resolved from the account and checked against the person and employer. HR Director uses explicitly assigned employers plus the primary employer. Entity HR remains scoped to the primary employer. Super Admin is tenant-scoped. Payroll, Manager and Employee previews show the corresponding limits without opening employer setup.
- Access previews use the intersection of the viewer's employer scope and the selected account's scope. Manager previews count date-effective direct reports in the viewer's scope. The new queries do not authorize a workflow decision or disclose a worker profile. Draft audit rows use the resolved tenant.
- Source checkpoint: `dce961a` covers Setup Center and access previews. Checkpoint `764a4bb` adds scoped people search and direct file reads. Commit `33ff0fc` adds scoped employee directory and profile reads. The scoped endpoints use `ENABLE_MULTI_COUNTRY_SCOPED_ACCESS`, which defaults off for existing UAE deployments.
- Evidence: 305 cumulative tests passed and two were skipped in twelve suites. The isolated database tests exercised active-account checks, stale role and person claims, disabled accounts, cross-tenant references in grants, an unrelated tenant's own draft, tenant audit attribution and dated direct-report previews in both countries. Scope preview data was limited to the HR viewer's own employer scope. The isolated database exercised actual `/api/search` and `/api/documents/[id]` handlers with synthetic sessions. It checked worker-directory duties, account denial, self-service file reads, HR-only files, and a file row marked as belonging to the unrelated tenant. Both routes were tested with the scope flag on and off. The cumulative rehearsal also exercised the server actions behind `/persons` and `/persons/[id]` and verified that a caller-supplied employer filter cannot expand the viewer’s grant.
- Dedicated infrastructure: `avaniis/avaniis-hr-multi-country-preview` is protected by Vercel Authentication and uses the new `avaniis-hr-mc-synthetic` Neon resource. Seed verification counted seven synthetic workers, four worksites, two compensation records and zero payroll runs.
- Remaining gate: the shared application still contains legacy routes and background operations that assume the default tenant. Profile mutations, related-record and document-list actions, exports, workflow requests, ARIA, and jobs still require coverage. For example, the workflow routing context falls back to the default tenant when the caller omits tenant context, and ARIA service queries use the default tenant. Prove isolation across those data surfaces or enforce a database-per-customer-group deployment boundary before enabling a second customer on the same runtime. Verify legacy UAE permissions and cross-entity access before MC-03.
- Specific open checks: `app/(hr-admin)/reports/export/route.ts` can use a session role and a default tenant without resolving active account grants. The leave summary's manager scope is conditional on a linked person ID. `lib/workflow-routing.ts` still allows absent tenant context. `modules/aria/services.ts` and legacy background jobs still use the default tenant. These paths are outside the verified scope.
- MC-03–MC-14 remain pending at this checkpoint. No affected route changes, commits or test results are recorded for those packages.


## Protected Preview evidence — 2026-11-30

- GitHub branch: `feat/multi-country-core-hr`. Vercel reported the Git source as `33ff0fc078943bd746611bae1bf4d5fda15dff70` and deployment `dpl_4nnZi9GWGSqmu6aGD9GRpV48XdwP` as Ready. Request logs identified the environment as Preview.
- [Verified Setup Center Preview](https://avaniis-hr-multi-country-preview-jofbva40z-avaniis.vercel.app/settings/setup)
- The authenticated browser run verified HR Director draft submission and reload, India impact preview, both directions of the manager scope preview, unrelated-tenant account denial, UAE Entity HR draft and directory boundaries, direct profile denial, scoped search, and Employee denial of Setup Center. These were synthetic accounts. No cross-country approval decision was executed.
- TypeScript and the production build passed for the code checkpoint using disposable PostgreSQL 16.16. The cumulative suite passed 305 tests, with two existing skipped cases for transfer and promotion. Direct document bytes were verified in the isolated database rehearsal.
- The first CLI submission auto-selected the new project's production target and was canceled before release. The Git-sourced deployment above is the accepted Preview. Vercel Authentication remains enabled.
