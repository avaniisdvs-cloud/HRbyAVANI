import 'server-only'
import { and, asc, desc, eq, gte, inArray, lte, or, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { legalEntities, locations, multiCountrySetupDrafts, persons, userAccounts, workerAssignments } from '@/drizzle/schema'
import { writeAuditLog } from '@/lib/audit'
import { requireRole } from '@/lib/auth'
import { TENANT_ID } from '@/lib/constants'
import { db } from '@/lib/db'
import { isSeparated } from '@/lib/local-login'
import { SETUP_COUNTRIES } from './setup'

const authorizedRoles = ['HR_ADMIN', 'HR_DIRECTOR', 'SUPER_ADMIN'] as const
export const requireSetupUser = () => requireRole([...authorizedRoles])
type SetupUser = Awaited<ReturnType<typeof requireSetupUser>>

export async function requireSetupDraftActor(user: SetupUser) {
  if (!z.string().uuid().safeParse(user.personId).success || !z.string().uuid().safeParse(user.legalEntityId).success) {
    throw new Error('FORBIDDEN: setup requires an active account')
  }
  const [account] = await db.select({
    id: userAccounts.id, status: persons.assignmentStatus, separationDate: persons.separationDate,
  }).from(userAccounts).innerJoin(persons, and(
    eq(persons.id, userAccounts.personId), eq(persons.tenantId, userAccounts.tenantId),
  )).innerJoin(legalEntities, and(
    eq(legalEntities.id, userAccounts.primaryEntityId), eq(legalEntities.tenantId, userAccounts.tenantId),
  )).where(and(
    eq(userAccounts.primaryEmail, user.email.toLowerCase()),
    eq(userAccounts.personId, user.personId!),
    eq(userAccounts.primaryEntityId, user.legalEntityId),
    eq(userAccounts.tenantId, TENANT_ID),
    eq(userAccounts.avaniisRole, user.role),
    inArray(userAccounts.avaniisRole, [...authorizedRoles]),
    eq(userAccounts.isActive, true),
  ))
  if (!account || (user.role !== 'SUPER_ADMIN' &&
      isSeparated(account.status, account.separationDate, new Date().toISOString().slice(0, 10)))) {
    throw new Error('FORBIDDEN: setup requires an active account')
  }
  return { ...user, id: account.id, tenantId: TENANT_ID }
}

type SetupDraftActor = Awaited<ReturnType<typeof requireSetupDraftActor>>

function employerScope(user: SetupDraftActor) {
  return and(
    eq(legalEntities.tenantId, TENANT_ID),
    user.role === 'HR_ADMIN' ? eq(legalEntities.id, user.legalEntityId) : undefined,
  )
}

export function listSetupEmployers(user: SetupDraftActor) {
  return db.select({ id: legalEntities.id, en: legalEntities.nameEn, ar: legalEntities.nameAr })
    .from(legalEntities).where(employerScope(user)).orderBy(asc(legalEntities.nameEn))
}

function listWorksites(executor: Pick<typeof db, 'select'>, entityId: string) {
  return executor.select({
    id: locations.id, en: locations.nameEn, ar: locations.nameAr,
    subdivision: locations.emirate, timezone: locations.timezone,
  }).from(locations).where(and(eq(locations.tenantId, TENANT_ID), eq(locations.legalEntityId, entityId)))
    .orderBy(asc(locations.nameEn))
}

export async function readSetupDraft(user: SetupDraftActor, entityId: string) {
  if (!z.string().uuid().safeParse(entityId).success) return null
  const [employer] = await db.select({ jurisdiction: legalEntities.jurisdiction })
    .from(legalEntities).where(and(employerScope(user), eq(legalEntities.id, entityId)))
  if (!employer) return null

  const [[draft], worksites] = await Promise.all([
    db.select().from(multiCountrySetupDrafts).where(and(
      eq(multiCountrySetupDrafts.tenantId, TENANT_ID),
      eq(multiCountrySetupDrafts.legalEntityId, entityId),
    )),
    listWorksites(db, entityId),
  ])
  const effectiveWorkers = draft && db.selectDistinctOn([persons.id], {
    id: persons.id, number: persons.personNumber, siteId: workerAssignments.locationId,
  }).from(workerAssignments).innerJoin(persons, and(
    eq(persons.id, workerAssignments.personId), eq(persons.tenantId, TENANT_ID),
  )).where(and(
    eq(workerAssignments.tenantId, TENANT_ID),
    eq(workerAssignments.legalEntityId, entityId),
    inArray(workerAssignments.assignmentStatus, ['ACTIVE', 'ON_LEAVE', 'SUSPENDED']),
    lte(workerAssignments.effectiveStartDate, draft.effectiveOn),
    or(isNull(workerAssignments.effectiveEndDate), gte(workerAssignments.effectiveEndDate, draft.effectiveOn)),
  )).orderBy(asc(persons.id), desc(workerAssignments.effectiveStartDate), desc(workerAssignments.effectiveSequence))
    .as('effective_workers')
  const affected = effectiveWorkers ? await db.select().from(effectiveWorkers).orderBy(asc(effectiveWorkers.number)).limit(101) : []

  return { employer, draft, worksites, affected }
}

const timezone = z.string().max(50).refine(value => {
  if (!value.includes('/')) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
})

const draftInput = z.object({
  entityId: z.string().uuid(),
  country: z.enum(['AE', 'IN']),
  effectiveOn: z.string().date().refine(date => date >= '1900-01-01'),
  currency: z.string(),
  jurisdiction: z.string().trim().min(1).max(100),
  timezone,
})
const siteInput = z.object({ subdivision: z.string().trim().min(1).max(50), timezone })

export async function saveSetupDraft(user: SetupDraftActor, form: FormData) {
  const parsed = draftInput.safeParse(Object.fromEntries(form))
  if (!parsed.success) return 'invalid'
  const { entityId, country, effectiveOn, currency, jurisdiction, timezone: employerTimezone } = parsed.data
  if (currency !== SETUP_COUNTRIES[country].currency) return 'invalid'

  return db.transaction(async tx => {
    // BR-MC-01: draft references must belong to the existing tenant and employer scope.
    const [employer] = await tx.select({ id: legalEntities.id }).from(legalEntities)
      .where(and(employerScope(user), eq(legalEntities.id, entityId))).for('update')
    if (!employer) return 'forbidden'

    const worksites = Object.fromEntries((await listWorksites(tx, entityId)).map(site => [
      site.id, { subdivision: form.get(`subdivision:${site.id}`), timezone: form.get(`timezone:${site.id}`) },
    ]))
    const sites = z.record(siteInput).safeParse(worksites)
    if (!sites.success) return 'invalid'

    // BR-MC-01: reject stale edits and keep draft writes out of operational HR tables.
    const [previous] = await tx.select().from(multiCountrySetupDrafts).where(and(
      eq(multiCountrySetupDrafts.tenantId, TENANT_ID),
      eq(multiCountrySetupDrafts.legalEntityId, entityId),
    ))
    if (form.get('revision') !== (previous?.updatedAt.toISOString() ?? '')) return 'stale'

    const values = {
      country, effectiveOn, settings: { currency, jurisdiction, timezone: employerTimezone, worksites: sites.data },
      updatedAt: new Date(Math.max(Date.now(), (previous?.updatedAt.getTime() ?? 0) + 1)),
    }
    const [saved] = await tx.insert(multiCountrySetupDrafts).values({ legalEntityId: entityId, tenantId: TENANT_ID, ...values })
      .onConflictDoUpdate({
        target: multiCountrySetupDrafts.legalEntityId,
        set: values,
        setWhere: eq(multiCountrySetupDrafts.tenantId, TENANT_ID),
      }).returning({ id: multiCountrySetupDrafts.legalEntityId })
    if (!saved) return 'forbidden'
    await writeAuditLog({
      actorId: user.id, actorName: user.name, actorRole: user.role, actorEntityId: user.legalEntityId,
      channel: 'WEB', eventType: 'SETUP.DRAFT.SAVED', resourceType: 'multi_country_setup_drafts',
      resourceId: entityId, entityId,
      oldValues: previous && { country: previous.country, effectiveOn: previous.effectiveOn, settings: previous.settings },
      newValues: { country, effectiveOn, settings: values.settings },
    }, tx)
    return 'saved'
  })
}
