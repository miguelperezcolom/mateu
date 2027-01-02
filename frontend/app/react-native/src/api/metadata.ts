// Wire metadata types for the dashboard/display components, mirroring the
// backend DTOs in backend/shared/dtos (MetricCardDto, ScoreboardDto, …).
// Every field is optional on the wire — null values are dropped by the server.

export type MetricTrend = 'up' | 'down' | 'neutral';

export interface MetricCard {
  type?: 'MetricCard';
  title?: string;
  value?: string;
  unit?: string;
  trend?: MetricTrend;
  trendLabel?: string;
  /** The period the value covers ("Last 7 days", "Q3 2026"), shown under the value. Experimental. */
  timeframe?: string;
  /** A falling value is the good news: the trend swaps its color. Experimental. */
  lowerIsBetter?: boolean;
  icon?: string;
  description?: string;
  actionId?: string;
}

// Scoreboard has no own fields — children are MetricCard components.
export interface Scoreboard {
  type?: 'Scoreboard';
}

export interface DashboardPanel {
  type?: 'DashboardPanel';
  title?: string;
  subtitle?: string;
  colSpan?: number;
  rowSpan?: number;
}

export interface DashboardLayout {
  type?: 'DashboardLayout';
  columns?: number;
}

export interface FoldoutPanelInfo {
  title?: string;
  subtitle?: string;
  icon?: string;
  open?: boolean;
  /** CSS width of the open panel (e.g. "40rem"). */
  width?: string;
  /** The author wrote no `open:`: open while it fits, else folded (`open` is ignored). */
  autoOpen?: boolean;
}

// Overview travels as the child with slot=="overview"; panel contents as slot=="panel-N".
export interface FoldoutLayout {
  type?: 'FoldoutLayout';
  panels?: FoldoutPanelInfo[];
}

export interface HeroSection {
  type?: 'HeroSection';
  title?: string;
  subtitle?: string;
  image?: string;
  height?: string;
  centered?: boolean;
  /** Band tone (ocean|pine|lilac|teal|rose|pebble|slate|plum|sienna); null = default look. */
  tone?: string | null;
  /** A short line above the title introducing it (the Redwood welcome page's overline). */
  overline?: string | null;
}

export interface EmptyState {
  type?: 'EmptyState';
  icon?: string;
  title?: string;
  description?: string;
  actionId?: string;
  actionLabel?: string;
}

export type SkeletonVariant = 'text' | 'card' | 'grid' | 'form';

export interface Skeleton {
  type?: 'Skeleton';
  variant?: SkeletonVariant;
  count?: number;
}

export interface GanttTask {
  id?: string;
  title?: string;
  start?: string; // ISO date, YYYY-MM-DD
  end?: string; // ISO date, YYYY-MM-DD
  progress?: number; // 0-100
  color?: string;
}

export interface Gantt {
  type?: 'Gantt';
  tasks?: GanttTask[];
}

export interface KanbanCard {
  id?: string;
  title?: string;
  description?: string;
  badge?: string;
  color?: string;
  actionId?: string;
}

export interface KanbanColumn {
  id?: string;
  title?: string;
  color?: string;
  cards?: KanbanCard[];
  /** How many cards it should hold: shown beside how many it has. */
  limit?: number;
}

export interface Kanban {
  type?: 'Kanban';
  columns?: KanbanColumn[];
  /** The action a moved card runs; absent = the cards do not move. */
  moveActionId?: string;
  /** A LIVE board: the source whose items are its cards. */
  rowsSource?: Record<string, unknown>;
  /** The item field naming a card's column (default `status`). */
  columnField?: string;
  /** Template of a card drawn from an item (`${row.x}`). */
  card?: KanbanCard;
  cardColors?: Record<string, string>;
  /** Where a card from the source goes when tapped (`tasks/${row.id}`). */
  cardRoute?: string;
  /** The item field that orders a column's cards; a move sends its new value (`_toOrder`). */
  orderField?: string;
}

export interface TimelineItem {
  id?: string;
  title?: string;
  description?: string;
  timestamp?: string;
  icon?: string;
  color?: string;
  actionId?: string;
}

export interface Timeline {
  type?: 'Timeline';
  items?: TimelineItem[];
}

export interface Step {
  id?: string;
  title?: string;
  description?: string;
  status?: string; // done | current | upcoming
}

export interface ProgressSteps {
  type?: 'ProgressSteps';
  steps?: Step[];
}

export interface Stat {
  type?: 'Stat';
  label?: string;
  value?: string;
  unit?: string;
  delta?: string;
  trend?: string; // up | down | flat
  spark?: number[];
  actionId?: string;
  /** A falling value is the good news: the trend swaps its color. Experimental. */
  lowerIsBetter?: boolean;
}

export interface CalendarEvent {
  id?: string;
  title?: string;
  date?: string; // ISO date, YYYY-MM-DD
  endDate?: string; // inclusive, for multi-day events
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  color?: string;
  actionId?: string;
}

