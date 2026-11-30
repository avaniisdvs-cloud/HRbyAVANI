import 'server-only'
import { and, asc, desc, eq, gte, inArray, lte, or, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { legalEntities, locations, multiCountrySetupDrafts, persons, workerAssignments } from '@/drizzle/schema'
import { writeAuditLog } from '@/lib/audit'
import { requireRole } from '@/lib/auth'
import { db } from '@/lib/db'
import { listScopedEntities, resolveScopedActor, scopedEntityFilter, type ScopedActor } from './access'
import { SETUP_COUNTRIES } from './setup'

const authorizedRoles = ['HR_ADMIN', 'HR_DIRECTOR', 'SUPER_ADMIN'] as const
export const requireSetupUser = () => requireRole([...authorizedRoles])
type SetupUser = Awaited<ReturnType<typeof requireSetupUser>>

export async function requireSetupDraftActor(user: SetupUser) {
  const actor = await resolveScopedActor(user)
  if (!actor || !authorizedRoles.some(role => role === actor.role)) {
    throw new Error('FORBIDDEN: setup requires an active account')
  }
  return actor
}

export function listSetupEmployers(actor: ScopedActor) {
  return listScopedEntities(actor, 'setup')
}

function listWorksites(executor: Pick<typeof db, 'select'>, tenantId: string, entityId: string) {
  return executor.select({
    id: locations.id, en: locations.nameEn, ar: locations.nameAr,
    subdivision: locations.emirate, timezone: locations.timezone,
  }).from(locations).where(and(eq(locations.tenantId, tenantId), eq(locations.legalEntityId, entityId)))
    .orderBy(asc(locations.nameEn))
}

export async function readSetupDraft(actor: ScopedActor, entityId: string) {
  if (!z.string().uuid().safeParse(entityId).success) return null
  const [employer] = await db.select({ jurisdiction: legalEntities.jurisdiction })
    .from(legalEntities).where(and(scopedEntityFilter(actor, 'setup'), eq(legalEntities.id, entityId)))
  if (!employer) return null

  const [[draft], worksites] = await Promise.all([
    db.select().from(multiCountrySetupDrafts).where(and(
      eq(multiCountrySetupDrafts.tenantId, actor.tenantId),
      eq(multiCountrySetupDrafts.legalEntityId, entityId),
    )),
    listWorksites(db, actor.tenantId, entityId),
  ])
  const effectiveWorkers = draft && db.selectDistinctOn([persons.id], {
    id: persons.id, number: persons.personNumber, siteId: workerAssignments.locationId,
  }).from(workerAssignments).innerJoin(persons, and(
    eq(persons.id, workerAssignments.personId), eq(persons.tenantId, actor.tenantId),
  )).where(and(
    eq(workerAssignments.tenantId, actor.tenantId),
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

export async function saveSetupDraft(actor: ScopedActor, form: FormData) {
  const parsed = draftInput.safeParse(Object.fromEntries(form))
  if (!parsed.success) return 'invalid'
  const { entityId, country, effectiveOn, currency, jurisdiction, timezone: employerTimezone } = parsed.data
  if (currency !== SETUP_COUNTRIES[country].currency) return 'invalid'

  return db.transaction(async tx => {
    // BR-MC-01: draft references must belong to the existing tenant and employer scope.
    const [employer] = await tx.select({ id: legalEntities.id }).from(legalEntities)
      .where(and(scopedEntityFilter(actor, 'setup'), eq(legalEntities.id, entityId))).for('update')
    if (!employer) return 'forbidden'

    const worksites = Object.fromEntries((await listWorksites(tx, actor.tenantId, entityId)).map(site => [
      site.id, { subdivision: form.get(`subdivision:${site.id}`), timezone: form.get(`timezone:${site.id}`) },
    ]))
    const sites = z.record(siteInput).safeParse(worksites)
    if (!sites.success) return 'invalid'

    // BR-MC-01: reject stale edits and keep draft writes out of operational HR tables.
    const [previous] = await tx.select().from(multiCountrySetupDrafts).where(and(
      eq(multiCountrySetupDrafts.tenantId, actor.tenantId),
      eq(multiCountrySetupDrafts.legalEntityId, entityId),
    ))
    if (form.get('revision') !== (previous?.updatedAt.toISOString() ?? '')) return 'stale'

    const values = {
      country, effectiveOn, settings: { currency, jurisdiction, timezone: employerTimezone, worksites: sites.data },
      updatedAt: new Date(Math.max(Date.now(), (previous?.updatedAt.getTime() ?? 0) + 1)),
    }
    const [saved] = await tx.insert(multiCountrySetupDrafts).values({ legalEntityId: entityId, tenantId: actor.tenantId, ...values })
      .onConflictDoUpdate({
        target: multiCountrySetupDrafts.legalEntityId,
        set: values,
        setWhere: eq(multiCountrySetupDrafts.tenantId, actor.tenantId),
      }).returning({ id: multiCountrySetupDrafts.legalEntityId })
    if (!saved) return 'forbidden'
    await writeAuditLog({
      tenantId: actor.tenantId, actorId: actor.id, actorName: actor.name, actorRole: actor.role, actorEntityId: actor.legalEntityId,
      channel: 'WEB', eventType: 'SETUP.DRAFT.SAVED', resourceType: 'multi_country_setup_drafts',
      resourceId: entityId, entityId,
      oldValues: previous && { country: previous.country, effectiveOn: previous.effectiveOn, settings: previous.settings },
      newValues: { country, effectiveOn, settings: values.settings },
    }, tx)
    return 'saved'
  })
}
