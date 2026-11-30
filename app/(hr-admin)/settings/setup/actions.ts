'use server'

import { redirect } from 'next/navigation'
import { requireSetupDraftActor, requireSetupUser, saveSetupDraft } from '@/lib/multi-country/drafts'
import { getSetupCountry } from '@/lib/multi-country/setup'

export async function updateSetupDraft(form: FormData) {
  const user = await requireSetupUser()
  if (process.env.ENABLE_MULTI_COUNTRY_SETUP_DRAFTS !== 'true') redirect('/settings/setup')
  const country = getSetupCountry(form.get('country'))
  const entityId = form.get('entityId')
  if (!country || typeof entityId !== 'string') redirect('/settings/setup')
  const result = await saveSetupDraft(await requireSetupDraftActor(user), form)
  redirect(`/settings/setup?${new URLSearchParams({ country, entity: entityId, result })}`)
}
