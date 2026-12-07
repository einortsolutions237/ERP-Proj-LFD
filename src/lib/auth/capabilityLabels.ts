import type { Capability } from './permissions'

// Display-only metadata for the Roles & Permissions page — never used for
// any access decision. Hand-written per capability (52 of them) rather than
// derived mechanically from the dotted key, since a generic "humanize this
// string" formula produces awkward or misleading English for several real
// entries (`hr.attendance.self`, `messaging.access`, `admin.roleOverrides.manage`)
// and this is a user-facing admin page where clarity matters more than DRY-ness.
// Display order for module sections in the role detail panel.
export const CAPABILITY_MODULE_ORDER = [
  'clinical',
  'pos',
  'crm',
  'inventory',
  'hr',
  'accounting',
  'payroll',
  'reports',
  'seminars',
  'messaging',
  'admin',
  'dashboard',
] as const

export type CapabilityModule = (typeof CAPABILITY_MODULE_ORDER)[number]

export interface CapabilityInfo {
  module: CapabilityModule
  label: string
  description: string
}

export const CAPABILITY_MODULE_LABELS: Record<CapabilityModule, string> = {
  clinical: 'Clinical',
  pos: 'POS',
  crm: 'CRM',
  inventory: 'Inventory',
  hr: 'HR',
  accounting: 'Accounting',
  payroll: 'Payroll',
  reports: 'Reports',
  seminars: 'Seminars',
  messaging: 'Messaging',
  admin: 'Admin',
  dashboard: 'Dashboard',
}

