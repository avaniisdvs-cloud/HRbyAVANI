/**
 * app/api/search/route.ts
 *
 * GET /api/search?q=<term>
 *
 * Global people search used by AdminTopbar and EmployeeTopbar.
 * Returns top 10 active persons whose name, Arabic name, or person
 * number matches the query (case-insensitive ILIKE).
 *
 * Auth: session required — 401 if unauthenticated.
 * Min query: 2 characters — returns [] below threshold.
 */

import { NextRequest, NextResponse } from 'next/server'
import { auth }    from '@/lib/auth'
import { db }      from '@/lib/db'
import { jobs, legalEntities, persons, workerAssignments } from '@/drizzle/schema'
import { and, eq, exists, ilike, or } from 'drizzle-orm'
import { TENANT_ID } from '@/lib/constants'
import { resolveScopedActor, scopedEntityFilter } from '@/lib/multi-country/access'

export interface SearchResult {
  id:          string
  nameEn:      string
  nameAr:      string | null
  personNumber: string | null
  jobTitleEn:  string | null
  photoUrl:    string | null
}

export async function GET(req: NextRequest) {
  // ── Auth ─────────────────────────────────────────────────────────────────────
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // ── Query ─────────────────────────────────────────────────────────────────────
  const q = req.nextUrl.searchParams.get('q')?.trim() ?? ''
  if (q.length < 2) {
    return NextResponse.json([])
  }

  const pattern = `%${q}%`

  try {
    const scopedAccess = process.env.ENABLE_MULTI_COUNTRY_SCOPED_ACCESS === 'true'
    const actor = scopedAccess ? await resolveScopedActor(session.user) : null
    if (scopedAccess && !actor) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

    const tenantId = actor?.tenantId ?? TENANT_ID
    // BR-MC-02: global directory results follow entity grants. Managers and employees can find themselves.
    const directoryScope = actor && (actor.template === 'manager' || actor.template === 'employee'
      ? eq(persons.id, actor.personId)
      : exists(db.select({ id: legalEntities.id }).from(legalEntities).where(and(
        eq(legalEntities.id, persons.legalEntityId), scopedEntityFilter(actor, 'workerDirectory'),
      ))))

    const rows = await db
      .select({
        id:           persons.id,
        nameEn:       persons.fullNameEn,
        nameAr:       persons.fullNameAr,
        personNumber: persons.personNumber,
        photoUrl:     persons.profilePhotoUrl,
        jobTitleEn:   jobs.jobTitleEn,
      })
      .from(persons)
      .leftJoin(
        workerAssignments,
        and(
          eq(workerAssignments.personId,  persons.id),
          eq(workerAssignments.tenantId,  tenantId),
          eq(workerAssignments.isCurrent, true),
        ),
      )
      .leftJoin(jobs, and(
        eq(jobs.id, workerAssignments.jobId),
        actor ? eq(jobs.tenantId, tenantId) : undefined,
      ))
      .where(
        and(
          eq(persons.tenantId, tenantId),
          directoryScope ?? undefined,
          eq(persons.isActive, true),
          or(
            ilike(persons.fullNameEn,   pattern),
            ilike(persons.fullNameAr,   pattern),
            ilike(persons.personNumber, pattern),
          ),
        ),
      )
      .limit(10)

    const results: SearchResult[] = rows.map(r => ({
      id:           r.id,
      nameEn:       r.nameEn ?? '',
      nameAr:       r.nameAr,
      personNumber: r.personNumber,
      jobTitleEn:   r.jobTitleEn ?? null,
      photoUrl:     r.photoUrl ?? null,
    }))

    return NextResponse.json(results)
  } catch (err) {
    console.error('[GET /api/search]', err)
    return NextResponse.json({ error: 'Search failed' }, { status: 500 })
  }
}
