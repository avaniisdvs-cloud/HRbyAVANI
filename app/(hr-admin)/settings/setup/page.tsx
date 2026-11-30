import Link from 'next/link'
import { listSetupEmployers, readSetupDraft, requireSetupDraftActor, requireSetupUser } from '@/lib/multi-country/drafts'
import { SetupDraftForm } from './draft-form'
import { getLocale } from '@/lib/locale-server'
import { getSetupCountry, SETUP_COUNTRIES } from '@/lib/multi-country/setup'
import { PageTitle } from '@/components/ui/typography'

export const metadata = { title: 'Setup Center' }

export default async function SetupCenter({ searchParams }: {
  searchParams: Promise<{ country?: string; entity?: string; result?: string }>
}) {
  const user = await requireSetupUser()
  const [params, locale] = await Promise.all([searchParams, getLocale()])
  const country = getSetupCountry(params.country)
  const profile = country ? SETUP_COUNTRIES[country] : null
  const ar = locale === 'ar'
  const draftsEnabled = process.env.ENABLE_MULTI_COUNTRY_SETUP_DRAFTS === 'true'
  const actor = draftsEnabled && country ? await requireSetupDraftActor(user) : null
  const employers = actor ? await listSetupEmployers(actor) : []
  const employer = employers.find(item => item.id === params.entity)
  const model = actor && employer ? await readSetupDraft(actor, employer.id) : null

  return (
    <main style={{ maxWidth: 760 }}>
      <PageTitle>{ar ? 'مركز الإعداد' : 'Setup Center'}</PageTitle>
      <p>{ar ? 'اختر دولة لمعاينة إعداد جهة عمل ومواقعها.' : 'Choose a country to preview setup for an employer and its worksites.'}</p>
      <nav aria-label={ar ? 'الدول' : 'Countries'} style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {Object.entries(SETUP_COUNTRIES).map(([code, option]) => (
          <Link key={code} href={`/settings/setup?country=${code}`} aria-current={country === code ? 'page' : undefined}>
            {option.label[locale]}
          </Link>
        ))}
        {draftsEnabled && <Link href="/settings/setup/access">{ar ? 'معاينة الصلاحيات' : 'Access preview'}</Link>}
      </nav>
      {profile && (
        <section aria-labelledby="country-preview" style={{ marginBlockStart: 24, padding: 24, background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12 }}>
          <h2 id="country-preview">{profile.label[locale]}</h2>
          <dl>
            <dt>{ar ? 'العملة المقترحة' : 'Suggested currency'}</dt><dd>{profile.currency}</dd>
            <dt>{ar ? 'المنطقة الزمنية المقترحة' : 'Suggested time zone'}</dt><dd>{profile.timezone}</dd>
            <dt>{ar ? 'أمثلة على مواقع العمل' : 'Example worksites'}</dt><dd>{profile.worksites.join(' · ')}</dd>
          </dl>
          <ol>
            <li>{ar ? 'تحديد جهة العمل القانونية ومواقعها' : 'Identify the legal employer and worksites'}</li>
            <li>{ar ? 'مراجعة التقويمات والسياسات والصلاحيات' : 'Review calendars, policies, and access'}</li>
            <li>{ar ? 'مراجعة تأثير الإعداد على الموظفين' : 'Review the effect on employees before activation'}</li>
          </ol>
          <p>{ar ? 'يحفظ مركز الإعداد مسودات الإعدادات للمراجعة.' : 'The Setup Center stores configuration drafts for review.'}</p>
        </section>
      )}
      {draftsEnabled && country && (
        <form method="get" className="mt-6 flex flex-wrap items-end gap-2">
          <input type="hidden" name="country" value={country} />
          <label>
            {ar ? 'جهة العمل القانونية' : 'Legal employer'}
            <select name="entity" className="block border rounded p-1" defaultValue={employer?.id ?? ''} required>
              <option value="" disabled>{ar ? 'اختر جهة عمل' : 'Choose an employer'}</option>
              {employers.map(item => <option key={item.id} value={item.id}>{item[locale]}</option>)}
            </select>
          </label>
          <button className="border rounded px-3 py-1">{ar ? 'فتح الإعدادات' : 'Open setup'}</button>
        </form>
      )}
      {country && employer && model && (
        <SetupDraftForm key={`${country}:${employer.id}:${model.draft?.updatedAt.toISOString()}`}
          model={model} entityId={employer.id} country={country} locale={locale} result={params.result} />
      )}
    </main>
  )
}
