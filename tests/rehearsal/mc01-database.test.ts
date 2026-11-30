// @vitest-environment node
import { mkdtemp, readFile, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '@/drizzle/schema'
import type { SessionUser } from '@/lib/auth'
import { TENANT_ID } from '@/lib/constants'
import { demoCompensation, demoEmployers, demoWorkers } from '../fixtures/multi-country'

const { fixtureDb } = vi.hoisted(() => ({ fixtureDb: { current: undefined as ReturnType<typeof drizzle> | undefined } }))
vi.mock('@/lib/db', () => ({ db: fixtureDb.current }))
vi.mock('@/lib/auth', () => ({ requireRole: vi.fn() }))

const baseline = process.env.MC01_SCHEMA_BASELINE
const runtime = process.env.MC01_PGLITE_RUNTIME

describe.skipIf(!baseline || !runtime)('MC-01 isolated PostgreSQL rehearsal', () => {
  const otherTenant = '00000000-0000-0000-0000-000000000002'
  const actorId = '00000000-0000-0000-0000-000000000003'
  const audit = { createdBy: actorId, createdByName: 'Synthetic test' }
  const ids = new Map<string, string>()
  const id = (key: string) => ids.get(key)!
  const migrationFile = 'drizzle/migrations/0068_multi_country_setup_drafts.sql'
  type MemoryPostgres = {
    exec: (sql: string) => Promise<unknown>
    query: (sql: string) => Promise<{ rows: unknown[] }>
    close: () => Promise<void>
  }
  let memory: MemoryPostgres
  let socket: { start(): Promise<void>; stop(): Promise<void> }
  let directory: string
  let client: ReturnType<typeof postgres>
  let db: ReturnType<typeof drizzle>
  let drafts: typeof import('@/lib/multi-country/drafts')

  beforeAll(async () => {
    // The runtime is loaded only for this opt-in rehearsal. It receives no URL or data directory.
    const load = createRequire(join(runtime!, 'package.json'))
    const { PGlite } = load('@electric-sql/pglite')
    const { PGLiteSocketServer } = load('@electric-sql/pglite-socket')
    const { btree_gist } = load('@electric-sql/pglite/contrib/btree_gist')
    memory = await PGlite.create({ extensions: { btree_gist } })
    directory = await mkdtemp(join(tmpdir(), 'mc01-'))
    const path = join(directory, 'postgres.sock')
    socket = new PGLiteSocketServer({ db: memory, path })
    await socket.start()
    client = postgres({ path, database: 'postgres', user: 'postgres', max: 1, prepare: false })
    db = drizzle(client)
    fixtureDb.current = db
    const sql = (await readFile(baseline!, 'utf8')).split('--> statement-breakpoint')
      .filter(statement => !statement.includes('"multi_country_setup_drafts"')).join('\n')
    await memory.exec(sql)
    for (const file of ['0005_qa_audit_audit_immutable.sql', '0063_effective_dating_integrity.sql',
      '0064_worker_assignment_active_timeline.sql']) {
      await memory.exec(await readFile(`drizzle/migrations/${file}`, 'utf8'))
    }

    for (const [code, employer] of Object.entries(demoEmployers)) {
      const tenantId = code === 'OTHER' ? otherTenant : TENANT_ID
      const [entity] = await db.insert(schema.legalEntities).values({
        ...audit, tenantId, entityCode: code, nameEn: employer.id, nameAr: 'جهة عمل تجريبية',
        defaultCurrency: employer.currency, jurisdiction: code === 'IN' ? 'India' : 'Dubai',
      }).returning()
      ids.set(code, entity.id)
      const [unit] = await db.insert(schema.businessUnits).values({
        ...audit, tenantId, legalEntityId: entity.id, code, nameEn: 'Test unit', nameAr: 'وحدة تجريبية',
      }).returning()
      const [department] = await db.insert(schema.departments).values({
        ...audit, tenantId, legalEntityId: entity.id, businessUnitId: unit.id, code, nameEn: 'Test department', nameAr: 'قسم تجريبي',
      }).returning()
      ids.set(`${code}:department`, department.id)
      for (const city of code === 'IN' ? ['Bengaluru', 'Pune'] : ['Dubai']) {
        const [site] = await db.insert(schema.locations).values({
          ...audit, tenantId, legalEntityId: entity.id, code: city, nameEn: city, nameAr: 'موقع تجريبي',
          timezone: code === 'IN' ? 'Asia/Kolkata' : 'Asia/Dubai', country: code === 'IN' ? 'IND' : 'ARE',
        }).returning()
        ids.set(`${code}:${city}`, site.id)
      }
      const [payrollDefinition] = await db.insert(schema.payrollDefinitions).values({
        ...audit, tenantId, legalEntityId: entity.id, payrollCode: code, payrollNameEn: 'Metadata fixture',
      }).returning()
      ids.set(`${code}:payroll`, payrollDefinition.id)
    }

    await db.transaction(async tx => {
      for (const worker of demoWorkers) {
        const tenantId = worker.employer === 'OTHER' ? otherTenant : TENANT_ID
        const legalEntityId = id(worker.employer)
        const [person] = await tx.insert(schema.persons).values({
          ...audit, tenantId, legalEntityId, personNumber: worker.id, firstNameEn: 'Synthetic',
          lastNameEn: worker.id, fullNameAr: 'موظف تجريبي', dateOfBirth: '1990-01-01',
          gender: 'NOT_SPECIFIED', nationalityCode: 'IND', nationalityCategory: 'EXPAT',
          employmentType: 'FULL_TIME', hireDate: '2026-01-01',
        }).returning()
        ids.set(worker.id, person.id)
        const [assignment] = await tx.insert(schema.workerAssignments).values({
          ...audit, tenantId, legalEntityId, personId: person.id, assignmentNumber: worker.id,
          effectiveStartDate: worker.id === 'in-local' ? '2026-08-01' : '2026-01-01',
          assignmentStatus: 'ACTIVE', departmentId: id(`${worker.employer}:department`),
          locationId: id(`${worker.employer}:${worker.site}`),
          lineManagerId: worker.manager ? id(worker.manager) : undefined,
          employmentType: 'FULL_TIME', actionType: 'HIRE', actionInitiatedBy: person.id,
        }).returning()
        const compensation = demoCompensation.find(item => item.worker === worker.id)
        if (compensation) await tx.insert(schema.salaryElements).values({
          ...audit, tenantId, legalEntityId, personId: person.id, assignmentId: assignment.id,
          payrollId: id(`${worker.employer}:payroll`), elementCode: 'SYNTHETIC',
          elementNameEn: 'Synthetic pay metadata', elementClassification: 'INFO',
          amount: compensation.monthlyAmount, currency: compensation.currency,
          effectiveStartDate: assignment.effectiveStartDate, isWpsReportable: false,
        })
      }
    })
    drafts = await import('@/lib/multi-country/drafts')
  }, 30_000)

  afterAll(async () => {
    await client?.end()
    await socket?.stop()
    await memory?.close()
    if (directory) await rmdir(directory)
  })

  async function user(role: string, employer: string, worker: string, tenantId = TENANT_ID): Promise<SessionUser> {
    const email = `${worker}@example.invalid`
    const [account] = await db.insert(schema.userAccounts).values({
      ...audit, tenantId, personId: id(worker), primaryEntityId: id(employer), primaryEmail: email, avaniisRole: role,
    }).returning()
    return { id: account.id, name: 'Synthetic HR', email, role, legalEntityId: id(employer), personId: id(worker) }
  }

  function form() {
    const data = new FormData()
    for (const [field, value] of Object.entries({
      entityId: id('IN'), country: 'IN', currency: 'INR', timezone: 'Asia/Kolkata',
      effectiveOn: '2026-07-01', jurisdiction: 'India', revision: '',
      [`subdivision:${id('IN:Bengaluru')}`]: 'Karnataka',
      [`subdivision:${id('IN:Pune')}`]: 'Maharashtra',
      [`timezone:${id('IN:Bengaluru')}`]: 'Asia/Kolkata',
      [`timezone:${id('IN:Pune')}`]: 'Asia/Kolkata',
    })) data.set(field, value)
    return data
  }

  async function baselineRows() {
    const tables = ['legal_entities', 'locations', 'persons', 'worker_assignments', 'salary_elements',
      'absence_balances', 'payroll_runs', 'payroll_results']
    return Promise.all(tables.map(async table => (await memory.query(`SELECT * FROM ${table} ORDER BY id`)).rows))
  }

  it('replays the migration, persists a scoped draft, previews dated workers and preserves UAE operational data', async () => {
    const before = await baselineRows()
    expect(before.map(rows => rows.length)).toEqual([3, 4, 7, 7, 2, 0, 0, 0])
    const migration = await readFile(migrationFile, 'utf8')
    await memory.exec(migration)
    await memory.exec(migration)
    expect(await baselineRows()).toEqual(before)

    const groupSession = await user('HR_DIRECTOR', 'AE', 'ae-manager')
    const groupHr = await drafts.requireSetupDraftActor(groupSession)
    const uaeHr = await drafts.requireSetupDraftActor(await user('HR_ADMIN', 'AE', 'ae-local'))
    const otherSession = await user('HR_DIRECTOR', 'OTHER', 'other-worker', otherTenant)
    await expect(drafts.requireSetupDraftActor(otherSession)).rejects.toThrow('FORBIDDEN')
    await expect(drafts.requireSetupDraftActor({ ...groupSession, role: 'SUPER_ADMIN' })).rejects.toThrow('FORBIDDEN')
    expect((await drafts.listSetupEmployers(groupHr)).map(item => item.id)).toEqual([id('AE'), id('IN')])
    expect((await drafts.listSetupEmployers(uaeHr)).map(item => item.id)).toEqual([id('AE')])
    expect(await drafts.readSetupDraft(groupHr, id('OTHER'))).toBeNull()
    expect(await drafts.saveSetupDraft(uaeHr, form())).toBe('forbidden')
    const other = form()
    other.set('entityId', id('OTHER'))
    expect(await drafts.saveSetupDraft(groupHr, other)).toBe('forbidden')

    const invalid = form()
    invalid.set('timezone', '+05:30')
    expect(await drafts.saveSetupDraft(groupHr, invalid)).toBe('invalid')
    expect(await drafts.saveSetupDraft(groupHr, form())).toBe('saved')
    expect(await drafts.saveSetupDraft(groupHr, form())).toBe('stale')
    const saved = await drafts.readSetupDraft(groupHr, id('IN'))
    expect(saved?.draft?.settings.worksites[id('IN:Pune')]).toEqual({
      subdivision: 'Maharashtra', timezone: 'Asia/Kolkata',
    })
    expect(saved?.affected.map(worker => worker.number)).toEqual(['in-cross', 'in-manager'])
    expect(await drafts.readSetupDraft(uaeHr, id('IN'))).toBeNull()

    const concurrentEdit = form()
    concurrentEdit.set('revision', saved!.draft!.updatedAt.toISOString())
    concurrentEdit.set('effectiveOn', '2026-08-01')
    const results = await Promise.all([
      drafts.saveSetupDraft(groupHr, concurrentEdit), drafts.saveSetupDraft(groupHr, concurrentEdit),
    ])
    expect(results.sort()).toEqual(['saved', 'stale'])
    expect((await drafts.readSetupDraft(groupHr, id('IN')))?.affected.map(worker => worker.number))
      .toEqual(['in-cross', 'in-local', 'in-manager'])
    expect((await db.select().from(schema.auditLog)).map(event => event.eventType))
      .toEqual(['SETUP.DRAFT.SAVED', 'SETUP.DRAFT.SAVED'])
    expect(await baselineRows()).toEqual(before)

    await memory.exec("ALTER TABLE audit_log ADD CONSTRAINT reject_setup_update CHECK ((new_values->>'effectiveOn') <> '2026-09-01')")
    const latest = await drafts.readSetupDraft(groupHr, id('IN'))
    concurrentEdit.set('revision', latest!.draft!.updatedAt.toISOString())
    concurrentEdit.set('effectiveOn', '2026-09-01')
    await expect(drafts.saveSetupDraft(groupHr, concurrentEdit)).rejects.toThrow()
    expect((await drafts.readSetupDraft(groupHr, id('IN')))?.draft?.effectiveOn).toBe('2026-08-01')

    const uaeDraft = new FormData()
    for (const [field, value] of Object.entries({
      entityId: id('AE'), country: 'AE', currency: 'AED', timezone: 'Asia/Dubai',
      effectiveOn: '2026-07-01', jurisdiction: 'Dubai', revision: '',
      [`subdivision:${id('AE:Dubai')}`]: 'Dubai',
      [`timezone:${id('AE:Dubai')}`]: 'Asia/Dubai',
    })) uaeDraft.set(field, value)
    expect(await drafts.saveSetupDraft(uaeHr, uaeDraft)).toBe('saved')
    const uaePreview = await drafts.readSetupDraft(uaeHr, id('AE'))
    expect(uaePreview?.draft?.settings.currency).toBe('AED')
    expect(uaePreview?.affected.map(worker => worker.number)).toEqual(['ae-cross', 'ae-local', 'ae-manager'])
    expect(await baselineRows()).toEqual(before)
  }, 30_000)
})
