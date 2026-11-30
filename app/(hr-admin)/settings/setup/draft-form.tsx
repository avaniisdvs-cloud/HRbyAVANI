import { readSetupDraft } from '@/lib/multi-country/drafts'
import { SETUP_COUNTRIES, type SetupCountry } from '@/lib/multi-country/setup'
import { updateSetupDraft } from './actions'

const messages = {
  saved: { en: 'Draft saved.', ar: 'تم حفظ المسودة.' },
  invalid: { en: 'Review the required fields and time zones.', ar: 'راجع الحقول المطلوبة والمناطق الزمنية.' },
  stale: { en: 'The draft changed while you were editing. Review the latest values and try again.', ar: 'تغيرت المسودة أثناء التحرير. راجع القيم الحالية وحاول مرة أخرى.' },
  forbidden: { en: 'This employer is outside your setup scope.', ar: 'جهة العمل هذه خارج نطاق صلاحيات الإعداد لديك.' },
}

export function SetupDraftForm({ model, entityId, country, locale, result }: {
  model: NonNullable<Awaited<ReturnType<typeof readSetupDraft>>>
  entityId: string
  country: SetupCountry
  locale: 'en' | 'ar'
  result?: string
}) {
  const ar = locale === 'ar'
  const profile = SETUP_COUNTRIES[country]
  const draft = model.draft?.country === country ? model.draft : undefined
  const settings = draft?.settings
  const message = result && Object.hasOwn(messages, result) ? messages[result as keyof typeof messages][locale] : null
  return (
    <section className="mt-6 space-y-4">
      <h2>{ar ? 'مسودة جهة العمل ومواقعها' : 'Employer and worksite draft'}</h2>
      {message && <p role="status">{message}</p>}
      <form action={updateSetupDraft} className="space-y-4">
        <input type="hidden" name="entityId" value={entityId} />
        <input type="hidden" name="country" value={country} />
        <input type="hidden" name="currency" value={profile.currency} />
        <input type="hidden" name="revision" value={model.draft?.updatedAt.toISOString() ?? ''} />
        {model.draft && !draft && <p>{ar ? 'سيؤدي الحفظ إلى استبدال مسودة الدولة الحالية.' : 'Saving will replace the draft for the currently configured country.'}</p>}
        <label className="block">
          {ar ? 'تاريخ السريان المقترح' : 'Proposed effective date'}
          <input className="block border rounded p-1" name="effectiveOn" type="date" min="1900-01-01" max="9999-12-31" required defaultValue={draft?.effectiveOn} />
        </label>
        <label className="block">
          {ar ? 'الاختصاص المسجل' : 'Registered jurisdiction'}
          <input className="block border rounded p-1" name="jurisdiction" required maxLength={100}
            defaultValue={settings?.jurisdiction ?? (country === 'AE' ? model.employer.jurisdiction : '')} />
        </label>
        <label className="block">
          {ar ? 'المنطقة الزمنية لجهة العمل' : 'Employer time zone'}
          <input className="block border rounded p-1" name="timezone" required maxLength={50} defaultValue={settings?.timezone ?? profile.timezone} />
        </label>
        {model.worksites.map(site => (
          <fieldset key={site.id} className="border rounded p-3">
            <legend>{ar ? site.ar ?? site.en : site.en}</legend>
            <label className="block">
              {ar ? 'الولاية أو الإمارة' : 'State or emirate'}
              <input className="block border rounded p-1" name={`subdivision:${site.id}`} required maxLength={50}
                defaultValue={settings?.worksites[site.id]?.subdivision ?? (country === 'AE' ? site.subdivision ?? '' : '')} />
            </label>
            <label className="block">
              {ar ? 'المنطقة الزمنية للموقع' : 'Worksite time zone'}
              <input className="block border rounded p-1" name={`timezone:${site.id}`} required maxLength={50}
                defaultValue={settings?.worksites[site.id]?.timezone ?? (country === 'AE' ? site.timezone : profile.timezone)} />
            </label>
          </fieldset>
        ))}
        <button type="submit" className="border rounded px-4 py-2">{ar ? 'حفظ المسودة' : 'Save draft'}</button>
      </form>
      {draft && (
        <section className="space-y-2">
          <h3>{ar ? 'الموظفون المتوقع تأثرهم' : 'Workers in scope for the saved draft'}</h3>
          <p>{draft.effectiveOn}</p>
          {model.affected.length ? (
            <ul className="list-disc ps-5">
              {model.affected.slice(0, 100).map(worker => {
                const site = model.worksites.find(item => item.id === worker.siteId)
                return <li key={`${worker.id}:${worker.siteId}`}>{worker.number}{site && ` · ${ar ? site.ar ?? site.en : site.en}`}</li>
              })}
            </ul>
          ) : <p>{ar ? 'لا توجد تكليفات مطابقة.' : 'No matching assignments.'}</p>}
          {model.affected.length > 100 && <p>{ar ? 'تم عرض أول ١٠٠ نتيجة.' : 'Showing the first 100 results.'}</p>}
        </section>
      )}
    </section>
  )
}
