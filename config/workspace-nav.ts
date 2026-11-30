/**
 * Workspace navigation — Phase 1 redesign (README §2 IA).
 *
 * 11 task-oriented workspaces that replace the flat grouped AdminSidebar.
 * Every existing route is preserved exactly; only the visual home changes.
 * Routes marked `comingSoon: true` have no current URL — the backend module
 * exists but no page has been built yet (Payroll).
 *
 * Consumed by: WorkspaceRail, WorkspaceSecondaryNav
 *
 * ⚠️ REGRESSION GUARD — TWO NAV FILES MUST STAY IN SYNC:
 *   THIS FILE  → used by HR_ADMIN / HR_DIRECTOR / SUPER_ADMIN (WorkspaceSecondaryNav)
 *   admin-nav.ts → used by MANAGER role only (AdminSidebar)
 *
 * Adding a new MDM route? Add it to BOTH files or admin-only users will lose it here.
 */

import type { LucideIcon } from 'lucide-react'
import {
  Home,
  Users,
  Building2,
  CalendarDays,
  Banknote,
  GitBranch,
  FileText,
  BarChart3,
  Bot,
  ShieldCheck,
  Database,
  Upload,
  Network,
  Grid,
  ClipboardCheck,
  LogOut,
  Lock,
  CalendarCheck,
  CalendarClock,
  Clock,
  Building,
  Briefcase,
  Layers,
  MapPin,
  CalendarRange,
  Tag,
  Wrench,
  HeartPulse,
  Settings2,
  Boxes,
  FolderKanban,
  Mail,
} from 'lucide-react'

// ── Types ─────────────────────────────────────────────────────────────────────

export interface WorkspaceItem {
  id:          string
  labelEn:     string
  labelAr:     string
  icon?:       LucideIcon
  route:       string
  /** Prefix for active-state matching (overrides route when set) */
  match?:      string
  isNew?:      boolean
  comingSoon?: boolean
  /** SUPER_ADMIN-only item — hidden from HR_ADMIN & HR_DIRECTOR in the secondary nav. */
  superAdminOnly?: boolean
  /** Restrict visibility to these roles (in addition to SUPER_ADMIN, who always sees all). */
  allowedRoles?: string[]
}

export interface WorkspaceNavGroup {
  /** Optional section heading inside the secondary nav */
  label?:   string
  labelAr?: string
  items:    WorkspaceItem[]
}

export interface Workspace {
  id:             string
  labelEn:        string
  labelAr:        string
  icon:           LucideIcon
  /** Keyboard shortcut hint shown in expanded rail */
  shortcut?:      string
  /** Direct route for single-page workspaces (no secondary nav needed) */
  route?:         string
  match?:         string
  nav:            WorkspaceNavGroup[]
  superAdminOnly?: boolean
}

export type WorkspaceConfig = Workspace[]

// ── Helper — resolve active workspace from pathname ───────────────────────────

export function getActiveWorkspaceId(
  pathname: string,
  workspaces: WorkspaceConfig,
  role?: string,
): string | null {
  const visible = role === 'SUPER_ADMIN'
    ? workspaces
    : workspaces.filter(w => !w.superAdminOnly)

  let best: { id: string; length: number } | undefined
  function consider(id: string, prefix: string) {
    const matches = pathname === prefix || (prefix !== '/dashboard' && pathname.startsWith(prefix + '/'))
    if (matches && (!best || prefix.length > best.length)) best = { id, length: prefix.length }
  }
  for (const ws of visible) {
    if (ws.route) consider(ws.id, ws.match ?? ws.route)
    for (const { items } of ws.nav) {
      for (const item of items) {
        if (item.comingSoon) continue
        if (role !== 'SUPER_ADMIN' && (item.superAdminOnly || (item.allowedRoles && !item.allowedRoles.includes(role ?? '')))) continue
        consider(ws.id, item.match ?? item.route)
      }
    }
  }
  return best?.id ?? null
}

