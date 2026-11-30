// @vitest-environment node
import { mkdtemp, readFile, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createRequire } from 'node:module'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { eq } from 'drizzle-orm'
import { NextRequest } from 'next/server'
import * as schema from '@/drizzle/schema'
import type { SessionUser } from '@/lib/auth'
import { TENANT_ID } from '@/lib/constants'
import { demoCompensation, demoEmployers, demoWorkers } from '../fixtures/multi-country'

const { fixtureDb, session } = vi.hoisted(() => ({
  fixtureDb: { current: undefined as ReturnType<typeof drizzle> | undefined },
  session: { user: null as SessionUser | null },
}))
vi.mock('@/lib/db', () => ({ db: fixtureDb.current }))
vi.mock('@/lib/auth', () => ({ requireRole: async () => session.user, auth: async () => ({ user: session.user }) }))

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
  let access: typeof import('@/lib/multi-country/access')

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
          ...audit, tenantId, legalEntityId, personNumber: worker.id, firstNameEn: 'Synthetic', fullNameEn: `Synthetic ${worker.id}`,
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
    ;[drafts, access] = await Promise.all([import('@/lib/multi-country/drafts'), import('@/lib/multi-country/access')])
  }, 30_000)

  afterAll(async () => {
    await client?.end()
    await socket?.stop()
    await memory?.close()
    if (directory) await rmdir(directory)
  })

  async function user(role: string, employer: string, worker: string, options: {
    tenantId?: string; grants?: string[]; active?: boolean
  } = {}): Promise<SessionUser> {
    const { tenantId = TENANT_ID, grants = [], active = true } = options
    const email = `${worker}.${role.toLowerCase()}@example.invalid`
    const [account] = await db.insert(schema.userAccounts).values({
      ...audit, tenantId, personId: id(worker), primaryEntityId: id(employer), primaryEmail: email,
      avaniisRole: role, allowedEntityIds: grants, isActive: active,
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

    const groupSession = await user('HR_DIRECTOR', 'AE', 'ae-manager', { grants: [id('IN'), id('OTHER')] })
    const groupHr = await drafts.requireSetupDraftActor(groupSession)
    const uaeHr = await drafts.requireSetupDraftActor(await user('HR_ADMIN', 'AE', 'ae-local'))
    const otherSession = await user('HR_DIRECTOR', 'OTHER', 'other-worker', { tenantId: otherTenant, grants: [id('AE')] })
    const otherHr = await drafts.requireSetupDraftActor(otherSession)
    expect((await drafts.listSetupEmployers(otherHr)).map(item => item.id)).toEqual([id('OTHER')])
    expect(await drafts.readSetupDraft(otherHr, id('AE'))).toBeNull()
    expect(await drafts.saveSetupDraft(otherHr, form())).toBe('forbidden')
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
    const otherDraft = new FormData()
    for (const [key, value] of uaeDraft.entries()) otherDraft.set(key, value)
    otherDraft.set('entityId', id('OTHER'))
    otherDraft.set(`subdivision:${id('OTHER:Dubai')}`, 'Dubai')
    otherDraft.set(`timezone:${id('OTHER:Dubai')}`, 'Asia/Dubai')
    expect(await drafts.saveSetupDraft(otherHr, otherDraft)).toBe('saved')
    expect((await drafts.readSetupDraft(otherHr, id('OTHER')))?.affected.map(worker => worker.number))
      .toEqual(['other-worker'])
    expect(await drafts.readSetupDraft(groupHr, id('OTHER'))).toBeNull()
    expect(await db.select().from(schema.auditLog).where(eq(schema.auditLog.tenantId, otherTenant)))
      .toMatchObject([{ resourceId: id('OTHER'), tenantId: otherTenant }])
    expect(await baselineRows()).toEqual(before)
  }, 30_000)

  it('MC-02 resolves account scope and limits previews by tenant, employer, and role', async () => {
    const group = await user('HR_DIRECTOR', 'IN', 'in-manager', { grants: [id('AE'), id('OTHER')] })
    const entityHr = await user('HR_ADMIN', 'IN', 'in-local', { grants: [id('AE')] })
    const uaeManager = await user('MANAGER', 'AE', 'ae-manager', { grants: [id('IN')] })
    const indiaManager = await user('MANAGER', 'IN', 'in-manager')
    const payroll = await user('PAYROLL_ADMIN', 'IN', 'in-local', { grants: [id('AE'), id('OTHER')] })
    const employee = await user('EMPLOYEE', 'AE', 'ae-local')
    const deactivated = await user('EMPLOYEE', 'IN', 'in-local', { active: false })
    const crossTenantAccount = await user('MANAGER', 'OTHER', 'in-cross', { tenantId: otherTenant })
    const other = await user('MANAGER', 'OTHER', 'other-worker', { tenantId: otherTenant })

    await expect(access.resolveScopedActor(deactivated)).resolves.toBeNull()
    await expect(access.resolveScopedActor(crossTenantAccount)).resolves.toBeNull()
    await expect(access.resolveScopedActor({ ...employee, legalEntityId: id('IN') })).resolves.toBeNull()
    await expect(access.resolveScopedActor({ ...employee, personId: id('ae-manager') })).resolves.toBeNull()

    const groupActor = (await access.resolveScopedActor(group))!
    const entityActor = (await access.resolveScopedActor(entityHr))!
    const payrollActor = (await access.resolveScopedActor(payroll))!
    const employeeActor = (await access.resolveScopedActor(employee))!
    const managerActor = (await access.resolveScopedActor(uaeManager))!
    expect((await access.listScopedEntities(groupActor, 'setup')).map(row => row.id)).toEqual([id('AE'), id('IN')])
    expect((await access.listScopedEntities(entityActor, 'setup')).map(row => row.id)).toEqual([id('IN')])
    expect((await access.listScopedEntities(payrollActor, 'payrollMetadata')).map(row => row.id)).toEqual([id('AE'), id('IN')])
    expect(await access.listScopedEntities(payrollActor, 'setup')).toEqual([])
    expect(await access.listScopedEntities(payrollActor, 'workerDirectory')).toEqual([])
    expect(await access.listScopedEntities(employeeActor, 'workerDirectory')).toEqual([])
    expect(await access.listScopedEntities(managerActor, 'workerDirectory')).toEqual([])
    expect(await access.listScopePreviewAccounts(employeeActor)).toEqual([])

    const date = '2026-11-30'
    expect(await access.readScopePreview(groupActor, uaeManager.id, date)).toEqual({
      template: 'manager', employers: [], directReportCount: 2,
    })
    expect(await access.readScopePreview(groupActor, indiaManager.id, date)).toEqual({
      template: 'manager', employers: [], directReportCount: 2,
    })
    expect(await access.readScopePreview(groupActor, indiaManager.id, '2026-07-01')).toMatchObject({ directReportCount: 1 })
    expect(await access.readScopePreview(entityActor, indiaManager.id, date)).toMatchObject({ directReportCount: 1 })
    expect(await access.readScopePreview(entityActor, uaeManager.id, date)).toBeNull()
    expect(await access.readScopePreview(groupActor, other.id, date)).toBeNull()
    expect(await access.readScopePreview(groupActor, deactivated.id, date)).toBeNull()
    expect(await access.readScopePreview(employeeActor, employee.id, date)).toBeNull()
    expect((await access.listScopePreviewAccounts(groupActor)).map(account => account.id))
      .not.toContain(other.id)

    const ungranted = await user('HR_DIRECTOR', 'AE', 'ae-local')
    const primaryOnly = (await access.resolveScopedActor(ungranted))!
    expect((await access.listScopedEntities(primaryOnly, 'setup')).map(row => row.id)).toEqual([id('AE')])
  }, 15_000)

  it('MC-02 applies membership and role scope to global people search when enabled', async () => {
    const { GET } = await import('@/app/api/search/route')
    const search = async (user: SessionUser | null, q: string) => {
      session.user = user
      const response = await GET(new NextRequest(`http://localhost/api/search?q=${q}`))
      return { status: response.status, results: await response.json() }
    }
    const [entity] = await db.select().from(schema.userAccounts).where(eq(schema.userAccounts.primaryEmail, 'ae-local.hr_admin@example.invalid'))
    const entityHr = {
      id: entity.id, name: 'Synthetic HR', email: entity.primaryEmail, role: entity.avaniisRole,
      personId: entity.personId, legalEntityId: entity.primaryEntityId,
    }
    const payroll = await user('PAYROLL_ADMIN', 'AE', 'ae-manager')
    const employee = await user('EMPLOYEE', 'AE', 'ae-cross')
    const other = await user('EMPLOYEE', 'OTHER', 'other-worker', { tenantId: otherTenant })
    try {
      vi.stubEnv('ENABLE_MULTI_COUNTRY_SCOPED_ACCESS', 'true')
      expect(await search(null, 'in-cross')).toMatchObject({ status: 401 })
      expect(await search({ ...entityHr, role: 'SUPER_ADMIN' }, 'in-cross')).toMatchObject({ status: 403 })
      expect(await search(entityHr, 'in-cross')).toEqual({ status: 200, results: [] })
      expect((await search(entityHr, 'ae-cross')).results).toMatchObject([{ personNumber: 'ae-cross' }])
      expect(await search(entityHr, 'other-worker')).toEqual({ status: 200, results: [] })
      expect(await search(payroll, 'ae-cross')).toEqual({ status: 200, results: [] })
      expect(await search(employee, 'ae-local')).toEqual({ status: 200, results: [] })
      expect((await search(employee, 'ae-cross')).results).toMatchObject([{ personNumber: 'ae-cross' }])
      expect(await search(other, 'ae-cross')).toEqual({ status: 200, results: [] })
      expect((await search(other, 'other-worker')).results).toMatchObject([{ personNumber: 'other-worker' }])

      vi.stubEnv('ENABLE_MULTI_COUNTRY_SCOPED_ACCESS', 'false')
      expect((await search(entityHr, 'in-cross')).results).toMatchObject([{ personNumber: 'in-cross' }])
    } finally {
      vi.unstubAllEnvs()
      session.user = null
    }
  })


  it('MC-02 scopes direct document reads and checks the tenant that owns the file bytes', async () => {
    const { GET } = await import('@/app/api/documents/[id]/route')
    const [hr, manager] = await db.select().from(schema.userAccounts).where(eq(schema.userAccounts.primaryEntityId, id('AE')))
      .then(accounts => ['HR_ADMIN', 'MANAGER'].map(role => accounts.find(account => account.avaniisRole === role)!))
    const createDocument = async (key: string, employer: string, owner: string, hrOnlyVisibility: boolean, fileTenant = TENANT_ID) => {
      const [document] = await db.insert(schema.personDocuments).values({
        ...audit, tenantId: TENANT_ID, personId: id(owner), legalEntityId: id(employer), documentType: 'TEST',
        documentTitle: 'Synthetic access test', storageKey: key, hrOnlyVisibility,
      }).returning()
      await db.insert(schema.documentFiles).values({
        tenantId: fileTenant, storageKey: key, mimeType: 'text/plain', fileSizeBytes: 4, fileData: Buffer.from('test'),
      })
      return document.id
    }
    const own = await createDocument('scope-own', 'AE', 'ae-manager', false)
    const restricted = await createDocument('scope-hr', 'AE', 'ae-manager', true)
    const india = await createDocument('scope-in', 'IN', 'in-manager', false)
    const foreignBytes = await createDocument('scope-foreign', 'AE', 'ae-manager', false, otherTenant)
    const fetchDocument = async (account: typeof hr, documentId: string) => {
      session.user = {
        id: account.id, name: 'Synthetic', email: account.primaryEmail, role: account.avaniisRole,
        personId: account.personId, legalEntityId: account.primaryEntityId,
      }
      return GET(new NextRequest(`http://localhost/api/documents/${documentId}`), { params: Promise.resolve({ id: documentId }) })
    }

    try {
      vi.stubEnv('DOCUMENT_STORAGE_PROVIDER', 'postgres')
      vi.stubEnv('ENABLE_MULTI_COUNTRY_SCOPED_ACCESS', 'true')
      expect(await (await fetchDocument(manager, own)).text()).toBe('test')
      expect((await fetchDocument(manager, restricted)).status).toBe(404)
      expect((await fetchDocument(hr, restricted)).status).toBe(200)
      expect((await fetchDocument(hr, india)).status).toBe(404)
      expect((await fetchDocument(hr, foreignBytes)).status).toBe(404)

      vi.stubEnv('ENABLE_MULTI_COUNTRY_SCOPED_ACCESS', 'false')
      expect((await fetchDocument(manager, restricted)).status).toBe(200)
    } finally {
      vi.unstubAllEnvs()
      session.user = null
    }
  })


  it('MC-02 applies the same employer scope to employee list and direct profile reads', async () => {
    const { listPersons, getPerson } = await import('@/modules/core-hr/actions')
    const setSession = async (email: string) => {
      const [account] = await db.select().from(schema.userAccounts).where(eq(schema.userAccounts.primaryEmail, email))
      session.user = {
        id: account.id, name: 'Synthetic', email: account.primaryEmail, role: account.avaniisRole,
        personId: account.personId, legalEntityId: account.primaryEntityId,
      }
    }
    try {
      vi.stubEnv('ENABLE_MULTI_COUNTRY_SCOPED_ACCESS', 'true')
      await setSession('ae-local.hr_admin@example.invalid')
      expect((await listPersons()).rows.map(row => row.personNumber)).toEqual(['ae-cross', 'ae-local', 'ae-manager'])
      expect((await listPersons({ legalEntityId: id('IN') })).rows).toEqual([])
      expect(await getPerson(id('in-cross'))).toBeNull()
      expect(await getPerson(id('other-worker'))).toBeNull()
      expect(await getPerson(id('ae-cross'))).toMatchObject({ personNumber: 'ae-cross' })

      await setSession('ae-manager.hr_director@example.invalid')
      expect((await listPersons()).total).toBe(6)
      expect(await getPerson(id('in-cross'))).toMatchObject({ personNumber: 'in-cross' })
      expect(await getPerson(id('other-worker'))).toBeNull()

      await setSession('ae-manager.manager@example.invalid')
      expect((await listPersons()).total).toBe(0)
      expect(await getPerson(id('in-cross'))).toBeNull()
      expect(await getPerson(id('ae-manager'))).toMatchObject({ personNumber: 'ae-manager' })

      await setSession('other-worker.hr_director@example.invalid')
      await expect(listPersons()).rejects.toThrow('FORBIDDEN')
      expect(await getPerson(id('ae-cross'))).toBeNull()

      vi.stubEnv('ENABLE_MULTI_COUNTRY_SCOPED_ACCESS', 'false')
      await setSession('ae-local.hr_admin@example.invalid')
      expect((await listPersons()).total).toBe(3)
    } finally {
      vi.unstubAllEnvs()
      session.user = null
    }
  })

})
