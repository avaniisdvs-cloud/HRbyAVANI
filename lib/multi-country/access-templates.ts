type Template = {
  label: { en: string; ar: string }
  scope: 'tenant' | 'granted' | 'primary' | 'relationship' | 'own'
  setup: boolean
  workerDirectory: boolean
  payrollMetadata: boolean
  description: { en: string; ar: string }
}

export const ACCESS_TEMPLATES = {
  groupHr: {
    label: { en: 'Group HR', ar: 'موارد بشرية للمجموعة' },
    scope: 'granted',
    setup: true, workerDirectory: true, payrollMetadata: false,
    description: { en: 'Setup and worker directory for assigned employers.', ar: 'الإعداد ودليل الموظفين لجهات العمل المحددة.' },
  },
  entityHr: {
    label: { en: 'Entity HR', ar: 'موارد بشرية لجهة العمل' },
    scope: 'primary',
    setup: true, workerDirectory: true, payrollMetadata: false,
    description: { en: 'Setup and worker directory for the primary employer.', ar: 'الإعداد ودليل الموظفين لجهة العمل الرئيسية.' },
  },
  payroll: {
    label: { en: 'Payroll', ar: 'الرواتب' },
    scope: 'granted',
    setup: false, workerDirectory: false, payrollMetadata: true,
    description: { en: 'Payroll setup data for assigned employers.', ar: 'بيانات إعداد الرواتب لجهات العمل المحددة.' },
  },
  manager: {
    label: { en: 'Manager', ar: 'المدير' },
    scope: 'relationship',
    setup: false, workerDirectory: false, payrollMetadata: false,
    description: { en: 'Request-specific access for direct reports.', ar: 'صلاحية مرتبطة بالطلب للمرؤوسين المباشرين.' },
  },
  employee: {
    label: { en: 'Employee', ar: 'الموظف' },
    scope: 'own',
    setup: false, workerDirectory: false, payrollMetadata: false,
    description: { en: 'Access to their own records.', ar: 'الوصول إلى سجلات الموظف الخاصة.' },
  },
  administrator: {
    label: { en: 'System administrator', ar: 'مسؤول النظام' },
    scope: 'tenant',
    setup: true, workerDirectory: true, payrollMetadata: true,
    description: { en: 'Configuration within their customer group.', ar: 'الإعدادات ضمن مجموعة العميل الخاصة بهم.' },
  },
} as const satisfies Record<string, Template>

export type AccessTemplate = keyof typeof ACCESS_TEMPLATES

const roleTemplates: Readonly<Partial<Record<string, AccessTemplate>>> = Object.freeze({
  HR_DIRECTOR: 'groupHr',
  HR_ADMIN: 'entityHr',
  PAYROLL_ADMIN: 'payroll',
  MANAGER: 'manager',
  EMPLOYEE: 'employee',
  SUPER_ADMIN: 'administrator',
})

export function accessTemplateForRole(role: string): AccessTemplate | null {
  return Object.hasOwn(roleTemplates, role) ? roleTemplates[role] ?? null : null
}
