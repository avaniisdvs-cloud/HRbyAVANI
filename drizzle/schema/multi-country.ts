import { sql } from 'drizzle-orm'
import { check, date, jsonb, pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core'
import { TENANT_ID } from '@/lib/constants'
import type { SetupCountry, SetupSettings } from '@/lib/multi-country/setup'
import { legalEntities } from './foundation'

export const multiCountrySetupDrafts = pgTable('multi_country_setup_drafts', {
  legalEntityId: uuid('legal_entity_id').primaryKey().references(() => legalEntities.id),
  tenantId: uuid('tenant_id').notNull().default(TENANT_ID),
  country: varchar('country', { length: 2 }).$type<SetupCountry>().notNull(),
  effectiveOn: date('effective_on').notNull(),
  settings: jsonb('settings').$type<SetupSettings>().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [check('multi_country_setup_drafts_country_check', sql`${table.country} IN ('AE', 'IN')`)])
