import {
  addDays,
  enumerateDates,
  getDayOfWeekIso,
  getTodayInTz,
  HOME_TIMEZONE,
  isValidDate,
  isValidTime,
  normalizeDaysOfWeek,
} from "./dates";
import type {
  DaySchedule,
  DayTravelBadge,
  EventCategory,
  EventRecord,
  LunchDayRecord,
  LunchStatus,
  MemberPersonId,
  ParentPersonId,
  PersonId,
  RecurringExceptionRecord,
  RecurringRuleRecord,
  ScheduleItem,
  TravelRecord,
  WeekScheduleResponse,
} from "./types";

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function assertDate(date: string, fieldName: string): void {
  if (!isValidDate(date)) {
    throw new Error(`Invalid ${fieldName}: "${date}". Expected YYYY-MM-DD.`);
  }
}

const MEMBER_ORDER: readonly MemberPersonId[] = ["rami", "daddy", "mommy"];

function normalizePeople(
  people?: MemberPersonId[],
  person?: PersonId,
): { people: MemberPersonId[]; legacyPerson: PersonId } {
  let normalized: MemberPersonId[];
  if (people && people.length > 0) {
    const set = new Set<MemberPersonId>();
    for (const p of people) {
      if (p === "rami" || p === "daddy" || p === "mommy") {
        set.add(p);
      } else {
        throw new Error(`Invalid person in people array: "${String(p)}".`);
      }
    }
    normalized = MEMBER_ORDER.filter((m) => set.has(m));
  } else if (person === "family") {
    normalized = [...MEMBER_ORDER];
  } else if (person === "rami" || person === "daddy" || person === "mommy") {
    normalized = [person];
  } else {
    throw new Error("Provide either 'people' (array of rami/daddy/mommy) or 'person'.");
  }

  if (normalized.length === 0) {
    throw new Error("people must contain at least one person.");
  }

  const legacyPerson: PersonId =
    normalized.length === 1 ? normalized[0] : "family";
  return { people: normalized, legacyPerson };
}

function parseStoredPeople(
  peopleJson: string | null | undefined,
  legacyPerson: PersonId,
): MemberPersonId[] {
  if (peopleJson) {
    try {
      const parsed = JSON.parse(peopleJson) as unknown;
      if (Array.isArray(parsed)) {
        const set = new Set<MemberPersonId>();
        for (const p of parsed) {
          if (p === "rami" || p === "daddy" || p === "mommy") {
            set.add(p);
          }
        }
        const ordered = MEMBER_ORDER.filter((m) => set.has(m));
        if (ordered.length > 0) return ordered;
      }
    } catch {
      // Fall back to legacyPerson column
    }
  }
  return legacyPerson === "family" ? [...MEMBER_ORDER] : [legacyPerson];
}

function assertOptionalTime(
  time: string | null | undefined,
  fieldName: string,
): string | null {
  if (time === undefined || time === null || time === "") return null;
  if (!isValidTime(time)) {
    throw new Error(
      `Invalid ${fieldName}: "${time}". Expected 24-hour HH:MM (e.g. "16:30").`,
    );
  }
  return time;
}

