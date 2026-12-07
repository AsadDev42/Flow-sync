import type { BillingInvoice, BillingPlan, Subscription as BillingSubscription } from './billing';

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export interface Database {
  public: {
    Tables: {
      profiles: { Row: Profile; Insert: Partial<Profile>; Update: Partial<Profile>; Relationships: [] };
      organizations: { Row: Organization; Insert: Partial<Organization>; Update: Partial<Organization>; Relationships: [] };
      organization_members: { Row: OrganizationMember; Insert: Partial<OrganizationMember>; Update: Partial<OrganizationMember>; Relationships: [] };
      workspaces: { Row: WorkspaceRow; Insert: Partial<WorkspaceRow>; Update: Partial<WorkspaceRow>; Relationships: [] };
      workspace_members: { Row: WorkspaceMember; Insert: Partial<WorkspaceMember>; Update: Partial<WorkspaceMember>; Relationships: [] };
      workspace_settings: { Row: WorkspaceSettings; Insert: Partial<WorkspaceSettings>; Update: Partial<WorkspaceSettings>; Relationships: [] };
      projects: { Row: Project; Insert: Partial<Project>; Update: Partial<Project>; Relationships: [] };
      project_members: { Row: ProjectMember; Insert: Partial<ProjectMember>; Update: Partial<ProjectMember>; Relationships: [] };
      tasks: { Row: Task; Insert: Partial<Task>; Update: Partial<Task>; Relationships: [] };
      kanban_columns: { Row: KanbanColumn; Insert: Partial<KanbanColumn>; Update: Partial<KanbanColumn>; Relationships: [] };
      subtasks: { Row: Subtask; Insert: Partial<Subtask>; Update: Partial<Subtask>; Relationships: [] };
      task_comments: { Row: TaskComment; Insert: Partial<TaskComment>; Update: Partial<TaskComment>; Relationships: [] };
      task_attachments: { Row: TaskAttachment; Insert: Partial<TaskAttachment>; Update: Partial<TaskAttachment>; Relationships: [] };
      channels: { Row: Channel; Insert: Partial<Channel>; Update: Partial<Channel>; Relationships: [] };
      channel_members: { Row: ChannelMember; Insert: Partial<ChannelMember>; Update: Partial<ChannelMember>; Relationships: [] };
      messages: { Row: Message; Insert: Partial<Message>; Update: Partial<Message>; Relationships: [] };
      message_reactions: { Row: MessageReaction; Insert: Partial<MessageReaction>; Update: Partial<MessageReaction>; Relationships: [] };
      folders: { Row: Folder; Insert: Partial<Folder>; Update: Partial<Folder>; Relationships: [] };
      files: { Row: FileRecord; Insert: Partial<FileRecord>; Update: Partial<FileRecord>; Relationships: [] };
      calendar_events: { Row: CalendarEvent; Insert: Partial<CalendarEvent>; Update: Partial<CalendarEvent>; Relationships: [] };
      reminders: { Row: Reminder; Insert: Partial<Reminder>; Update: Partial<Reminder>; Relationships: [] };
      reminder_schedules: { Row: ReminderSchedule; Insert: Partial<ReminderSchedule>; Update: Partial<ReminderSchedule>; Relationships: [] };
      calendar_event_participants: { Row: CalendarEventParticipant; Insert: Partial<CalendarEventParticipant>; Update: Partial<CalendarEventParticipant>; Relationships: [] };
      notifications: { Row: Notification; Insert: Partial<Notification>; Update: Partial<Notification>; Relationships: [] };
      activity_logs: { Row: ActivityLog; Insert: Partial<ActivityLog>; Update: Partial<ActivityLog>; Relationships: [] };
      ai_conversations: { Row: AIConversation; Insert: Partial<AIConversation>; Update: Partial<AIConversation>; Relationships: [] };
      ai_messages: { Row: AIMessage; Insert: Partial<AIMessage>; Update: Partial<AIMessage>; Relationships: [] };
      screen_recordings: { Row: ScreenRecording; Insert: Partial<ScreenRecording>; Update: Partial<ScreenRecording>; Relationships: [] };
      sop_documents: { Row: SopDocument; Insert: Partial<SopDocument>; Update: Partial<SopDocument>; Relationships: [] };
      time_entries: { Row: TimeEntry; Insert: Partial<TimeEntry>; Update: Partial<TimeEntry>; Relationships: [] };
      daily_logs: { Row: DailyLog; Insert: Partial<DailyLog>; Update: Partial<DailyLog>; Relationships: [] };
      leave_types: { Row: LeaveType; Insert: Partial<LeaveType>; Update: Partial<LeaveType>; Relationships: [] };
      leave_requests: { Row: LeaveRequest; Insert: Partial<LeaveRequest>; Update: Partial<LeaveRequest>; Relationships: [] };
      leave_balances: { Row: LeaveBalance; Insert: Partial<LeaveBalance>; Update: Partial<LeaveBalance>; Relationships: [] };
      pay_profiles: { Row: PayProfile; Insert: Partial<PayProfile>; Update: Partial<PayProfile>; Relationships: [] };
      salary_components: { Row: SalaryComponent; Insert: Partial<SalaryComponent>; Update: Partial<SalaryComponent>; Relationships: [] };
      payroll_runs: { Row: PayrollRun; Insert: Partial<PayrollRun>; Update: Partial<PayrollRun>; Relationships: [] };
      payroll_items: { Row: PayrollItem; Insert: Partial<PayrollItem>; Update: Partial<PayrollItem>; Relationships: [] };
      payslips: { Row: Payslip; Insert: Partial<Payslip>; Update: Partial<Payslip>; Relationships: [] };
      advances: { Row: Advance; Insert: Partial<Advance>; Update: Partial<Advance>; Relationships: [] };
      integrations: { Row: IntegrationRecord; Insert: Partial<IntegrationRecord>; Update: Partial<IntegrationRecord>; Relationships: [] };
      api_keys: { Row: ApiKeyRecord; Insert: Partial<ApiKeyRecord>; Update: Partial<ApiKeyRecord>; Relationships: [] };
      billing_plans: { Row: BillingPlan; Insert: Partial<BillingPlan>; Update: Partial<BillingPlan>; Relationships: [] };
      subscriptions: { Row: BillingSubscription; Insert: Partial<BillingSubscription>; Update: Partial<BillingSubscription>; Relationships: [] };
      billing_invoices: { Row: BillingInvoice; Insert: Partial<BillingInvoice>; Update: Partial<BillingInvoice>; Relationships: [] };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

// ── Named entity interfaces for use in components ───────────────────────────

export interface Profile {
  id: string;
  email: string;
  name?: string;
  full_name?: string;
  avatar_url?: string;
  job_title?: string;
  phone?: string;
  bio?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Organization {
  id: string;
  name: string;
  slug?: string;
  logo_url?: string;
  industry?: string;
  size?: string;
  created_by?: string;
  created_at?: string;
}

export interface OrganizationMember {
  id: string;
  organization_id: string;
  profile_id: string;
  role: string;
  created_at?: string;
  profiles?: Profile;
}

export interface WorkspaceRow {
  id: string;
  organization_id: string;
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  is_private?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

export interface WorkspaceMember {
  id: string;
  workspace_id: string;
  user_id: string;
  role: string;
  status?: string;
  department?: string;
  /** Optional leave-approver link (Phase 4f): the member's manager, when set. */
  manager_id?: string | null;
  joined_at?: string;
  profiles?: Profile;
}

export interface WorkspaceSettings {
  id: string;
  workspace_id: string;
  settings: Record<string, any>;
  created_at?: string;
  updated_at?: string;
}

export interface Project {
  id: string;
  workspace_id: string;
  client_id?: string | null;
  name: string;
  description?: string;
  status?: string;
  priority?: string;
  start_date?: string;
  due_date?: string;
  created_by: string;
  is_archived?: boolean;
  created_at?: string;
  updated_at?: string;
  project_members?: ProjectMember[];
}

export interface ProjectMember {
  id: string;
  project_id: string;
  user_id: string;
  workspace_id?: string;
  role?: string;
  profiles?: Profile;
}

export interface Task {
  id: string;
  project_id: string;
  workspace_id?: string;
  column_id?: string;
  title: string;
  description?: string;
  status?: string;
  priority?: string;
  assignee_id?: string;
  created_by?: string;
  due_date?: string;
  start_date?: string;
  estimated_hours?: number;
  is_archived?: boolean;
  position?: number;
  tags?: string[];
  created_at?: string;
  updated_at?: string;
  profiles?: Profile;
  projects?: { name: string };
}

export interface KanbanColumn {
  id: string;
  project_id: string;
  workspace_id: string;
  name: string;
  status_key: string;
  position: number;
  color?: string;
  created_at?: string;
}

export interface TaskAttachment {
  id: string;
  task_id: string;
  workspace_id?: string;
  file_name: string;
  file_url?: string;
  storage_path?: string | null;
  file_size?: number;
  file_type?: string;
  uploaded_by?: string;
  created_at?: string;
}

export interface Subtask {
  id: string;
  task_id: string;
  workspace_id?: string;
  title: string;
  completed?: boolean;
  is_completed?: boolean;
  is_done?: boolean;
  position?: number;
  created_at?: string;
}

export interface TaskComment {
  id: string;
  task_id: string;
  user_id: string;
  content: string;
  created_at?: string;
  updated_at?: string;
  profiles?: Profile;
}

export interface Channel {
  id: string;
  workspace_id: string;
  name: string;
  description?: string;
  is_private?: boolean;
  is_direct?: boolean;
  is_archived?: boolean;
  created_by?: string;
  created_at?: string;
  channel_members?: ChannelMember[];
  messages?: Message[];
}

export interface ChannelMember {
  id: string;
  channel_id: string;
  user_id: string;

  joined_at?: string;
  profiles?: Profile;
}

export interface Message {
  id: string;
  channel_id: string;
  user_id: string;
  content?: string;
  message_type?: string;
  file_url?: string;
  file_name?: string;
  /** Storage path of the attachment (Phase 4d scheme, src/lib/storagePaths.ts). */
  file_path?: string | null;
  file_size?: number;
  mime_type?: string;
  parent_id?: string;
  is_pinned?: boolean;
  is_edited?: boolean;
  created_at?: string;
  updated_at?: string;
  profiles?: Profile;
  message_reactions?: MessageReaction[];
  parent?: Message;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at?: string;
  profiles?: Profile;
}

export interface Folder {
  id: string;
  workspace_id: string;
  parent_id?: string;
  name: string;
  created_by?: string;
  created_at?: string;
}

export interface FileRecord {
  id: string;
  workspace_id: string;
  /** Canonical fields (Phase 4d). */
  folder_id?: string | null;
  name: string;
  file_url?: string | null;
  storage_path?: string | null;
  size_bytes?: number;
  file_type?: string | null;
  duration_seconds?: number | null;
  /** Legacy aliases kept for pre-4d rows/pages. */
  url?: string;
  size?: number;
  mime_type?: string;
  uploaded_by?: string;
  created_at?: string;
  profiles?: Profile;
}

export interface CalendarEvent {
  id: string;
  workspace_id: string;
  title: string;
  description?: string;
  type?: string;
  status?: string;
  start_time: string;
  end_time?: string;
  timezone?: string;
  location?: string;
  meeting_link?: string;
  is_recurring?: boolean;
  recurrence?: Record<string, any>;
  reminder_offset?: string | null;
  created_by?: string;
  project_id?: string;
  channel_id?: string;
  created_at?: string;
  updated_at?: string;
  calendar_event_participants?: CalendarEventParticipant[];
}

export interface Reminder {
  id: string;
  workspace_id: string;
  user_id: string;
  title: string;
  description?: string;
  category?: string;
  due_date: string; // YYYY-MM-DD
  due_time?: string; // HH:MM:SS
  priority?: string;
  color?: string;
  notes?: string;
  project_id?: string;
  task_id?: string;
  client_id?: string;
  status: 'Upcoming' | 'Completed' | 'Snoozed';
  repeat_type: 'None' | 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';
  snoozed_until?: string | null;
  created_at?: string;
  updated_at?: string;
  schedules?: ReminderSchedule[];
}

export interface ReminderSchedule {
  id: string;
  reminder_id: string;
  workspace_id?: string;
  user_id?: string;
  schedule_type: string;
  notify_at: string;
  is_notified: boolean;
  created_at?: string;
}

export interface CalendarEventParticipant {
  id: string;
  event_id: string;
  user_id: string;
  status?: string;
  profiles?: Profile;
}

export interface Notification {
  id: string;
  workspace_id?: string;
  user_id: string;
  title: string;
  content?: string;
  type?: string;
  link?: string;
  is_read?: boolean;
  created_at?: string;
}

export interface ActivityLog {
  id: string;
  workspace_id?: string;
  user_id?: string;
  action: string;
  entity_type?: string;
  entity_id?: string;
  details?: Record<string, any>;
  created_at?: string;
  profiles?: Profile;
}

export interface AIConversation {
  id: string;
  workspace_id?: string;
  user_id: string;
  title?: string;
  model?: string;
  is_pinned?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AIMessage {
  id: string;
  conversation_id: string;
  /** Denormalized conversation owner — firestore.rules scopes ai_messages by it. */
  user_id: string;
  role: string;
  content: string;
  created_at?: string;
}

export interface ScreenRecording {
  id: string;
  workspace_id: string;
  user_id?: string;
  name: string;
  url: string;
  storage_path?: string;
  /** The files-row created alongside this recording (Phase 4d), if any. */
  file_id?: string | null;
  duration?: number;
  size?: number;
  thumbnail_url?: string;
  created_at?: string;
}

export interface SopDocument {
  id: string;
  workspace_id: string;
  title: string;
  content?: string;
  category?: string;
  is_published?: boolean;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
  version?: number;
  version_note?: string | null;
  review_owner_id?: string | null;
  review_due_on?: string | null;
  reviewed_version?: number | null;
  reviewed_at?: string | null;
  profiles?: Profile;
}

export interface TimeEntry {
  id: string; workspace_id: string; user_id: string;
  task_id?: string | null; project_id?: string | null; description?: string | null;
  start_time: string; end_time?: string | null;
  paused_at?: string | null; paused_seconds?: number; duration_seconds?: number | null;
  entry_type?: 'timer' | 'manual';
  created_at?: string; updated_at?: string;
  task_title?: string | null; project_name?: string | null; // repo-enriched, not stored
}

export interface DailyLog {
  id: string; workspace_id: string; user_id: string; date: string; // 'YYYY-MM-DD' local
  sod_goals?: string | null; sod_priorities?: string | null; sod_blockers?: string | null; sod_submitted_at?: string | null;
  eod_completed?: string | null; eod_pending?: string | null; eod_challenges?: string | null; eod_submitted_at?: string | null;
  created_at?: string; updated_at?: string;
}

export interface LeaveType {
  id: string;
  workspace_id: string;
  name: string;
  /** Annual entitlement in days; null = no fixed cap. */
  entitlement_days?: number | null;
  paid: boolean;
  requires_attachment?: boolean;
  carry_over_days?: number;
  /** Semantic colour token key (same vocabulary as reminders). */
  color?: string | null;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface LeaveRequest {
  id: string;
  workspace_id: string;
  user_id: string;
  leave_type_id: string;
  start_date: string; // 'YYYY-MM-DD'
  end_date: string; // 'YYYY-MM-DD'
  half_day_start?: boolean;
  half_day_end?: boolean;
  days_count: number;
  reason?: string | null;
  attachment_name?: string | null;
  attachment_path?: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  approver_id?: string | null;
  decision_note?: string | null;
  decided_by?: string | null;
  decided_at?: string | null;
  created_at?: string;
  updated_at?: string;
  // Repo-enriched (not stored):
  type_name?: string | null;
  user_name?: string | null;
  approver_name?: string | null;
}

/**
 * An ADMIN ADJUSTMENT record for one (user, leave type, year) — NOT a stored
 * balance. The effective balance is computed in src/lib/leave.ts from the
 * type's entitlement, these adjustments, and the user's leave requests.
 */
export interface LeaveBalance {
  id: string;
  workspace_id: string;
  user_id: string;
  leave_type_id: string;
  year: number;
  adjustment_days: number;
  note?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

/** Computed per-type balance summary for one user and year (src/lib/leave.ts). */
export interface LeaveBalanceSummary {
  leave_type_id: string;
  type_name: string;
  paid: boolean;
  entitlement: number | null;
  carry_over: number;
  adjustment: number;
  used: number;
  pending: number;
  remaining: number | null;
  year: number;
}

// ── Payroll (Phase 4g) ──────────────────────────────────────────────────────
// Money math lives in src/lib/payroll.ts (pure, mirrors
// functions/src/payroll.ts). Salary data is Owner/Admin-scoped by RLS.

export interface PayProfile {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  user_id: string;
  basic_salary: number;
  currency: string; // default 'PKR'
  pay_schedule: string; // 'monthly'
  employment_type?: 'full-time' | 'part-time' | 'contractor' | null;
  joining_date?: string | null; // 'YYYY-MM-DD'
  status: 'active' | 'inactive';
  bank_name?: string | null;
  bank_account_title?: string | null;
  bank_account_number?: string | null;
  effective_from?: string | null;
  created_at?: string;
  updated_at?: string;
  // Repo-enriched (not stored):
  user_name?: string | null;
  user_email?: string | null;
}

export interface SalaryComponent {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  pay_profile_id: string;
  /** Denormalised owner of the parent pay profile. */
  user_id: string;
  name: string;
  kind: 'earning' | 'deduction';
  type: 'fixed' | 'percent_of_basic';
  amount: number;
  created_at?: string;
  updated_at?: string;
}

/** One itemised line on a payroll item / payslip. */
export interface PayrollItemLine {
  name: string;
  kind: 'earning' | 'deduction';
  type: string;
  amount: number;
  computed_amount: number;
  source: 'structure' | 'one_off';
}

export interface PayrollRunStatusEntry {
  status: string;
  by: string;
  by_name?: string;
  at: string;
  note?: string;
}

export interface PayrollRun {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  period_start: string; // 'YYYY-MM-DD'
  period_end: string; // 'YYYY-MM-DD'
  period_label: string; // e.g. 'December 2026'
  status: 'draft' | 'finalised' | 'paid';
  currency: string;
  working_days: number;
  overtime_enabled: boolean;
  overtime_multiplier: number;
  total_gross: number;
  total_deductions: number;
  total_net: number;
  headcount: number;
  status_history: PayrollRunStatusEntry[];
  created_by?: string | null;
  finalised_by?: string | null;
  finalised_at?: string | null;
  paid_by?: string | null;
  paid_at?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface PayrollItem {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  payroll_run_id: string;
  pay_profile_id: string;
  user_id: string;
  basic_salary: number;
  earnings: PayrollItemLine[];
  deductions: PayrollItemLine[];
  earnings_total: number;
  deductions_total: number;
  unpaid_leave_days: number;
  unpaid_leave_deduction: number;
  overtime_hours: number;
  overtime_pay: number;
  gross: number;
  total_deductions: number;
  net: number;
  currency: string;
  status: 'pending' | 'paid';
  paid_at?: string | null;
  payment_method?: string | null;
  payment_reference?: string | null;
  created_at?: string;
  updated_at?: string;
  // Repo-enriched (not stored):
  user_name?: string | null;
}

export interface Payslip {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  payroll_run_id: string;
  payroll_item_id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  period_label: string;
  currency: string;
  basic_salary: number;
  earnings: PayrollItemLine[];
  deductions: PayrollItemLine[];
  earnings_total: number;
  deductions_total: number;
  unpaid_leave_days: number;
  unpaid_leave_deduction: number;
  overtime_hours: number;
  overtime_pay: number;
  gross: number;
  total_deductions: number;
  net: number;
  status: 'issued' | 'paid';
  payslip_email_delivery?: { status: 'demo_preview' | 'processing' | 'accepted' | 'not_configured' | 'recipient_unverified' | 'failed'; checked_at: string };
  issued_at: string;
  paid_at?: string | null;
  created_at?: string;
  updated_at?: string;
  // Repo-enriched (not stored):
  user_name?: string | null;
  workspace_name?: string | null;
}

export interface Advance {
  id: string;
  workspace_id: string;
  organization_id?: string | null;
  user_id: string;
  amount: number;
  currency: string;
  reason?: string | null;
  status: 'recorded' | 'recovered' | 'cancelled';
  recovered_amount: number;
  requested_at: string; // 'YYYY-MM-DD'
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
  // Repo-enriched (not stored):
  user_name?: string | null;
  /** Computed: amount − recovered_amount. */
  outstanding?: number;
}

export interface IntegrationRecord {
  id: string;
  workspace_id: string;
  name: string;
  provider: string;
  status?: string;
  config?: Record<string, any>;
  last_synced?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

/**
 * Phase 4j: a workspace API key. Only the SHA-256 hash and a display prefix
 * are ever stored — the plaintext secret is returned once at creation.
 */
export interface ApiKeyRecord {
  id: string;
  workspace_id: string;
  name: string;
  key_prefix: string;
  key_hash: string;
  status: 'active' | 'revoked';
  created_by?: string;
  created_at?: string;
  last_used_at?: string | null;
  revoked_at?: string | null;
}

// ── Billing (Phase 4k) ──────────────────────────────────────────────────────
// The billing row types (BillingPlan, Subscription, BillingInvoice) are
// defined in src/lib/billing.ts — the pure billing module that also owns
// the canonical plan catalogue and pricing math — and re-exported here so
// the Tables registry above and components share exactly one shape.
export type { BillingInvoice, BillingPlan };
export type { Subscription as BillingSubscription } from './billing';
