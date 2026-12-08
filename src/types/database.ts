export type Language = "en" | "es";

export type FamilyRole = "admin" | "member";

export type InvitationStatus = "pending" | "accepted" | "expired";

export type CalendarCategory = string;

export type CalendarVisibility = "family" | "private";

export type CalendarRecurrenceRule =
  | "none"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly";

export type CalendarEventKind = "event" | "reminder";

export type BudgetType = "income" | "expense";

export type FeedPostType =
  | "memory"
  | "photo"
  | "youtube"
  | "milestone"
  | "event";

export type FeedReactionType = "heart" | "celebrate";

export type PersonalBucket =
  | "tithing"
  | "investment"
  | "savings"
  | "free_to_spend";

export type RecurringFrequency = "weekly" | "biweekly" | "monthly" | "yearly";

export type HabitKind = "habit" | "task";

export type HabitCadence = "daily" | "weekly" | "once";

export type HabitCategory =
  | "spiritual"
  | "study"
  | "music"
  | "health"
  | "personal"
  | "other";

export type MemoryTemplateType = "media" | "location" | "general";

export type MemoryTagStatus = "pending" | "confirmed";

export type FamilyGoalCategory =
  | "spiritual"
  | "learning"
  | "adventure"
  | "health"
  | "other";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  preferred_language: Language;
  created_at: string;
}

export interface Family {
  id: string;
  name: string;
  created_by: string | null;
  spotlight_banner_url: string | null;
  created_at: string;
}

export interface FamilyModuleSettings {
  family_id: string;
  show_calendar: boolean;
  show_family_feed: boolean;
  show_family_budget: boolean;
  show_quick_actions: boolean;
  kids_wallet_enabled: boolean;
  kids_loan_interest_rate: number;
  updated_by: string | null;
  updated_at: string;
}

export interface FamilyCalendarCategory {
  id: string;
  family_id: string;
  name: string;
  color: string;
  created_by: string | null;
  created_at: string;
}

export interface FamilyMember {
  id: string;
  family_id: string;
  user_id: string;
  role: FamilyRole;
  joined_at: string;
  birthday?: string | null;
}

export interface FamilyMemberWithProfile extends FamilyMember {
  profile: Profile | null;
}

export interface FamilyBirthday {
  id: string;
  family_id: string;
  full_name: string;
  birthday: string;
  relationship: string | null;
  created_by: string | null;
  created_at: string;
}

export interface FamilyWithRole extends Family {
  role: FamilyRole;
  member_count?: number;
}

export interface FamilyInvitation {
  id: string;
  family_id: string;
  invited_email: string;
  role: FamilyRole;
  token: string;
  status: InvitationStatus;
  invited_by: string | null;
  created_at: string;
}

export interface InvitationPreview {
  id: string;
  family_id: string;
  family_name: string;
  spotlight_banner_url: string | null;
  invited_email: string;
  role: FamilyRole;
  status: InvitationStatus;
  inviter_name: string | null;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  family_id: string;
  title: string;
  description: string | null;
  start_time: string;
  end_time: string;
  category: string;
  category_color?: string | null;
  visibility?: CalendarVisibility;
  event_kind?: CalendarEventKind;
  recurrence_rule?: CalendarRecurrenceRule;
  recurrence_interval?: number;
  recurrence_days?: number[];
  recurrence_end_date?: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
}

export interface ActivityMemory {
  id: string;
  family_id: string;
  title: string;
  notes: string | null;
  activity_date: string;
  tags: string[];
  photo_url: string | null;
  created_by: string | null;
  created_at: string;
}

export interface FamilyGoal {
  id: string;
  family_id: string;
  title: string;
  category: FamilyGoalCategory;
  target_count: number;
  notes: string | null;
  is_completed: boolean;
  created_by: string | null;
  created_at: string;
}

export interface FamilyFeedPost {
  id: string;
  family_id: string;
  author_id: string | null;
  post_type: FeedPostType;
  title: string;
  body: string | null;
  activity_date: string;
  tags: string[];
  photo_url: string | null;
  youtube_url: string | null;
  youtube_video_id: string | null;
  milestone_label: string | null;
  calendar_event_id: string | null;
  family_goal_id?: string | null;
  created_at: string;
}

export interface FamilyFeedReaction {
  id: string;
  post_id: string;
  family_id: string;
  user_id: string;
  reaction_type: FeedReactionType;
  created_at: string;
}

export interface FamilyFeedComment {
  id: string;
  post_id: string;
  family_id: string;
  user_id: string;
  content: string;
  created_at: string;
}

export interface PersonalMemoryCategory {
  id: string;
  user_id: string;
  name: string;
  template_type: MemoryTemplateType;
  color: string;
  created_at: string;
}