export const CAPABILITY_INFO: Record<Capability, CapabilityInfo> = {
  // ---- Accounting ----
  'accounting.expense.create': { module: 'accounting', label: 'Record expenses', description: 'Log a new business expense.' },
  'accounting.expense.view': { module: 'accounting', label: 'View expenses', description: 'See recorded expenses.' },
  'accounting.pnl.view': { module: 'accounting', label: 'View P&L report', description: 'See the profit & loss report.' },

  // ---- Admin ----
  'admin.auditLog.view': { module: 'admin', label: 'View audit log', description: 'See the immutable log of logins, edits, and deletions.' },
  'admin.branches.manage': { module: 'admin', label: 'Manage branches', description: 'Add or edit company branches/locations.' },
  'admin.departments.manage': { module: 'admin', label: 'Manage departments', description: 'Add or edit staff departments.' },
  'admin.roleOverrides.manage': {
    module: 'admin',
    label: 'Manage role overrides',
    description: 'Change which capabilities a role holds, on this page. Only super_admin can hold this.',
  },
  'admin.roles.assign': { module: 'admin', label: 'Assign staff roles', description: "Change a staff member's role." },
  'admin.roles.view': { module: 'admin', label: 'View roles & permissions', description: 'See this page.' },
  'admin.settings.manage': { module: 'admin', label: 'Manage settings', description: 'Change app-wide settings.' },
  'admin.staff.create': { module: 'admin', label: 'Create staff', description: 'Add a new staff account.' },
  'admin.staff.delete': { module: 'admin', label: 'Delete staff', description: 'Remove a staff account.' },
  'admin.staff.edit': { module: 'admin', label: 'Edit staff', description: "Edit a staff member's profile or status." },
  'admin.staff.view': { module: 'admin', label: 'View staff', description: 'See staff records.' },

  // ---- Clinical ----
  'clinical.appointments.manage': { module: 'clinical', label: 'Manage appointments', description: 'Book, view, or change the appointment schedule.' },
  'clinical.intake.record': { module: 'clinical', label: 'Record patient intake', description: 'Enter patient vitals and intake questionnaire answers.' },
  'clinical.intake.view': { module: 'clinical', label: 'View patient intake', description: 'See recorded vitals and intake answers.' },
  'clinical.lab.order': { module: 'clinical', label: 'Order lab tests', description: 'Request a lab test for a patient.' },
  'clinical.lab.results.enter': { module: 'clinical', label: 'Enter lab results', description: "Upload or enter a completed lab test's results." },
  'clinical.lab.view': { module: 'clinical', label: 'View lab results', description: 'See lab orders and results.' },
  'clinical.questionnaire.manage': { module: 'clinical', label: 'Manage intake questionnaire', description: 'Edit the shared intake question template.' },
  'clinical.record.create': { module: 'clinical', label: 'Create clinical records', description: 'Write a diagnosis or treatment record for a patient.' },
  'clinical.record.view': { module: 'clinical', label: 'View clinical records', description: "See a patient's diagnosis and treatment history." },
  'clinical.record.createOnBehalf': {
    module: 'clinical',
    label: 'Record a treatment on a doctor\'s behalf',
    description: "Enter a diagnosis/treatment a doctor dictated, attributed to that doctor (not the person entering it).",
  },
  'clinical.treatmentPayment.record': { module: 'clinical', label: 'Record treatment payments', description: 'Record an installment payment on a treatment plan.' },
  'clinical.treatmentPlan.manage': { module: 'clinical', label: 'Manage treatment plans', description: 'Create a treatment plan or edit its total cost.' },
  'clinical.treatmentPlan.view': { module: 'clinical', label: 'View treatment plans', description: "See a patient's treatment plan and payment history." },

  // ---- CRM ----
  'crm.customer.create': { module: 'crm', label: 'Create customers', description: 'Add a new customer record.' },
  'crm.customer.manage': { module: 'crm', label: 'Edit customers', description: 'Edit or delete a customer record.' },
  'crm.customer.view': { module: 'crm', label: 'View customer history', description: "See a customer's purchase and payment history." },

  // ---- Dashboard ----
  'dashboard.activity.view': { module: 'dashboard', label: 'View dashboard activity', description: "See the dashboard's recent-activity feed." },

  // ---- HR ----
  'hr.attendance.self': { module: 'hr', label: 'Clock in/out', description: 'Check in and out of your own shift.' },
  'hr.attendance.view': { module: 'hr', label: 'View attendance', description: 'See staff attendance records.' },
  'hr.leave.approve': { module: 'hr', label: 'Approve leave requests', description: 'Approve or reject a staff leave request.' },
  'hr.leave.request': { module: 'hr', label: 'Request leave', description: 'Submit a leave request.' },

  // ---- Inventory ----
  'inventory.catalog.manage': { module: 'inventory', label: 'Manage products & services', description: 'Add or edit product and service catalog entries.' },
  'inventory.stock.adjust': { module: 'inventory', label: 'Adjust stock', description: 'Record a stock restock or correction.' },
  'inventory.stock.transfer': { module: 'inventory', label: 'Transfer stock', description: 'Move stock between branches.' },
  'inventory.stock.view': { module: 'inventory', label: 'View stock', description: 'See stock levels on hand.' },
  'inventory.suppliers.manage': { module: 'inventory', label: 'Manage suppliers', description: 'Add or edit supplier records.' },

  // ---- Messaging ----
  'messaging.access': { module: 'messaging', label: 'Use messaging', description: 'Send and receive staff messages.' },

  // ---- Payroll ----
  'payroll.record.create': { module: 'payroll', label: 'Record payroll', description: "Record a staff member's payroll entry." },
  'payroll.record.view': { module: 'payroll', label: 'View payroll', description: 'See payroll records.' },

  // ---- POS ----
  'pos.delivery.fulfill': { module: 'pos', label: 'Fulfill backorders', description: 'Mark a pending (backordered) delivery as fulfilled.' },
  'pos.sale.create': { module: 'pos', label: 'Create sales', description: 'Ring up a sale at checkout.' },
  'pos.sale.view': { module: 'pos', label: 'View sales', description: 'See the sales log and receipts.' },
  'pos.sale.void': { module: 'pos', label: 'Void sales', description: 'Cancel/void a completed sale.' },

  // ---- Reports ----
  'reports.inventory.view': { module: 'reports', label: 'View inventory report', description: 'See the stock/inventory report.' },
  'reports.sales.view': { module: 'reports', label: 'View sales report', description: 'See the sales revenue report.' },
  'reports.treatmentIncome.view': { module: 'reports', label: 'View treatment income report', description: 'See the treatment-payments income report.' },

  // ---- Seminars ----
  'seminars.attendance.record': { module: 'seminars', label: 'Record seminar attendance', description: 'Check patients into a seminar.' },
  'seminars.attendance.view': { module: 'seminars', label: 'View seminar attendance', description: 'See who attended a seminar.' },
  'seminars.manage': { module: 'seminars', label: 'Manage seminars', description: 'Create or edit seminar events.' },
}
