import Link from 'next/link'
import { notFound } from 'next/navigation'
import { PageTitle } from '@/components/ui/typography'
import { getLocale } from '@/lib/locale-server'
import { listScopePreviewAccounts, readScopePreview } from '@/lib/multi-country/access'
import { ACCESS_TEMPLATES } from '@/lib/multi-country/access-templates'
import { requireSetupDraftActor, requireSetupUser } from '@/lib/multi-country/drafts'

export const metadata = { title: 'Access preview' }

export default async function AccessPreview({ searchParams }: {
  searchParams: Promise<{ account?: string }>
}) {
  const user = await requireSetupUser()
  if (process.env.ENABLE_MULTI_COUNTRY_SETUP_DRAFTS !== 'true') notFound()

  const [actor, locale, params] = await Promise.all([requireSetupDraftActor(user), getLocale(), searchParams])
  const accounts = await listScopePreviewAccounts(actor)
  const selected = accounts.find(account => account.id === params.account)
  const asOf = new Date().toISOString().slice(0, 10)
  const preview = selected ? await readScopePreview(actor, selected.id, asOf) : null
  const ar = locale === 'ar'

  return (
    <main className="max-w-3xl space-y-4">
      <Link href="/settings/setup">{ar ? 'مركز الإعداد' : 'Setup Center'}</Link>
      <PageTitle>{ar ? 'معاينة نطاق الصلاحيات' : 'Access scope preview'}</PageTitle>
      <form method="get" className="flex flex-wrap items-end gap-2">
        <label>
          {ar ? 'الحساب' : 'Account'}
          <select name="account" className="block rounded border p-1" defaultValue={selected?.id ?? ''} required>
            <option value="" disabled>{ar ? 'اختر حسابًا' : 'Choose an account'}</option>
            {accounts.map(account => <option key={account.id} value={account.id}>{account[locale]}</option>)}
          </select>
        </label>
        <button className="rounded border px-3 py-1">{ar ? 'معاينة' : 'Preview'}</button>
      </form>
      {accounts.length === 100 && <p>{ar ? 'يتم عرض أول ١٠٠ حساب.' : 'Showing the first 100 accounts.'}</p>}
      {preview && (
        <section className="space-y-2 rounded border p-4">
          <h2>{ACCESS_TEMPLATES[preview.template].label[locale]}</h2>
          <p>{ACCESS_TEMPLATES[preview.template].description[locale]}</p>
          {preview.employers.length > 0 && <ul className="list-disc ps-5">
            {preview.employers.map(employer => <li key={employer.id}>{employer[locale]}</li>)}
          </ul>}
          {preview.directReportCount !== null && (
            <p>{ar ? 'المرؤوسون المباشرون ضمن نطاق المعاينة' : 'Direct reports in your preview scope'} · {preview.directReportCount} · {asOf}</p>
          )}
        </section>
      )}
      <details>
        <summary>{ar ? 'قوالب الصلاحيات' : 'Access templates'}</summary>
        <dl className="space-y-2">
          {Object.entries(ACCESS_TEMPLATES).map(([id, template]) => (
            <div key={id}>
              <dt>{template.label[locale]}</dt>
              <dd>{template.description[locale]}</dd>
            </div>
          ))}
        </dl>
      </details>
    </main>
  )
}