export interface PersonalMemory {
  id: string;
  user_id: string;
  family_id: string | null;
  category_name: string;
  template_type: MemoryTemplateType;
  title: string;
  occurred_at: string;
  rating: number | null;
  notes: string | null;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  photo_url: string | null;
  tags: string[];
  shared_to_feed: boolean;
  shared_feed_post_id: string | null;
  family_goal_id: string | null;
  source_memory_id: string | null;
  thread_id: string;
  created_at: string;
}

export interface PersonalMemoryTag {
  id: string;
  memory_id: string | null;
  family_id: string;
  tagged_by: string;
  tagged_user_id: string;
  status: MemoryTagStatus;
  copied_memory_id: string | null;
  memory_title_snapshot: string;
  memory_category_snapshot: string;
  memory_occurred_at_snapshot: string;
  created_at: string;
  confirmed_at: string | null;
}

export interface PersonalMemoryComment {
  id: string;
  thread_id: string;
  memory_id: string | null;
  user_id: string;
  content: string;
  created_at: string;
}

export interface BudgetEntry {
  id: string;
  family_id: string;
  type: BudgetType;
  category: string;
  amount: number;
  description: string | null;
  entry_date: string;
  created_by: string | null;
  created_at: string;
}

export interface PersonalBudgetSettings {
  user_id: string;
  tithing_pct: number;
  investment_pct: number;
  savings_pct: number;
  updated_at: string;
}

export interface PersonalIncomeEntry {
  id: string;
  user_id: string;
  source: string;
  amount: number;
  tithing_pct: number;
  investment_pct: number;
  savings_pct: number;
  tithing_amount: number;
  investment_amount: number;
  savings_amount: number;
  free_to_spend_amount: number;
  entry_date: string;
  notes: string | null;
  created_at: string;
}

export interface PersonalRecurringExpense {
  id: string;
  user_id: string;
  title: string;
  amount: number;
  frequency: RecurringFrequency;
  billing_day: number;
  auto_apply: boolean;
  last_paid_month: string | null;
  is_active: boolean;
  created_at: string;
}

export interface PersonalBucketTransaction {
  id: string;
  user_id: string;
  bucket: PersonalBucket;
  title: string;
  amount: number;
  transaction_date: string;
  notes: string | null;
  recurring_expense_id: string | null;
  created_at: string;
}

export interface PersonalHabit {
  id: string;
  user_id: string;
  title: string;
  kind: HabitKind;
  cadence: HabitCadence;
  category: HabitCategory;
  reminder_time: string | null;
  due_date: string | null;
  private_notes: string | null;
  allow_milestone_share: boolean;
  current_streak: number;
  best_streak: number;
  completed_dates: string[];
  is_completed: boolean;
  created_at: string;
}

export type WalletTransactionType =
  | "income"
  | "spend"
  | "transfer"
  | "loan_disbursement"
  | "loan_payment";

export type WalletBucket =
  | "spendable"
  | "tithing"
  | "fast_offering"
  | "charity"
  | "savings"
  | "investments"
  | "auto_split";

export type WalletSpendBucket =
  | "spendable"
  | "tithing"
  | "fast_offering"
  | "charity"
  | "savings"
  | "investments";

export type WalletOfferingTarget = "fast_offering" | "charity";

export type WalletIncomeSource = "allowance" | "chores" | "gift" | "other";

export type WalletSourceOrBucket = WalletSpendBucket | WalletIncomeSource;

export type MiniLoanStatus = "pending" | "active" | "paid" | "declined";

export type LoanInstallmentOption = number;

export type LoanPeriodType = "daily" | "weekly" | "biweekly" | "monthly";

export interface KidWallet {
  id: string;
  household_id: string;
  child_user_id: string;
  tithing_balance: number;
  fast_offering_balance?: number;
  charity_balance: number;
  savings_balance: number;
  investments_balance?: number;
  spendable_balance: number;
  tithing_pct: number;
  charity_pct: number;
  savings_pct: number;
  investments_pct?: number;
  spendable_pct: number;
  loan_interest_rate?: number;
  loan_period_type?: LoanPeriodType;
  created_at: string;
  updated_at: string;
}

export interface WalletTransaction {
  id: string;
  wallet_id: string;
  household_id: string;
  type: WalletTransactionType;
  bucket: WalletBucket;
  amount: number;
  source_or_bucket: WalletSourceOrBucket;
  item_description: string;
  transaction_date: string;
  tithing_delta?: number;
  fast_offering_delta?: number;
  charity_delta?: number;
  savings_delta?: number;
  investments_delta?: number;
  spendable_delta?: number;
  balance_before?: number | null;
  balance_after?: number | null;
  source_income_id?: string | null;
  source_bucket_tx_id?: string | null;
  created_at: string;
}

export interface MiniLoan {
  id: string;
  wallet_id: string;
  household_id: string;
  item_name: string;
  principal_amount: number;
  interest_rate: number;
  total_installments: number;
  period_type?: LoanPeriodType;
  installment_amount: number;
  total_repayment: number;
  remaining_installments: number;
  status: MiniLoanStatus;
  next_due_date: string | null;
  created_at: string;
}
