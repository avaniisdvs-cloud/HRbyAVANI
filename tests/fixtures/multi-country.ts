export const demoEmployers = {
  AE: { id: 'demo-ae', tenant: 'demo-group', currency: 'AED', worksite: 'Dubai' },
  IN: { id: 'demo-in', tenant: 'demo-group', currency: 'INR', worksite: 'Bengaluru' },
  OTHER: { id: 'demo-other', tenant: 'unrelated-demo', currency: 'AED', worksite: 'Dubai' },
} as const

export const demoWorkers = [
  { id: 'ae-manager', employer: 'AE', site: 'Dubai', manager: null },
  { id: 'in-manager', employer: 'IN', site: 'Bengaluru', manager: null },
  { id: 'in-cross', employer: 'IN', site: 'Pune', manager: 'ae-manager' },
  { id: 'ae-cross', employer: 'AE', site: 'Dubai', manager: 'in-manager' },
  { id: 'in-local', employer: 'IN', site: 'Bengaluru', manager: 'in-manager' },
  { id: 'ae-local', employer: 'AE', site: 'Dubai', manager: 'ae-manager' },
  { id: 'other-worker', employer: 'OTHER', site: 'Dubai', manager: null },
] as const

// Contractual metadata only; no withholding, payroll execution, or banking data.
export const demoCompensation = [
  { worker: 'ae-local', currency: 'AED', monthlyAmount: '12500.00' },
  { worker: 'in-local', currency: 'INR', monthlyAmount: '85000.00' },
] as const
