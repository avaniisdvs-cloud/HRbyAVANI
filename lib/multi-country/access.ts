import 'server-only'
import { and, asc, countDistinct, eq, gte, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm'
import { z } from 'zod'
import { legalEntities, persons, userAccounts, workerAssignments } from '@/drizzle/schema'
import type { SessionUser } from '@/lib/auth'
import { db } from '@/lib/db'
import { isSeparated } from '@/lib/local-login'
import { ACCESS_TEMPLATES, accessTemplateForRole, type AccessTemplate } from './access-templates'

export type ScopedActor = {
  id: string
  name: string
  role: string
  personId: string
  tenantId: string
  legalEntityId: string
  template: AccessTemplate
  grantedEntityIds: string[]
}

function activeAccounts(filter: SQL | undefined) {
  return db.select({
    id: userAccounts.id, tenantId: userAccounts.tenantId, allowedEntities: userAccounts.allowedEntityIds,
    personId: persons.id, name: persons.fullNameEn, nameAr: persons.fullNameAr, firstName: persons.firstNameEn,
    role: userAccounts.avaniisRole, legalEntityId: userAccounts.primaryEntityId,
    status: persons.assignmentStatus, separationDate: persons.separationDate,
  }).from(userAccounts).innerJoin(persons, and(
    eq(persons.id, userAccounts.personId), eq(persons.tenantId, userAccounts.tenantId),
  )).innerJoin(legalEntities, and(
    eq(legalEntities.id, userAccounts.primaryEntityId), eq(legalEntities.tenantId, userAccounts.tenantId),
  )).where(and(filter, eq(userAccounts.isActive, true), eq(persons.isActive, true)))
}

type ActiveAccount = Awaited<ReturnType<typeof activeAccounts>>[number]

function accountScope(account: ActiveAccount): ScopedActor | null {
  const template = accessTemplateForRole(account.role)
  if (!template || (account.role !== 'SUPER_ADMIN' &&
      isSeparated(account.status, account.separationDate, new Date().toISOString().slice(0, 10)))) return null

  // Scope queries intersect persisted entity grants with the actor's tenant.
  return {
    id: account.id, name: account.name ?? account.firstName, role: account.role, personId: account.personId,
    tenantId: account.tenantId, legalEntityId: account.legalEntityId, template,
    grantedEntityIds: [...new Set([account.legalEntityId, ...account.allowedEntities])],
  }
}

export async function resolveScopedActor(user: SessionUser): Promise<ScopedActor | null> {
  const personId = z.string().uuid().safeParse(user.personId)
  const entityId = z.string().uuid().safeParse(user.legalEntityId)
  if (!personId.success || !entityId.success || !accessTemplateForRole(user.role)) return null

  // The session supplies the authenticated identity. The active account supplies tenant and grants.
  const [account] = await activeAccounts(and(
    eq(userAccounts.primaryEmail, user.email.toLowerCase()),
    eq(userAccounts.personId, personId.data),
    eq(userAccounts.primaryEntityId, entityId.data),
    eq(userAccounts.avaniisRole, user.role),
  )).limit(1)
  return account ? accountScope(account) : null
}

export type EntityCapability = 'setup' | 'workerDirectory' | 'payrollMetadata'

export function scopedEntityFilter(actor: ScopedActor, capability: EntityCapability) {
  const template = ACCESS_TEMPLATES[actor.template]
  if (!template[capability]) return sql`false`
  return and(
    eq(legalEntities.tenantId, actor.tenantId),
    template.scope === 'primary' ? eq(legalEntities.id, actor.legalEntityId) : undefined,
    template.scope === 'granted' ? inArray(legalEntities.id, actor.grantedEntityIds) : undefined,
  )
}

export function listScopedEntities(actor: ScopedActor, capability: EntityCapability) {
  return db.select({ id: legalEntities.id, en: legalEntities.nameEn, ar: legalEntities.nameAr })
    .from(legalEntities).where(scopedEntityFilter(actor, capability)).orderBy(asc(legalEntities.nameEn))
}

function previewAccountsFilter(actor: ScopedActor) {
  return and(eq(userAccounts.tenantId, actor.tenantId), scopedEntityFilter(actor, 'setup'))
}

export async function listScopePreviewAccounts(actor: ScopedActor) {
  const accounts = await activeAccounts(previewAccountsFilter(actor))
    .orderBy(asc(persons.fullNameEn), asc(userAccounts.id)).limit(100)
  return accounts.filter(account => accountScope(account)).map(account => ({
    id: account.id, en: account.name ?? account.firstName, ar: account.nameAr,
  }))
}

async function countDirectReports(viewer: ScopedActor, actor: ScopedActor, asOf: string) {
  const [result] = await db.select({
    total: countDistinct(workerAssignments.personId),
  }).from(workerAssignments).innerJoin(persons, and(
    eq(persons.id, workerAssignments.personId), eq(persons.tenantId, actor.tenantId),
  )).innerJoin(legalEntities, and(
    eq(legalEntities.id, workerAssignments.legalEntityId), scopedEntityFilter(viewer, 'setup'),
  )).where(and(
    eq(workerAssignments.tenantId, actor.tenantId),
    eq(workerAssignments.lineManagerId, actor.personId),
    eq(persons.isActive, true),
    inArray(workerAssignments.assignmentStatus, ['ACTIVE', 'ON_LEAVE', 'SUSPENDED']),
    lte(workerAssignments.effectiveStartDate, asOf),
    or(isNull(workerAssignments.effectiveEndDate), gte(workerAssignments.effectiveEndDate, asOf)),
  ))
  return result.total
}

export async function readScopePreview(viewer: ScopedActor, accountId: string, asOf: string) {
  if (!z.string().uuid().safeParse(accountId).success || !z.string().date().safeParse(asOf).success) return null
  const [account] = await activeAccounts(and(previewAccountsFilter(viewer), eq(userAccounts.id, accountId))).limit(1)
  const subject = account && accountScope(account)
  if (!subject) return null

  // BR-MC-02: preview only intersections with the viewer's own employer scope.
  const capability = subject.template === 'payroll' ? 'payrollMetadata' : 'workerDirectory'
  const employers = await db.select({ id: legalEntities.id, en: legalEntities.nameEn, ar: legalEntities.nameAr })
    .from(legalEntities).where(and(scopedEntityFilter(viewer, 'setup'), scopedEntityFilter(subject, capability)))
    .orderBy(asc(legalEntities.nameEn))
  const directReportCount = subject.template === 'manager'
    ? await countDirectReports(viewer, subject, asOf)
    : null

  return { template: subject.template, employers, directReportCount }
}
