export const SETUP_COUNTRIES = {
  AE: {
    label: { en: 'United Arab Emirates', ar: 'الإمارات العربية المتحدة' },
    currency: 'AED',
    timezone: 'Asia/Dubai',
    languages: ['en', 'ar'],
    worksites: ['Dubai'],
  },
  IN: {
    label: { en: 'India', ar: 'الهند' },
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    languages: ['en'],
    worksites: ['Bengaluru', 'Pune'],
  },
} as const

export type SetupCountry = keyof typeof SETUP_COUNTRIES

export function getSetupCountry(value: unknown): SetupCountry | null {
  if (typeof value !== 'string' || !Object.hasOwn(SETUP_COUNTRIES, value)) return null
  return value as SetupCountry
}

export type SetupSettings = {
  jurisdiction: string
  timezone: string
  currency: string
  worksites: Record<string, { subdivision: string; timezone: string }>
}
