import { describe, expect, it } from 'vitest'
import { getSetupCountry, SETUP_COUNTRIES } from '@/lib/multi-country/setup'
import { visibleAdminGroups } from '@/config/admin-landing'
import { demoCompensation, demoEmployers, demoWorkers } from '../fixtures/multi-country'

describe('MC-01 setup preview', () => {
  it('selects different local defaults and rejects unknown query values', () => {
    expect(SETUP_COUNTRIES.AE).toMatchObject({ currency: 'AED', timezone: 'Asia/Dubai' })
    expect(SETUP_COUNTRIES.IN).toMatchObject({ currency: 'INR', timezone: 'Asia/Kolkata' })
    expect(getSetupCountry('IN')).toBe('IN')
    for (const candidate of [null, '', ['AE'], 'constructor', '__proto__', 'XX']) {
      expect(getSetupCountry(candidate)).toBeNull()
    }
  })

  it('shows setup to HR administrators without exposing it to employee roles', () => {
    const hasSetup = (role: string) => visibleAdminGroups(role).some(g => g.cards.some(c => c.route === '/settings/setup'))
    for (const role of ['HR_ADMIN', 'HR_DIRECTOR', 'SUPER_ADMIN']) expect(hasSetup(role)).toBe(true)
    for (const role of ['EMPLOYEE', 'MANAGER', 'PAYROLL_ADMIN']) expect(hasSetup(role)).toBe(false)
  })
})

describe('multi-country fixture contract', () => {
  it('contains cross-border reporting both ways, local reports, and an unrelated tenant', () => {
    const pairs = demoWorkers.flatMap(worker => {
      const manager = demoWorkers.find(row => row.id === worker.manager)
      return manager ? [`${worker.employer}->${manager.employer}`] : []
    })
    expect(pairs).toEqual(expect.arrayContaining(['AE->IN', 'IN->AE', 'AE->AE', 'IN->IN']))
    expect(demoEmployers.OTHER.tenant).not.toBe(demoEmployers.AE.tenant)
    for (const record of demoCompensation) {
      const worker = demoWorkers.find(row => row.id === record.worker)!
      expect(record.currency).toBe(demoEmployers[worker.employer].currency)
    }
  })
})