// ── Payroll workstream nav gate ───────────────────────────────────────────────
//
// COSMETIC nav-visibility mirror of the authoritative server-side payroll gate
// (lib/features/payroll-feature-gate.ts → PAYROLL_WORKSTREAM_ENABLED). This client
// mirror only controls whether the Payroll workspace appears in navigation; it can
// NEVER grant access. The real gate lives in payroll/layout.tsx + payroll server
// actions. Default: hidden (Payroll deferred from the Core HR-only release).
export function isPayrollNavEnabled(): boolean {
  return process.env.NEXT_PUBLIC_PAYROLL_WORKSTREAM_ENABLED === 'true'
}

/**
 * Role- AND feature-filtered workspace list for navigation surfaces.
 * Removes SUPER_ADMIN-only workspaces for non-super-admins, and removes the
 * Payroll workspace entirely unless the payroll workstream is enabled.
 */
export function getVisibleWorkspaces(role?: string): WorkspaceConfig {
  const base = role === 'SUPER_ADMIN'
    ? WORKSPACE_NAV
    : WORKSPACE_NAV.filter(w => !w.superAdminOnly)
  return isPayrollNavEnabled() ? base : base.filter(w => w.id !== 'payroll')
}

// ── 11 workspaces ─────────────────────────────────────────────────────────────

