/**
 * Administration landing model (Option C1).
 *
 * Single source for the simplified, grouped /settings landing page. Each card's
 * `roles` is the set of roles that may SEE the card — set to mirror the target
 * page's actual route guard so a visible card never leads to a forbidden
 * redirect. Group/role policy:
 *   - Payroll group: hidden from HR_ADMIN (per approved IA) even though some
 *     payroll pages technically permit HR_ADMIN.
 *   - Platform & System: SUPER_ADMIN only (Option B).
 *
 * This does NOT change any route guard, permission, or data ownership — it only
 * controls which cards render on the landing. Existing routes/guards are intact.
 */

import type { LucideIcon } from 'lucide-react'
import {
  ShieldCheck, Building2, CalendarClock, Banknote, UserCog, KeyRound, ServerCog,
} from 'lucide-react'

export type AdminRole =
  | 'HR_ADMIN' | 'HR_DIRECTOR' | 'SUPER_ADMIN' | 'PAYROLL_ADMIN' | 'FINANCE'

export interface AdminCard {
  id:       string
  titleEn:  string
  titleAr:  string
  descEn:   string
  route:    string
  roles:    AdminRole[]      // who may SEE this card (mirrors the page guard)
  countKey?: string          // key into the counts map resolved server-side
  badge?:   'SOON'
}

export interface AdminGroup {
  id:       string
  titleEn:  string
  titleAr:  string
  descEn:   string
  icon:     LucideIcon
  tint:     string
  superAdminOnly?: boolean    // entire group hidden from non-SUPER_ADMIN
  cards:    AdminCard[]
}

const A: AdminRole = 'HR_ADMIN'
const D: AdminRole = 'HR_DIRECTOR'
const S: AdminRole = 'SUPER_ADMIN'
const P: AdminRole = 'PAYROLL_ADMIN'
const F: AdminRole = 'FINANCE'