export async function touchMeta(
  db: D1Database,
  actorLabel: string,
): Promise<void> {
  const ts = nowIso();
  await db.batch([
    db
      .prepare(
        "INSERT INTO meta (key, value) VALUES ('last_updated_at', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .bind(ts),
    db
      .prepare(
        "INSERT INTO meta (key, value) VALUES ('last_updated_by', ?1) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .bind(actorLabel),
  ]);
}

interface RawTravelRow {
  id: string;
  person: ParentPersonId;
  start_date: string;
  end_date: string;
  label: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface RawLunchRow {
  date: string;
  status: LunchStatus;
  note: string;
  updated_at: string;
}

interface RawEventRow {
  id: string;
  title: string;
  person: PersonId;
  people: string | null;
  date: string;
  start_time: string | null;
  end_time: string | null;
  category: EventCategory;
  location: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

interface RawRecurringRuleRow {
  id: string;
  title: string;
  person: PersonId;
  people: string | null;
  days_of_week: string;
  start_time: string;
  end_time: string | null;
  category: EventCategory;
  location: string;
  notes: string;
  start_date: string | null;
  end_date: string | null;
  active: number;
  created_at: string;
  updated_at: string;
}

interface RawRecurringExceptionRow {
  id: string;
  rule_id: string;
  date: string;
  action: "cancel" | "override";
  show_canceled: number;
  override_title: string | null;
  override_start_time: string | null;
  override_end_time: string | null;
  override_location: string | null;
  override_notes: string | null;
  updated_at: string;
}

export async function getScheduleRange(
  db: D1Database,
  startDate: string,
  endDate: string,
  homeTimezone: string = HOME_TIMEZONE,
): Promise<WeekScheduleResponse> {
  assertDate(startDate, "start_date");
  assertDate(endDate, "end_date");
  if (endDate < startDate) {
    throw new Error("end_date must be on or after start_date.");
  }

  const [travelRes, lunchRes, eventsRes, rulesRes, exceptionsRes, metaRes] =
    await Promise.all([
      db
        .prepare(
          "SELECT id, person, start_date, end_date, label, notes, created_at, updated_at FROM travel WHERE start_date <= ?2 AND end_date >= ?1 ORDER BY start_date ASC, person ASC",
        )
        .bind(startDate, endDate)
        .all<RawTravelRow>(),
      db
        .prepare(
          "SELECT date, status, note, updated_at FROM lunch_days WHERE date >= ?1 AND date <= ?2 ORDER BY date ASC",
        )
        .bind(startDate, endDate)
        .all<RawLunchRow>(),
      db
        .prepare(
          "SELECT id, title, person, people, date, start_time, end_time, category, location, notes, created_at, updated_at FROM events WHERE date >= ?1 AND date <= ?2 ORDER BY date ASC",
        )
        .bind(startDate, endDate)
        .all<RawEventRow>(),
      db
        .prepare(
          "SELECT id, title, person, people, days_of_week, start_time, end_time, category, location, notes, start_date, end_date, active, created_at, updated_at FROM recurring_rules WHERE active = 1 ORDER BY start_time ASC, title ASC",
        )
        .all<RawRecurringRuleRow>(),
      db
        .prepare(
          "SELECT id, rule_id, date, action, show_canceled, override_title, override_start_time, override_end_time, override_location, override_notes, updated_at FROM recurring_exceptions WHERE date >= ?1 AND date <= ?2",
        )
        .bind(startDate, endDate)
        .all<RawRecurringExceptionRow>(),
      db.prepare("SELECT key, value FROM meta").all<{ key: string; value: string }>(),
    ]);

  const travelRows = travelRes.results ?? [];
  const lunchByDate = new Map<string, RawLunchRow>();
  for (const row of lunchRes.results ?? []) {
    lunchByDate.set(row.date, row);
  }

  const eventsByDate = new Map<string, RawEventRow[]>();
  for (const row of eventsRes.results ?? []) {
    const arr = eventsByDate.get(row.date) ?? [];
    arr.push(row);
    eventsByDate.set(row.date, arr);
  }

  const exceptionMap = new Map<string, RawRecurringExceptionRow>();
  for (const ex of exceptionsRes.results ?? []) {
    exceptionMap.set(`${ex.rule_id}::${ex.date}`, ex);
  }

  const parsedRules = (rulesRes.results ?? []).map((r) => ({
    ...r,
    peopleList: parseStoredPeople(r.people, r.person),
    daysSet: new Set<number>(JSON.parse(r.days_of_week) as number[]),
  }));

  const metaMap = new Map<string, string>();
  for (const row of metaRes.results ?? []) {
    metaMap.set(row.key, row.value);
  }

  const todaySf = getTodayInTz(homeTimezone);
  const dates = enumerateDates(startDate, endDate);

  const days: DaySchedule[] = dates.map((date) => {
    const dayOfWeek = getDayOfWeekIso(date);

    const away: DayTravelBadge[] = travelRows
      .filter((t) => t.start_date <= date && t.end_date >= date)
      .map((t) => ({
        id: t.id,
        person: t.person,
        label: t.label,
        notes: t.notes,
        start_date: t.start_date,
        end_date: t.end_date,
      }));

    const lunchRow = lunchByDate.get(date);
    const lunch = lunchRow
      ? {
          status: lunchRow.status,
          note: lunchRow.note,
        }
      : null;

    const items: ScheduleItem[] = [];

    for (const ev of eventsByDate.get(date) ?? []) {
      items.push({
        id: ev.id,
        source: "event",
        title: ev.title,
        person: ev.person,
        people: parseStoredPeople(ev.people, ev.person),
        date,
        start_time: ev.start_time,
        end_time: ev.end_time,
        category: ev.category,
        location: ev.location,
        notes: ev.notes,
        canceled: false,
        overridden: false,
      });
    }

    for (const rule of parsedRules) {
      if (!rule.daysSet.has(dayOfWeek)) continue;
      if (rule.start_date && date < rule.start_date) continue;
      if (rule.end_date && date > rule.end_date) continue;

      const ex = exceptionMap.get(`${rule.id}::${date}`);
      if (ex?.action === "cancel") {
        if (ex.show_canceled === 1) {
          items.push({
            id: `${rule.id}::${date}`,
            source: "recurring",
            rule_id: rule.id,
            title: rule.title,
            person: rule.person,
            people: rule.peopleList,
            date,
            start_time: rule.start_time,
            end_time: rule.end_time,
            category: rule.category,
            location: rule.location,
            notes: ex.override_notes ?? rule.notes,
            canceled: true,
            overridden: false,
          });
        }
        continue;
      }

      const overridden = ex?.action === "override";
      items.push({
        id: `${rule.id}::${date}`,
        source: "recurring",
        rule_id: rule.id,
        title: (overridden && ex?.override_title) || rule.title,
        person: rule.person,
        people: rule.peopleList,
        date,
        start_time: (overridden && ex?.override_start_time) || rule.start_time,
        end_time:
          overridden && ex?.override_end_time !== null
            ? (ex?.override_end_time ?? null)
            : rule.end_time,
        category: rule.category,
        location:
          overridden && ex?.override_location !== null
            ? (ex?.override_location ?? "")
            : rule.location,
        notes:
          overridden && ex?.override_notes !== null
            ? (ex?.override_notes ?? "")
            : rule.notes,
        canceled: false,
        overridden,
      });
    }

    items.sort((a, b) => {
      if (a.start_time === null && b.start_time !== null) return -1;
      if (a.start_time !== null && b.start_time === null) return 1;
      if (a.start_time !== null && b.start_time !== null) {
        const cmp = a.start_time.localeCompare(b.start_time);
        if (cmp !== 0) return cmp;
      }
      return a.title.localeCompare(b.title);
    });

    return {
      date,
      dayOfWeek,
      isToday: date === todaySf,
      away,
      lunch,
      items,
    };
  });

  return {
    days,
    meta: {
      todaySf,
      weekStart: startDate,
      weekEnd: endDate,
      homeTimezone,
      lastUpdatedAt: metaMap.get("last_updated_at") ?? null,
      lastUpdatedBy: metaMap.get("last_updated_by") ?? null,
    },
  };
}

export async function setTravel(
  db: D1Database,
  input: {
    id?: string;
    person: ParentPersonId;
    start_date: string;
    end_date: string;
    label?: string;
    notes?: string;
  },
  actorLabel: string,
): Promise<TravelRecord> {
  assertDate(input.start_date, "start_date");
  assertDate(input.end_date, "end_date");
  if (input.end_date < input.start_date) {
    throw new Error("end_date must be on or after start_date.");
  }

  const ts = nowIso();
  const id = input.id?.trim() || newId("trv");
  const label = (input.label ?? "").trim();
  const notes = (input.notes ?? "").trim();

  const existing = await db
    .prepare("SELECT created_at FROM travel WHERE id = ?1")
    .bind(id)
    .first<{ created_at: string }>();

  const createdAt = existing?.created_at ?? ts;

  await db
    .prepare(
      `INSERT INTO travel (id, person, start_date, end_date, label, notes, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT(id) DO UPDATE SET
         person = excluded.person,
         start_date = excluded.start_date,
         end_date = excluded.end_date,
         label = excluded.label,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
    )
    .bind(
      id,
      input.person,
      input.start_date,
      input.end_date,
      label,
      notes,
      createdAt,
      ts,
    )
    .run();

  await touchMeta(db, actorLabel);

  return {
    id,
    person: input.person,
    start_date: input.start_date,
    end_date: input.end_date,
    label,
    notes,
    created_at: createdAt,
    updated_at: ts,
  };
}

export async function deleteTravel(
  db: D1Database,
  id: string,
  actorLabel: string,
): Promise<boolean> {
  const res = await db.prepare("DELETE FROM travel WHERE id = ?1").bind(id).run();
  const changes = res.meta?.changes ?? 0;
  if (changes > 0) {
    await touchMeta(db, actorLabel);
  }
  return changes > 0;
}

export async function setLunch(
  db: D1Database,
  input: {
    dates: string[];
    status: LunchStatus | "clear";
    note?: string;
  },
  actorLabel: string,
): Promise<LunchDayRecord[]> {
  if (input.dates.length === 0) {
    throw new Error("dates must contain at least one YYYY-MM-DD date.");
  }
  for (const d of input.dates) {
    assertDate(d, "date");
  }

  const ts = nowIso();
  const note = (input.note ?? "").trim();

  if (input.status === "clear") {
    const stmts = input.dates.map((d) =>
      db.prepare("DELETE FROM lunch_days WHERE date = ?1").bind(d),
    );
    await db.batch(stmts);
    await touchMeta(db, actorLabel);
    return [];
  }

  const status: LunchStatus = input.status;
  const stmts = input.dates.map((d) =>
    db
      .prepare(
        `INSERT INTO lunch_days (date, status, note, updated_at)
         VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(date) DO UPDATE SET
           status = excluded.status,
           note = excluded.note,
           updated_at = excluded.updated_at`,
      )
      .bind(d, status, note, ts),
  );
  await db.batch(stmts);
  await touchMeta(db, actorLabel);

  return input.dates.map((date) => ({
    date,
    status,
    note,
    updated_at: ts,
  }));
}

export async function upsertEvent(
  db: D1Database,
  input: {
    id?: string;
    title: string;
    person?: PersonId;
    people?: MemberPersonId[];
    date: string;
    start_time?: string | null;
    end_time?: string | null;
    category?: EventCategory;
    location?: string;
    notes?: string;
  },
  actorLabel: string,
): Promise<EventRecord> {
  assertDate(input.date, "date");
  const { people, legacyPerson } = normalizePeople(input.people, input.person);
  const startTime = assertOptionalTime(input.start_time, "start_time");
  const endTime = assertOptionalTime(input.end_time, "end_time");
  if (endTime && !startTime) {
    throw new Error("end_time cannot be set without start_time.");
  }
  if (startTime && endTime && endTime < startTime) {
    throw new Error("end_time must be on or after start_time.");
  }

  const title = input.title.trim();
  if (!title) throw new Error("title cannot be empty.");

  const ts = nowIso();
  const id = input.id?.trim() || newId("evt");
  const category: EventCategory = input.category ?? "activity";
  const location = (input.location ?? "").trim();
  const notes = (input.notes ?? "").trim();

  const existing = await db
    .prepare("SELECT created_at FROM events WHERE id = ?1")
    .bind(id)
    .first<{ created_at: string }>();

  const createdAt = existing?.created_at ?? ts;

  await db
    .prepare(
      `INSERT INTO events (id, title, person, people, date, start_time, end_time, category, location, notes, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         person = excluded.person,
         people = excluded.people,
         date = excluded.date,
         start_time = excluded.start_time,
         end_time = excluded.end_time,
         category = excluded.category,
         location = excluded.location,
         notes = excluded.notes,
         updated_at = excluded.updated_at`,
    )
    .bind(
      id,
      title,
      legacyPerson,
      JSON.stringify(people),
      input.date,
      startTime,
      endTime,
      category,
      location,
      notes,
      createdAt,
      ts,
    )
    .run();

  await touchMeta(db, actorLabel);

  return {
    id,
    title,
    person: legacyPerson,
    people,
    date: input.date,
    start_time: startTime,
    end_time: endTime,
    category,
    location,
    notes,
    created_at: createdAt,
    updated_at: ts,
  };
}

export async function deleteEvent(
  db: D1Database,
  id: string,
  actorLabel: string,
): Promise<boolean> {
  const res = await db.prepare("DELETE FROM events WHERE id = ?1").bind(id).run();
  const changes = res.meta?.changes ?? 0;
  if (changes > 0) {
    await touchMeta(db, actorLabel);
  }
  return changes > 0;
}

export async function listRecurringRules(
  db: D1Database,
): Promise<RecurringRuleRecord[]> {
  const res = await db
    .prepare(
      "SELECT id, title, person, people, days_of_week, start_time, end_time, category, location, notes, start_date, end_date, active, created_at, updated_at FROM recurring_rules ORDER BY active DESC, start_time ASC, title ASC",
    )
    .all<RawRecurringRuleRow>();

  return (res.results ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    person: row.person,
    people: parseStoredPeople(row.people, row.person),
    days_of_week: JSON.parse(row.days_of_week) as number[],
    start_time: row.start_time,
    end_time: row.end_time,
    category: row.category,
    location: row.location,
    notes: row.notes,
    start_date: row.start_date,
    end_date: row.end_date,
    active: row.active === 1,
    created_at: row.created_at,
    updated_at: row.updated_at,
  }));
}

export async function upsertRecurringRule(
  db: D1Database,
  input: {
    id?: string;
    title: string;
    person?: PersonId;
    people?: MemberPersonId[];
    days_of_week: Array<number | string>;
    start_time: string;
    end_time?: string | null;
    category?: EventCategory;
    location?: string;
    notes?: string;
    start_date?: string | null;
    end_date?: string | null;
    active?: boolean;
  },
  actorLabel: string,
): Promise<RecurringRuleRecord> {
  const title = input.title.trim();
  if (!title) throw new Error("title cannot be empty.");

  const { people, legacyPerson } = normalizePeople(input.people, input.person);
  const days = normalizeDaysOfWeek(input.days_of_week);
  const startTime = assertOptionalTime(input.start_time, "start_time");
  if (!startTime) throw new Error("start_time is required for recurring activities.");
  const endTime = assertOptionalTime(input.end_time, "end_time");
  if (endTime && endTime < startTime) {
    throw new Error("end_time must be on or after start_time.");
  }

  const startDate = input.start_date ? input.start_date.trim() : null;
  const endDate = input.end_date ? input.end_date.trim() : null;
  if (startDate) assertDate(startDate, "start_date");
  if (endDate) assertDate(endDate, "end_date");
  if (startDate && endDate && endDate < startDate) {
    throw new Error("end_date must be on or after start_date.");
  }

  const ts = nowIso();
  const id = input.id?.trim() || newId("rule");
  const category: EventCategory = input.category ?? "activity";
  const location = (input.location ?? "").trim();
  const notes = (input.notes ?? "").trim();
  const active = input.active ?? true;

  const existing = await db
    .prepare("SELECT created_at FROM recurring_rules WHERE id = ?1")
    .bind(id)
    .first<{ created_at: string }>();

  const createdAt = existing?.created_at ?? ts;

  await db
    .prepare(
      `INSERT INTO recurring_rules (id, title, person, people, days_of_week, start_time, end_time, category, location, notes, start_date, end_date, active, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         person = excluded.person,
         people = excluded.people,
         days_of_week = excluded.days_of_week,
         start_time = excluded.start_time,
         end_time = excluded.end_time,
         category = excluded.category,
         location = excluded.location,
         notes = excluded.notes,
         start_date = excluded.start_date,
         end_date = excluded.end_date,
         active = excluded.active,
         updated_at = excluded.updated_at`,
    )
    .bind(
      id,
      title,
      legacyPerson,
      JSON.stringify(people),
      JSON.stringify(days),
      startTime,
      endTime,
      category,
      location,
      notes,
      startDate,
      endDate,
      active ? 1 : 0,
      createdAt,
      ts,
    )
    .run();

  await touchMeta(db, actorLabel);

  return {
    id,
    title,
    person: legacyPerson,
    people,
    days_of_week: days,
    start_time: startTime,
    end_time: endTime,
    category,
    location,
    notes,
    start_date: startDate,
    end_date: endDate,
    active,
    created_at: createdAt,
    updated_at: ts,
  };
}

export async function deleteRecurringRule(
  db: D1Database,
  id: string,
  actorLabel: string,
): Promise<boolean> {
  // Also delete exceptions explicitly in case SQLite foreign_keys pragma is off
  await db
    .prepare("DELETE FROM recurring_exceptions WHERE rule_id = ?1")
    .bind(id)
    .run();
  const res = await db
    .prepare("DELETE FROM recurring_rules WHERE id = ?1")
    .bind(id)
    .run();
  const changes = res.meta?.changes ?? 0;
  if (changes > 0) {
    await touchMeta(db, actorLabel);
  }
  return changes > 0;
}

export async function setRecurringException(
  db: D1Database,
  input: {
    rule_id: string;
    date: string;
    action: "cancel" | "override" | "restore";
    show_canceled?: boolean;
    override_title?: string | null;
    override_start_time?: string | null;
    override_end_time?: string | null;
    override_location?: string | null;
    override_notes?: string | null;
  },
  actorLabel: string,
): Promise<RecurringExceptionRecord | { restored: true; rule_id: string; date: string }> {
  assertDate(input.date, "date");

  const rule = await db
    .prepare("SELECT id FROM recurring_rules WHERE id = ?1")
    .bind(input.rule_id)
    .first<{ id: string }>();
  if (!rule) {
    throw new Error(`Recurring rule "${input.rule_id}" not found.`);
  }

  if (input.action === "restore") {
    await db
      .prepare(
        "DELETE FROM recurring_exceptions WHERE rule_id = ?1 AND date = ?2",
      )
      .bind(input.rule_id, input.date)
      .run();
    await touchMeta(db, actorLabel);
    return { restored: true, rule_id: input.rule_id, date: input.date };
  }

  const overrideStart = assertOptionalTime(
    input.override_start_time,
    "override_start_time",
  );
  const overrideEnd = assertOptionalTime(
    input.override_end_time,
    "override_end_time",
  );
  if (overrideStart && overrideEnd && overrideEnd < overrideStart) {
    throw new Error("override_end_time must be on or after override_start_time.");
  }

  const ts = nowIso();
  const id = newId("exc");
  const showCanceled = input.show_canceled ?? true;
  const overrideTitle = input.override_title?.trim() || null;
  const overrideLocation =
    input.override_location !== undefined && input.override_location !== null
      ? input.override_location.trim()
      : null;
  const overrideNotes =
    input.override_notes !== undefined && input.override_notes !== null
      ? input.override_notes.trim()
      : null;

  await db
    .prepare(
      `INSERT INTO recurring_exceptions (
         id, rule_id, date, action, show_canceled,
         override_title, override_start_time, override_end_time, override_location, override_notes, updated_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
       ON CONFLICT(rule_id, date) DO UPDATE SET
         action = excluded.action,
         show_canceled = excluded.show_canceled,
         override_title = excluded.override_title,
         override_start_time = excluded.override_start_time,
         override_end_time = excluded.override_end_time,
         override_location = excluded.override_location,
         override_notes = excluded.override_notes,
         updated_at = excluded.updated_at`,
    )
    .bind(
      id,
      input.rule_id,
      input.date,
      input.action,
      showCanceled ? 1 : 0,
      overrideTitle,
      overrideStart,
      overrideEnd,
      overrideLocation,
      overrideNotes,
      ts,
    )
    .run();

  await touchMeta(db, actorLabel);

  return {
    id,
    rule_id: input.rule_id,
    date: input.date,
    action: input.action,
    show_canceled: showCanceled,
    override_title: overrideTitle,
    override_start_time: overrideStart,
    override_end_time: overrideEnd,
    override_location: overrideLocation,
    override_notes: overrideNotes,
    updated_at: ts,
  };
}

export function getDefaultTwoWeekRange(
  homeTimezone: string = HOME_TIMEZONE,
): {
  startDate: string;
  endDate: string;
} {
  const todaySf = getTodayInTz(homeTimezone);
  const dow = getDayOfWeekIso(todaySf);
  const monday = addDays(todaySf, -(dow - 1));
  return {
    startDate: monday,
    endDate: addDays(monday, 13),
  };
}