export interface CalendarDay {
  date?: string; // ISO date
  label?: string;
  tone?: string; // info | success | warning | danger | neutral
}

export interface Calendar {
  type?: 'Calendar';
  month?: string; // the anchor date, ISO
  events?: CalendarEvent[];
  view?: 'month' | 'week' | 'day' | 'list' | 'year' | 'rolling' | 'past';
  views?: string[];
  days?: CalendarDay[];
  dayActionId?: string;
  rollingDays?: number; // length of the rolling view (days from the anchor), default 30
  pastDays?: number; // length of the past view (days up to the anchor), default 30
  viewActionId?: string; // drill-downs dispatch it with { _view, _date } instead of switching locally
}

export interface PricingPlan {
  id?: string;
  name?: string;
  price?: string;
  period?: string;
  featured?: boolean;
  features?: string[];
  ctaLabel?: string;
  actionId?: string;
}

export interface PricingTable {
  type?: 'PricingTable';
  plans?: PricingPlan[];
}

export interface OrgNode {
  id?: string;
  title?: string;
  subtitle?: string;
  avatar?: string;
  color?: string;
  actionId?: string;
  children?: OrgNode[];
}

export interface OrgChart {
  type?: 'OrgChart';
  root?: OrgNode;
  /** "tree" (the default; null reads as tree) or "focus" (one node at a time, Redwood's hierarchy viewer). */
  display?: 'tree' | 'focus' | null;
  /** The id of the node a focused chart opens on (null or unknown: the root). */
  focus?: string | null;
}

export interface HeatCell {
  date?: string;
  value?: number;
  label?: string;
}

export interface Heatmap {
  type?: 'Heatmap';
  cells?: HeatCell[];
}

export interface FunnelStage {
  label?: string;
  value?: number;
  color?: string;
}

export interface Funnel {
  type?: 'Funnel';
  stages?: FunnelStage[];
}

export interface TrendChart {
  type?: 'TrendChart';
  title?: string;
  values?: number[];
  labels?: string[];
  color?: string;
  area?: boolean;
}

export interface Feature {
  icon?: string;
  title?: string;
  description?: string;
  actionId?: string;
}

export interface FeatureGrid {
  type?: 'FeatureGrid';
  features?: Feature[];
  columns?: number;
}

export interface Testimonial {
  quote?: string;
  author?: string;
  role?: string;
  avatar?: string;
  rating?: number;
}

export interface Testimonials {
  type?: 'Testimonials';
  items?: Testimonial[];
}

export interface FaqItem {
  question?: string;
  answer?: string;
  open?: boolean;
}

export interface Faq {
  type?: 'Faq';
  items?: FaqItem[];
}

export interface CalloutCard {
  type?: 'CalloutCard';
  title?: string;
  description?: string;
  icon?: string;
  ctaLabel?: string;
  actionId?: string;
  theme?: string;
}

export interface Comment {
  id?: string;
  author?: string;
  avatar?: string;
  text?: string;
  timestamp?: string;
  replies?: Comment[];
}

export interface CommentThread {
  type?: 'CommentThread';
  comments?: Comment[];
}

export interface FileItem {
  name?: string;
  size?: string;
  type?: string;
  url?: string;
  actionId?: string;
}

export interface FileList {
  type?: 'FileList';
  files?: FileItem[];
}

export interface ChecklistItem {
  id?: string;
  label?: string;
  done?: boolean;
  actionId?: string;
}

export interface Checklist {
  type?: 'Checklist';
  title?: string;
  items?: ChecklistItem[];
}

export interface ComparisonCard {
  type?: 'ComparisonCard';
  title?: string;
  leftLabel?: string;
  leftValue?: string;
  rightLabel?: string;
  rightValue?: string;
  delta?: string;
  trend?: string;
}

// ── Front-office UX components (EntityHeader, Meter, …) ──────────────────────

// Shared chip shape: label + badge-palette color (normal|success|warning|error|contrast).
export interface Chip {
  label?: string;
  color?: string;
}

export interface Fact {
  label?: string;
  value?: string;
  /** The action of the icon button after the value; absent = display-only. */
  actionId?: string;
  icon?: string;
  /** The button's accessible name; the fact's label when absent. */
  actionLabel?: string;
  parameters?: Record<string, unknown>;
}

export interface EntityHeader {
  type?: 'EntityHeader';
  title?: string;
  badges?: Chip[];
  subtitle?: string;
  facts?: Fact[];
  metricLabel?: string;
  metricValue?: string;
  metricCaption?: string;
}

export interface Meter {
  type?: 'Meter';
  label?: string;
  value?: number;
  max?: number;
  unit?: string;
  caption?: string;
  warnAt?: number;
  dangerAt?: number;
}

export interface TaskProgress {
  type?: 'TaskProgress';
  label?: string;
  total?: number;
  done?: number;
  actionLabel?: string;
  actionId?: string;
}

