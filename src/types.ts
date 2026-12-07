import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export type MemberPersonId = "rami" | "daddy" | "mommy";
export type PersonId = MemberPersonId | "family";
export type ParentPersonId = "daddy" | "mommy";
export type LunchStatus = "school_foodies" | "packed" | "no_school";
export type EventCategory = "activity" | "medical" | "school" | "other";

export interface AuthProps {
  email: string;
  name: string;
  actorLabel: string;
}

export interface Env {
  DB: D1Database;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER?: OAuthHelpers;
  VIEW_TOKEN: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ALLOWED_EMAILS: string;
  DADDY_EMAIL?: string;
  MOMMY_EMAIL?: string;
  PARENT1_EMAIL?: string;
  PARENT2_EMAIL?: string;
  CALENDAR_TITLE?: string;
  CHILD_NAME?: string;
  PARENT1_NAME?: string;
  PARENT2_NAME?: string;
  LUNCH_PROGRAM_NAME?: string;
  DEFAULT_TIMEZONE?: string;
  TIMEZONE_OPTIONS?: string;
  HOME_LATITUDE?: string;
  HOME_LONGITUDE?: string;
  MCP_RESOURCE?: string;
}

export interface TravelRecord {
  id: string;
  person: ParentPersonId;
  start_date: string;
  end_date: string;
  label: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface LunchDayRecord {
  date: string;
  status: LunchStatus;
  note: string;
  updated_at: string;
}

export interface EventRecord {
  id: string;
  title: string;
  person: PersonId;
  people: MemberPersonId[];
  date: string;
  start_time: string | null;
  end_time: string | null;
  category: EventCategory;
  location: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface RecurringRuleRecord {
  id: string;
  title: string;
  person: PersonId;
  people: MemberPersonId[];
  days_of_week: number[];
  start_time: string;
  end_time: string | null;
  category: EventCategory;
  location: string;
  notes: string;
  start_date: string | null;
  end_date: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface RecurringExceptionRecord {
  id: string;
  rule_id: string;
  date: string;
  action: "cancel" | "override";
  show_canceled: boolean;
  override_title: string | null;
  override_start_time: string | null;
  override_end_time: string | null;
  override_location: string | null;
  override_notes: string | null;
  updated_at: string;
}

export interface ScheduleItem {
  id: string;
  source: "event" | "recurring";
  rule_id?: string;
  title: string;
  person: PersonId;
  people: MemberPersonId[];
  date: string;
  start_time: string | null;
  end_time: string | null;
  category: EventCategory;
  location: string;
  notes: string;
  canceled: boolean;
  overridden: boolean;
}

export interface DayTravelBadge {
  id: string;
  person: ParentPersonId;
  label: string;
  notes: string;
  start_date: string;
  end_date: string;
}

export interface DaySchedule {
  date: string;
  dayOfWeek: number; // 1 = Mon .. 7 = Sun
  isToday: boolean;
  away: DayTravelBadge[];
  lunch: {
    status: LunchStatus;
    note: string;
  } | null;
  items: ScheduleItem[];
}

export interface ScheduleMeta {
  todaySf: string;
  weekStart: string;
  weekEnd: string;
  homeTimezone: string;
  lastUpdatedAt: string | null;
  lastUpdatedBy: string | null;
}

export interface WeekScheduleResponse {
  days: DaySchedule[];
  meta: ScheduleMeta;
}