export const WORKSPACE_NAV: WorkspaceConfig = [
  // 1 — Overview
  {
    id:       'overview',
    labelEn:  'Overview',
    labelAr:  'نظرة عامة',
    icon:     Home,
    shortcut: '⌘1',
    nav: [
      {
        items: [
          { id: 'dashboard',  labelEn: 'Dashboard',  labelAr: 'لوحة التحكم', icon: Home,         route: '/dashboard' },
          { id: 'approvals',  labelEn: 'My Approvals',  labelAr: 'موافقاتي',   icon: ClipboardCheck, route: '/approvals', match: '/approvals' },
        ],
      },
    ],
  },

  // 2 — People
  {
    id:       'people',
    labelEn:  'People',
    labelAr:  'الأفراد',
    icon:     Users,
    shortcut: '⌘2',
    nav: [
      {
        label: 'Employee Records',
        labelAr: 'سجلات الموظفين',
        items: [
          { id: 'employees', labelEn: 'Employees',         labelAr: 'الموظفون',                icon: Users,   route: '/persons' },
          { id: 'directory', labelEn: 'Employee Directory',         labelAr: 'دليل الموظفين',                  icon: Grid,    route: '/directory' },
          { id: 'org-chart', labelEn: 'Reporting Lines',         labelAr: 'التسلسل الإداري',         icon: Network, route: '/org-chart' },
          { id: 'pending-changes',   labelEn: 'Scheduled Employee Changes', labelAr: 'تغييرات الموظفين المجدولة', icon: CalendarClock, route: '/pending-changes', isNew: true },
        ],
      },
      {
        label: 'Team',
        labelAr: 'الفريق',
        items: [
          { id: 'my-team',   labelEn: 'My Team',           labelAr: 'فريقي',                   icon: Users,   route: '/my-team',  match: '/my-team' },
        ],
      },
      {
        label: 'Employee Lifecycle',
        labelAr: 'دورة حياة الموظف',
        items: [
          { id: 'probation',     labelEn: 'Probation',     labelAr: 'فترة التجربة',        icon: ClipboardCheck, route: '/admin/probation',     match: '/admin/probation' },
          { id: 'exit',          labelEn: 'Exit Clearance', labelAr: 'إجراءات المغادرة',    icon: LogOut,         route: '/admin/exit-clearance', match: '/admin/exit-clearance' },
        ],
      },
      {
        label: 'Import',
        labelAr: 'الاستيراد',
        items: [
          { id: 'import',    labelEn: 'Import Employees',  labelAr: 'استيراد الموظفين',        icon: Upload,  route: '/persons/import', match: '/persons/import', isNew: true },
        ],
      },
    ],
  },

  // 3 — Organization (= Master Data)
  {
    id:       'org',
    labelEn:  'Organization',
    labelAr:  'المنظمة',
    icon:     Building2,
    shortcut: '⌘3',
    nav: [
      {
        label: 'Company Structure',
        labelAr: 'هيكل الشركة',
        items: [
          { id: 'legal-entities',  labelEn: 'Legal Entities',  labelAr: 'الكيانات القانونية', icon: Building2, route: '/master-data/legal-entities' },
          { id: 'business-units', labelEn: 'Business Units', labelAr: 'وحدات العمل',        icon: Boxes,     route: '/master-data/business-units' },
          { id: 'departments',    labelEn: 'Departments',    labelAr: 'الأقسام',             icon: Building,  route: '/master-data/departments' },
          { id: 'locations',        labelEn: 'Locations',         labelAr: 'المواقع',                      icon: MapPin,       route: '/master-data/locations' },
        ],
      },
      {
        label: 'Jobs & Positions',
        labelAr: 'الوظائف والمناصب',
        items: [
          { id: 'jobs',        labelEn: 'Jobs',        labelAr: 'الأدوار الوظيفية', icon: Wrench, route: '/master-data/jobs' },
          { id: 'positions',      labelEn: 'Positions',      labelAr: 'المناصب',            icon: Briefcase, route: '/master-data/positions' },
          { id: 'grades',         labelEn: 'Grades',         labelAr: 'الدرجات',            icon: Layers,    route: '/master-data/grades' },
        ],
      },
      {
        items: [
          { id: 'projects', labelEn: 'Projects', labelAr: 'المشاريع', icon: FolderKanban, route: '/master-data/projects' },
        ],
      },
    ],
  },

  // 4 — Leave & Time
  {
    id:       'leave',
    labelEn:  'Leave & Time',
    labelAr:  'الإجازات والدوام',
    icon:     CalendarDays,
    shortcut: '⌘4',
    nav: [
      {
        label: 'Leave',
        labelAr: 'الإجازات',
        items: [
          { id: 'leave-requests', labelEn: 'Leave Requests', labelAr: 'طلبات الإجازة',    icon: CalendarDays,  route: '/absence',          match: '/absence' },
          { id: 'leave-balances', labelEn: 'Leave Balances', labelAr: 'أرصدة الإجازات',   icon: BarChart3,     route: '/absence/balances' },
          { id: 'leave-calendar', labelEn: 'Leave Calendar', labelAr: 'تقويم الإجازات',   icon: CalendarCheck, route: '/absence/calendar' },
        ],
      },
      {
        label: 'Time',
        labelAr: 'الدوام',
        items: [
          { id: 'timesheets',      labelEn: 'Timesheets',      labelAr: 'جداول الدوام',          icon: Clock, route: '/timesheets',      match: '/timesheets' },
          { id: 'team-timesheets', labelEn: 'Team Timesheets', labelAr: 'جداول دوام الفريق',     icon: Clock, route: '/timesheets/team',  match: '/timesheets/team' },
        ],
      },
      {
        label: 'Setup',
        labelAr: 'الإعداد',
        items: [
          { id: 'work-schedules',   labelEn: 'Work Schedules',    labelAr: 'جداول العمل',                  icon: CalendarRange, route: '/master-data/work-schedules' },
          { id: 'holiday-calendars',labelEn: 'Holiday Calendars', labelAr: 'تقويمات الإجازات الرسمية',    icon: CalendarDays, route: '/master-data/holiday-calendars' },
          { id: 'leave-types', labelEn: 'Leave Types', labelAr: 'أنواع الإجازات',   icon: Tag,    route: '/master-data/leave-types' },
          { id: 'leave-rules', labelEn: 'Leave Rules', labelAr: 'قواعد الإجازة', route: '/settings/leave-rules' },
        ],
      },
    ],
  },

  // 5 — Payroll (existing pages; visible only when the workstream is enabled)
  {
    id:       'payroll',
    labelEn:  'Payroll',
    labelAr:  'الرواتب',
    icon:     Banknote,
    shortcut: '⌘5',
    nav: [
      {
        label: 'Processing',
        labelAr: 'المعالجة',
        items: [
          { id: 'payroll-runs',    labelEn: 'Payroll Runs',   labelAr: 'دورات الرواتب',     icon: Banknote,  route: '/payroll/runs' },
          { id: 'bank-files',      labelEn: 'Bank Files',     labelAr: 'ملفات البنك',       icon: FileText,  route: '/payroll/wps' },
        ],
      },
      {
        label: 'Setup',
        labelAr: 'الإعداد',
        items: [
          { id: 'pay-components',  labelEn: 'Pay Components', labelAr: 'مكونات الراتب',     icon: Layers,    route: '/payroll/salary-elements' },
          { id: 'payroll-definitions', labelEn: 'Payroll Definitions', labelAr: 'تعريفات الرواتب', icon: Banknote, route: '/payroll/definitions' },
          { id: 'tax-tables', labelEn: 'Tax Tables', labelAr: 'جداول الضرائب',   icon: FileText, route: '/payroll/tax',        comingSoon: true },
          { id: 'benefits',   labelEn: 'Benefits',   labelAr: 'الفوائد',          icon: HeartPulse, route: '/payroll/benefits', comingSoon: true },
        ],
      },
      {
        label: 'Reporting',
        labelAr: 'التقارير',
        items: [
          { id: 'payroll-reports', labelEn: 'Payroll Reports', labelAr: 'تقارير الرواتب', icon: FileText, route: '/payroll/reports' },
        ],
      },
    ],
  },

  // 6 — Workflows
  {
    id:       'workflows',
    labelEn:  'Workflows',
    labelAr:  'سير العمل',
    icon:     GitBranch,
    shortcut: '⌘6',
    nav: [
      {
        label: 'Monitoring',
        labelAr: 'المتابعة',
        items: [
          { id: 'workflow-runs',   labelEn: 'Workflow Runs',   labelAr: 'تشغيلات سير العمل', icon: ClipboardCheck, route: '/workflows',                            match: '/workflows' },
          { id: 'workflow-operations', labelEn: 'Workflow Operations', labelAr: 'عمليات سير العمل', icon: BarChart3, route: '/approvals/operations', match: '/approvals/operations', allowedRoles: ['HR_ADMIN', 'HR_DIRECTOR', 'SUPER_ADMIN'], isNew: true },
        ],
      },
      {
        label: 'Setup',
        labelAr: 'الإعداد',
        items: [
          { id: 'workflow-builder',labelEn: 'Workflow Builder', labelAr: 'منشئ سير العمل',   icon: Settings2,      route: '/configuration/workflows',              match: '/configuration/workflows' },
          { id: 'approval-groups', labelEn: 'Approval Groups', labelAr: 'مجموعات الموافقة', icon: Users,          route: '/configuration/workflows/groups',        match: '/configuration/workflows/groups' },
          { id: 'delegations',     labelEn: 'Approval Delegation',     labelAr: 'تفويض الموافقات',         icon: GitBranch,      route: '/configuration/workflows/delegations',   match: '/configuration/workflows/delegations' },
        ],
      },
    ],
  },

  // 7 — Documents
  {
    id:       'documents',
    labelEn:  'Employee Letters',
    labelAr: 'خطابات الموظفين',
    icon:     FileText,
    shortcut: '⌘7',
    nav: [
      {
        items: [
          { id: 'employee-letters', labelEn: 'Employee Letters', labelAr: 'خطابات الموظفين', icon: FileText, route: '/employee-letters', match: '/employee-letters', isNew: true },
        ],
      },
    ],
  },

  // 8 — Reports
  {
    id:       'reports',
    labelEn:  'Reports',
    labelAr:  'التقارير',
    icon:     BarChart3,
    shortcut: '⌘8',
    nav: [
      {
        items: [
          { id: 'all-reports',       labelEn: 'Report Library',       labelAr: 'مكتبة التقارير',   icon: BarChart3,  route: '/reports' },
        ],
      },
      {
        label: 'Employee Records',
        labelAr: 'سجلات الموظفين',
        items: [
          { id: 'employee-history',  labelEn: 'Employee History',  labelAr: 'سجل الموظف',       icon: Clock,      route: '/reports/employee-history' },
        ],
      },
      {
        label: 'Workforce Changes',
        labelAr: 'تغيرات القوى العاملة',
        items: [
          { id: 'employee-movement', labelEn: 'Employee Movement', labelAr: 'حركة الموظفين',    icon: BarChart3,  route: '/reports/employee-movement' },
        ],
      },
      {
        label: 'Benefits',
        labelAr: 'المزايا',
        items: [
          { id: 'insurance-reports', labelEn: 'Insurance Reports', labelAr: 'تقارير التأمين', icon: HeartPulse, route: '/reports/insurance' },
        ],
      },
    ],
  },

  // 9 — AI Assistant (ARIA)
  {
    id:       'ai',
    labelEn:  'Ask ARIA',
    labelAr: 'اسأل آريا',
    icon:     Bot,
    shortcut: '⌘9',
    nav: [
      {
        items: [
          { id: 'aria', labelEn: 'Ask ARIA', labelAr: 'اسأل آريا', icon: Bot, route: '/aria', match: '/aria', isNew: true },
        ],
      },
    ],
  },

  // 10 — Administration
  {
    id:       'admin',
    labelEn:  'Administration',
    labelAr:  'الإدارة',
    icon:     ShieldCheck,
    shortcut: '⌘0',
    nav: [
      {
        items: [
          { id: 'settings',             labelEn: 'Administration Overview',             labelAr: 'نظرة عامة على الإدارة',          icon: Settings2,  route: '/settings',                  match: '/settings' },
        ],
      },
      {
        label: 'Users & Access',
        labelAr: 'المستخدمون والوصول',
        items: [
          { id: 'users-roles', labelEn: 'Users & Roles', labelAr: 'المستخدمون والصلاحيات', icon: ShieldCheck, route: '/users' },
          { id: 'role-permissions', labelEn: 'Role Permissions', labelAr: 'صلاحيات الأدوار', route: '/settings/permissions', superAdminOnly: true },
          { id: 'feature-permissions',  labelEn: 'Feature Permissions',  labelAr: 'صلاحيات الميزات',   icon: Lock,       route: '/access/feature-permissions', isNew: true, superAdminOnly: true },
        ],
      },
      {
        label: 'Branding & Appearance',
        labelAr: 'الهوية والمظهر',
        items: [
          { id: 'company-branding', labelEn: 'Company Branding', labelAr: 'هوية الشركة', icon: Settings2, route: '/settings/branding', superAdminOnly: true },
        ],
      },
      {
        label: 'Communications',
        labelAr: 'الاتصالات',
        items: [
          { id: 'communication',        labelEn: 'Communication Settings', labelAr: 'إعدادات الاتصالات', icon: Mail,      route: '/settings/communication',    match: '/settings/communication', isNew: true },
        ],
      },
    ],
  },

  // 11 — Enterprise Data Hub (SUPER_ADMIN only)
  {
    id:             'dataops',
    labelEn:        'Data Tools',
    labelAr:        'أدوات البيانات',
    icon:           Database,
    superAdminOnly: true,
    nav: [
      {
        items: [
          { id: 'console', labelEn: 'Data Explorer', labelAr: 'مستكشف البيانات', icon: Database, route: '/admin/dataops', match: '/admin/dataops', isNew: true },
          { id: 'migration-link', labelEn: 'Data Migration', labelAr: 'ترحيل البيانات', icon: Upload, route: '/admin/migration' },
        ],
      },
    ],
  },

]