export interface StatusItem {
  id?: string;
  icon?: string;
  /** short text (a person's initials) rendered in a circular avatar; takes precedence over icon */
  avatar?: string;
  title?: string;
  description?: string;
  status?: string;
  statusColor?: string;
  actionLabel?: string;
  actionId?: string;
  actionLabel2?: string;
  actionId2?: string;
  actionLabel3?: string;
  actionId3?: string;
  /** extra lines under the description (a timeline's times, a room…) */
  lines?: string[];
}

export interface StatusList {
  type?: 'StatusList';
  items?: StatusItem[];
  /** tighter row padding for dense screens */
  compact?: boolean;
  /** divider lines between rows but no outer border (the host provides the framing) */
  frameless?: boolean;
  /** makes every row clickable: clicking one dispatches this action with { _item: id } */
  rowActionId?: string;
}

/** A plain bulleted list (<ul>) of text items — the lightweight counterpart of StatusList. */
export interface BulletedList {
  type?: 'BulletedList';
  items?: string[];
}

/** A horizontal divider line (<hr>) separating contents inside a section, form or layout. */
export interface Separator {
  type?: 'Separator';
  attributes?: Record<string, string>;
}

/** A compact inline banner: theme-tinted strip with a severity icon and one line of text. */
export interface Notice {
  type?: 'Notice';
  text?: string;
  theme?: string;
  icon?: string;
  actionLabel?: string;
  actionId?: string;
}

export interface QueueItem {
  id?: string;
  title?: string;
  caption?: string;
  badges?: Chip[];
  selected?: boolean;
}

export interface QueueGroup {
  label?: string;
  items?: QueueItem[];
}

export interface TaskQueue {
  type?: 'TaskQueue';
  actionId?: string;
  groups?: QueueGroup[];
}

export interface ResourceItem {
  id?: string;
  title?: string;
  subtitle?: string;
  statusLabel?: string;
  statusColor?: string;
  note?: string;
  noteColor?: string;
  disabled?: boolean;
  recommended?: boolean;
  selected?: boolean;
}

export interface ResourceGrid {
  type?: 'ResourceGrid';
  actionId?: string;
  columns?: number;
  recommendedLabel?: string;
  items?: ResourceItem[];
}

export interface OfferCard {
  type?: 'OfferCard';
  tag?: string;
  title?: string;
  subtitle?: string;
  image?: string;
  features?: string[];
  priceLabel?: string;
  actionLabel?: string;
  actionId?: string;
  current?: boolean;
  currentLabel?: string;
  added?: boolean;
  addedLabel?: string;
}

export interface AddOn {
  id?: string;
  icon?: string;
  title?: string;
  description?: string;
  price?: number;
  unit?: string;
  includedLabel?: string;
  added?: boolean;
}

export interface AddOnPicker {
  type?: 'AddOnPicker';
  totalLabel?: string;
  currency?: string;
  actionId?: string;
  items?: AddOn[];
}

export interface LedgerLine {
  concept?: string;
  amount?: number;
  included?: boolean;
  includedLabel?: string;
}

export interface Ledger {
  type?: 'Ledger';
  currency?: string;
  totalLabel?: string;
  lines?: LedgerLine[];
  total?: number;
}

export interface PaymentMethod {
  id?: string;
  label?: string;
}

export interface PaymentPicker {
  type?: 'PaymentPicker';
  actionId?: string;
  methods?: PaymentMethod[];
  selected?: string;
  contextLabel?: string;
  contextValue?: string;
  confirmLabel?: string;
}

export interface ProcessItem {
  id?: string;
  name?: string;
  systems?: string[];
  ok?: number;
  warnings?: number;
  errors?: number;
  status?: string; // ok | warning | error
  actionLabel?: string;
  actionId?: string;
}

export interface ProcessMonitor {
  type?: 'ProcessMonitor';
  items?: ProcessItem[];
}

// Planning board / tape chart (PlanningBoardDto): rows = resources (optional group swimlane
// captions), columns = days, colored blocks spanning date ranges. Dates are ISO-8601
// (YYYY-MM-DD); block start/end are inclusive.
export interface PlanningResource {
  id?: string;
  label?: string;
  group?: string;
}

export interface PlanningBlock {
  id?: string;
  resourceId?: string;
  start?: string; // ISO date, inclusive
  end?: string; // ISO date, inclusive
  label?: string;
  color?: string;
  status?: string;
}

export interface PlanningBoard {
  type?: 'PlanningBoard';
  resources?: PlanningResource[];
  blocks?: PlanningBlock[];
  from?: string;
  to?: string;
  /** By hours: the minutes of a column, and the hours of a day shown (planningAxis). */
  slotMinutes?: number;
  dayStart?: string;
  dayEnd?: string;
  moveActionId?: string; // drag-to-move
  selectActionId?: string;
}