export const ADMIN_LANDING: AdminGroup[] = [
  {
    id: 'access', titleEn: 'Users & Access', titleAr: 'المستخدمون والوصول',
    descEn: 'Account and feature permissions.', icon: KeyRound, tint: 'var(--brand-active)',
    cards: [
      { id: 'permissions',         titleEn: 'Role Permissions',  titleAr: 'الصلاحيات',        descEn: 'Role-based access control',     route: '/settings/permissions',       roles: [S] },
      { id: 'feature-permissions', titleEn: 'Feature Permissions', titleAr: 'صلاحيات الميزات', descEn: 'Module-level RBAC toggles',     route: '/access/feature-permissions', roles: [S] },
    ],
  },
  {
    id: 'branding', titleEn: 'Branding & Appearance', titleAr: 'الهوية والمظهر',
    descEn: 'Company identity and display settings.', icon: UserCog, tint: 'var(--brand-active)',
    cards: [
      { id: 'branding',            titleEn: 'Company Branding',     titleAr: 'الهوية البصرية',   descEn: 'Company name and logo',     route: '/settings/branding',          roles: [S] },
      { id: 'appearance',       titleEn: 'Appearance',         titleAr: 'المظهر',         descEn: 'Theme & display defaults',   route: '/settings/appearance',        roles: [D, S] },
    ],
  },
  {
    id: 'communications', titleEn: 'Communications', titleAr: 'الاتصالات',
    descEn: 'Message delivery and notifications.', icon: ServerCog, tint: 'var(--brand-active)',
    cards: [
      { id: 'communication', titleEn: 'Communication Settings', titleAr: 'إعدادات الاتصالات', descEn: 'Email delivery and message templates', route: '/settings/communication', roles: [A, D, S] },
      { id: 'notifications',titleEn: 'Notifications',      titleAr: 'الإشعارات',      descEn: 'Email & in-app alerts',     route: '/settings/notifications',roles: [D, S] },
    ],
  },
  {
    id: 'hr-policies', titleEn: 'HR Policies & Compliance', titleAr: 'سياسات الموارد البشرية والامتثال',
    descEn: 'Policies, compliance, employee numbering and insurance.', icon: ShieldCheck, tint: 'var(--brand-active)',
    cards: [
      { id: 'policy-library', titleEn: 'Policy Library',    titleAr: 'مكتبة السياسات', descEn: 'Active HR policies',       route: '/settings/policy',     roles: [D, S] },
      { id: 'compliance',     titleEn: 'Compliance Rules', titleAr: 'قواعد الامتثال', descEn: 'UAE Labour Law rule set', route: '/settings/compliance', roles: [A, D, S], countKey: 'compliance' },
      { id: 'employee-numbers', titleEn: 'Employee Numbering', titleAr: 'ترقيم الموظفين', descEn: 'Auto K-00001 series',        route: '/settings/employee-numbers',  roles: [A, D, S] },
      { id: 'insurance-plans',  titleEn: 'Insurance Plans',  titleAr: 'خطط التأمين',   descEn: 'Plans & coverage tiers',  route: '/settings/insurance-plans',  roles: [A, D, S] },
      { id: 'insurance-policy', titleEn: 'Insurance Policy', titleAr: 'وثيقة التأمين',  descEn: 'Insurer details & renewal', route: '/settings/insurance-policy', roles: [A, D, S] },
    ],
  },
  {
    id: 'documents', titleEn: 'Forms & Documents', titleAr: 'النماذج والمستندات',
    descEn: 'Letter templates, form layouts and profile fields.', icon: UserCog, tint: 'var(--brand-active)',
    cards: [
      { id: 'doc-branding',     titleEn: 'Document Branding',  titleAr: 'تصميم المستندات', descEn: 'Letterhead & footers',      route: '/settings/document-branding', roles: [A, S] },
      { id: 'letter-templates', titleEn: 'Letter Templates',   titleAr: 'قوالب الخطابات', descEn: 'HR letter generator',        route: '/settings/letter-templates',  roles: [A, D, S] },
      { id: 'form-layout',      titleEn: 'Form Layout',        titleAr: 'تخطيط النماذج',  descEn: 'PDF & web form layouts',     route: '/settings/form-layout',       roles: [D, S] },
      { id: 'custom-fields',    titleEn: 'Custom Fields',      titleAr: 'الحقول المخصصة', descEn: 'Employee profile fields',    route: '/settings/custom-fields',     roles: [D, S] },
    ],
  },
  {
    id: 'system', titleEn: 'System Settings', titleAr: 'إعدادات النظام',
    descEn: 'Currency, assistant and platform settings.', icon: ServerCog, tint: 'var(--brand-active)',
    cards: [
      { id: 'currency',       titleEn: 'Company Currency', titleAr: 'عملة الشركة',   descEn: 'Multi-currency support',        route: '/settings/currency-setup',   roles: [A, D, S] },
      { id: 'ai-agent',            titleEn: 'ARIA Configuration',     titleAr: 'وكيل الذكاء (آريا)', descEn: 'Model, behaviour, branding, API', route: '/settings/ai-agent',       roles: [S] },
      { id: 'integrations',        titleEn: 'Integrations',        titleAr: 'التكاملات',        descEn: 'Connected systems',            route: '/settings/integrations',      roles: [S], badge: 'SOON' },
      { id: 'api-webhooks',        titleEn: 'API & Webhooks',      titleAr: 'واجهة برمجية',     descEn: 'Tokens & rate limits',         route: '/settings/api-webhooks',      roles: [S], badge: 'SOON' },
    ],
  },
  {
    id: 'related-org', titleEn: 'Organization Setup', titleAr: 'إعداد المؤسسة',
    descEn: 'Company structure and job setup.', icon: Building2, tint: 'var(--brand-active)',
    cards: [
      { id: 'setup-center', titleEn: 'Setup Center', titleAr: 'مركز الإعداد', descEn: 'Preview country and employer setup', route: '/settings/setup', roles: [A, D, S] },
      { id: 'open-org', titleEn: 'Open Organization', titleAr: 'فتح المؤسسة', descEn: 'Legal entities, business units, departments, positions, grades, jobs, locations and projects.', route: '/master-data', roles: [A, D, S] },
    ],
  },
  {
    id: 'related-leave', titleEn: 'Leave & Time Setup', titleAr: 'إعداد الإجازات والدوام',
    descEn: 'Leave rules, absence types and backdate policy.', icon: CalendarClock, tint: 'var(--brand-active)',
    cards: [
      { id: 'leave-rules',     titleEn: 'Leave Rules',       titleAr: 'قواعد الإجازة',   descEn: 'Accrual, carry-over and cap rules', route: '/settings/leave-rules',          roles: [A, D, S], countKey: 'leaveRules' },
      { id: 'absence-types',   titleEn: 'Absence Types',     titleAr: 'أنواع الغياب',     descEn: 'Leave categories & document rules', route: '/settings/absence-types',        roles: [A, D, S], countKey: 'absenceTypes' },
      { id: 'backdate-policy', titleEn: 'Backdate Policy',   titleAr: 'سياسة الإدخال بأثر رجعي', descEn: 'Per-entity backdating limits', route: '/absence/backdate-policy',     roles: [A, D, S] },
    ],
  },
  {
    id: 'related-workflows', titleEn: 'Workflow Settings', titleAr: 'إعدادات سير العمل',
    descEn: 'Approval templates and delegation settings.', icon: KeyRound, tint: 'var(--brand-active)',
    cards: [
      { id: 'workflows',    titleEn: 'Approval Workflows', titleAr: 'سير الموافقات', descEn: 'HR approval templates',      route: '/settings/workflows',    roles: [D, S] },
      { id: 'delegations',  titleEn: 'Approval Delegation',        titleAr: 'التفويضات',     descEn: 'Approval delegation rules',  route: '/settings/delegations',  roles: [A, D, S] },
    ],
  },
  {
    id: 'payroll', titleEn: 'Payroll', titleAr: 'الرواتب',
    descEn: 'Payroll configuration, processing and exports.', icon: Banknote, tint: 'var(--brand-active)',
    cards: [
      { id: 'pay-components', titleEn: 'Payroll Definitions', titleAr: 'تعريفات الرواتب', descEn: 'Base · allowances · deductions', route: '/payroll/definitions',       roles: [D, S, P, F] },
      { id: 'salary-elements',titleEn: 'Salary Elements', titleAr: 'عناصر الراتب',  descEn: 'Earning & deduction elements',  route: '/payroll/salary-elements',   roles: [D, S, P, F] },
      { id: 'payroll-runs',   titleEn: 'Payroll Runs',    titleAr: 'دورات الرواتب', descEn: 'Run schedule & cut-off',        route: '/payroll/runs',              roles: [D, S, P, F] },
      { id: 'wps',            titleEn: 'WPS File',        titleAr: 'ملف حماية الأجور', descEn: 'UAE WPS / SIF export',        route: '/payroll/wps',               roles: [D, S, P, F] },
    ],
  },
]

/**
 * Resolve the groups + cards visible to a given role. A group is shown only when
 * it has at least one visible card and the SUPER_ADMIN-only gate passes.
 */
export function visibleAdminGroups(role: string): AdminGroup[] {
  const isSuper = role === 'SUPER_ADMIN'
  return ADMIN_LANDING
    .filter(g => !g.superAdminOnly || isSuper)
    .map(g => ({ ...g, cards: g.cards.filter(c => c.roles.includes(role as AdminRole)) }))
    .filter(g => g.cards.length > 0)
}
