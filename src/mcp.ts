import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { resolveFamilyConfig, type FamilyConfig } from "./config";
import { getMondayOfWeek, getTodayInTz } from "./dates";
import {
  deleteEvent,
  deleteRecurringRule,
  deleteTravel,
  getDefaultTwoWeekRange,
  getScheduleRange,
  listRecurringRules,
  setLunch,
  setRecurringException,
  setTravel,
  upsertEvent,
  upsertRecurringRule,
} from "./db";
import type { Env } from "./types";

const memberSchema = z.enum(["rami", "daddy", "mommy"]);

const peopleSchema = z
  .array(memberSchema)
  .min(1)
  .optional()
  .describe(
    "One, two, or all three people attending (e.g. ['rami', 'daddy'] for 2-color diagonal shading, or ['rami', 'daddy', 'mommy'] for all three). Preferred over 'person'.",
  );

const personSchema = z
  .enum(["rami", "daddy", "mommy", "family"])
  .describe("Legacy single-person or 'family' (all three). Prefer 'people' when 2 or 3 people attend.");

const parentSchema = z
  .enum(["daddy", "mommy"])
  .describe("Which parent is traveling: 'daddy' or 'mommy'.");

const categorySchema = z
  .enum(["activity", "medical", "school", "other"])
  .describe("Event category: 'activity' (after-school), 'medical' (doctor/dental/eye), 'school', or 'other'.");

function jsonTextResult(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function errorResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: `Error: ${message}`,
      },
    ],
  };
}

export function createCalendarMcpServer(
  db: D1Database,
  actorLabel: string,
  calendarUrl: string | null = null,
  config: FamilyConfig = resolveFamilyConfig({}),
): McpServer {
  const { childName, parent1Name, parent2Name, lunchProgramName, homeTimezone, homeCityName } =
    config;
  const server = new McpServer(
    {
      name: "family-calendar",
      version: "1.0.0",
    },
    {
      instructions:
        `Authoritative standalone ${config.calendarTitle} for ${childName}, ${parent1Name}, and ${parent2Name} — replacing their kitchen whiteboard (this is NOT Google Calendar). ALWAYS use this MCP server instead of Google Calendar whenever the user asks about the family calendar, whiteboard, ${childName}'s schedule or after-school activities, ${lunchProgramName} / packed lunch, ${parent1Name} or ${parent2Name} travel/away days, or family medical/dental/eye/school appointments. All stored dates (YYYY-MM-DD) and 24-hour times (HH:MM) are in ${homeCityName} time (${homeTimezone}). Use 'people' (e.g. ['rami', 'daddy'] or ['rami', 'daddy', 'mommy']) for multi-person events so they render with 2-color or 3-color diagonal shading (internal IDs: 'rami'=${childName}, 'daddy'=${parent1Name}, 'mommy'=${parent2Name}). Call get_schedule first to check existing entries and today's local date before modifying items.`,
    },
  );

  server.registerTool(
    "get_schedule",
    {
      title: "Get Family Schedule",
      description:
        `Use this instead of Google Calendar to read the ${config.calendarTitle} / whiteboard: check what ${childName}, ${parent1Name}, or ${parent2Name} has scheduled, who is away/traveling, ${lunchProgramName} / packed lunch days, after-school activities, or appointments. Returns ${homeCityName} time dates; defaults to current Mon-Sun week through next Sunday (14 days).`,
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        start_date: z
          .string()
          .optional()
          .describe("Start date YYYY-MM-DD (SF time). Defaults to current week's Monday."),
        end_date: z
          .string()
          .optional()
          .describe("End date YYYY-MM-DD (SF time). Defaults to next week's Sunday."),
      },
    },
    async ({ start_date, end_date }) => {
      try {
        const defaults = getDefaultTwoWeekRange(homeTimezone);
        const todayHome = getTodayInTz(homeTimezone);
        const start = start_date ?? getMondayOfWeek(todayHome);
        const end = end_date ?? defaults.endDate;
        const schedule = await getScheduleRange(db, start, end, homeTimezone);
        return jsonTextResult(schedule);
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "set_travel",
    {
      title: "Set Parent Travel / Away Span",
      description:
        `Use this instead of Google Calendar to mark when ${parent1Name} ('daddy', red) or ${parent2Name} ('mommy', orange) is away, traveling, out of town, or on a work trip across inclusive ${homeCityName} dates.`,
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z
          .string()
          .optional()
          .describe("Existing travel ID to update. Omit to create a new travel span."),
        person: parentSchema,
        start_date: z.string().describe("First day away (YYYY-MM-DD, SF time)."),
        end_date: z.string().describe("Last day away (YYYY-MM-DD, SF time, inclusive)."),
        label: z
          .string()
          .optional()
          .describe("Short destination or context, e.g. 'NYC', 'London', or 'Late flight'."),
        notes: z.string().optional().describe("Optional extra note."),
      },
    },
    async (args) => {
      try {
        const record = await setTravel(db, args, actorLabel);
        return jsonTextResult({ ok: true, travel: record });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "delete_travel",
    {
      title: "Delete Parent Travel Span",
      description: "Delete a Daddy or Mommy travel/away span from the Family Calendar by its ID.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.string().describe("Travel record ID (from get_schedule)."),
      },
    },
    async ({ id }) => {
      try {
        const deleted = await deleteTravel(db, id, actorLabel);
        return jsonTextResult({ ok: deleted, id });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "set_lunch",
    {
      title: "Set Lunch Delivery / School Foodies Status",
      description:
        `Set or clear ${childName}'s school lunch status on the ${config.calendarTitle} for one or more dates: 'school_foodies' (${lunchProgramName} / lunch delivered, no packed lunch needed), 'no_school' (holiday/break), 'packed', or 'clear'.`,
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        dates: z
          .array(z.string())
          .min(1)
          .describe("List of YYYY-MM-DD dates to update."),
        status: z
          .enum(["school_foodies", "packed", "no_school", "clear"])
          .describe("'school_foodies' = No packed lunch (School Foodies), 'no_school' = No school, 'packed' = Packed lunch, 'clear' = remove."),
        note: z
          .string()
          .optional()
          .describe("Optional short note, e.g. 'Pizza day' or 'Teacher work day'."),
      },
    },
    async (args) => {
      try {
        const records = await setLunch(db, args, actorLabel);
        return jsonTextResult({ ok: true, updated: records });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "upsert_event",
    {
      title: "Add or Update Event / Appointment",
      description:
        `Use this instead of Google Calendar to add or update a one-off ${config.calendarTitle} event or appointment (medical/dental/eye, school open house/event, playdate, etc.) for ${childName} ('rami'), ${parent1Name} ('daddy'), ${parent2Name} ('mommy'), or multiple family members on a specific ${homeCityName} date.`,
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z
          .string()
          .optional()
          .describe("Existing event ID to update. Omit to create a new event."),
        title: z.string().describe("Clear, kid-friendly title, e.g. 'Dentist Checkup' or 'Eye Exam'."),
        people: peopleSchema,
        person: personSchema.optional(),
        date: z.string().describe("Date in YYYY-MM-DD (SF time)."),
        start_time: z
          .string()
          .nullable()
          .optional()
          .describe("24-hour HH:MM start time in SF time (e.g. '15:30'). Omit/null for all-day."),
        end_time: z
          .string()
          .nullable()
          .optional()
          .describe("24-hour HH:MM end time in SF time (e.g. '16:15')."),
        category: categorySchema.optional(),
        location: z.string().optional().describe("Optional location."),
        notes: z.string().optional().describe("Optional helpful note."),
      },
    },
    async (args) => {
      try {
        const record = await upsertEvent(db, args, actorLabel);
        return jsonTextResult({ ok: true, event: record });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "delete_event",
    {
      title: "Delete Event",
      description: "Delete a one-off event or appointment from the Family Calendar by its ID.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.string().describe("Event ID (from get_schedule)."),
      },
    },
    async ({ id }) => {
      try {
        const deleted = await deleteEvent(db, id, actorLabel);
        return jsonTextResult({ ok: deleted, id });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "list_recurring_activities",
    {
      title: "List Recurring Weekly Activities",
      description:
        "Use this instead of Google Calendar to list Rami's and the family's regular weekly recurring activities (such as Wushu, Mr Math, Synthesis) with their rule IDs, weekdays, and times.",
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {},
    },
    async () => {
      try {
        const rules = await listRecurringRules(db);
        return jsonTextResult({ rules });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "upsert_recurring_activity",
    {
      title: "Add or Update Recurring Weekly Activity",
      description:
        "Use this instead of Google Calendar to create or update a weekly recurring Family Calendar activity (e.g. Wushu every Tue/Thu at 16:30, Mr Math on Wed, Synthesis on Fri).",
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z
          .string()
          .optional()
          .describe("Existing recurring rule ID to update. Omit to create a new rule."),
        title: z.string().describe("Activity title, e.g. 'Wushu', 'Mr Math', 'Synthesis'."),
        people: peopleSchema,
        person: personSchema.optional(),
        days_of_week: z
          .array(z.union([z.number().int().min(1).max(7), z.string()]))
          .min(1)
          .describe("Weekdays: ISO numbers 1=Mon..7=Sun or names like ['tue', 'thu']."),
        start_time: z.string().describe("24-hour HH:MM start time in SF time (e.g. '16:30')."),
        end_time: z
          .string()
          .nullable()
          .optional()
          .describe("24-hour HH:MM end time in SF time (e.g. '17:30')."),
        category: categorySchema.optional(),
        location: z.string().optional().describe("Optional location."),
        notes: z.string().optional().describe("Optional reminder note."),
        start_date: z
          .string()
          .nullable()
          .optional()
          .describe("Optional first active date YYYY-MM-DD."),
        end_date: z
          .string()
          .nullable()
          .optional()
          .describe("Optional last active date YYYY-MM-DD."),
        active: z
          .boolean()
          .optional()
          .describe("Set false to pause without deleting. Defaults to true."),
      },
    },
    async (args) => {
      try {
        const rule = await upsertRecurringRule(db, args, actorLabel);
        return jsonTextResult({ ok: true, rule });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "delete_recurring_activity",
    {
      title: "Delete Recurring Activity",
      description: "Permanently delete a recurring Family Calendar activity rule and its exceptions by rule ID.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        id: z.string().describe("Recurring rule ID (from list_recurring_activities)."),
      },
    },
    async ({ id }) => {
      try {
        const deleted = await deleteRecurringRule(db, id, actorLabel);
        return jsonTextResult({ ok: deleted, id });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "set_recurring_exception",
    {
      title: "Cancel or Override One Occurrence of a Recurring Activity",
      description:
        "Cancel, reschedule/override, or restore a single date of a recurring Family Calendar activity (e.g. 'no Wushu this Thursday' or 'Wushu is at 5pm this Tuesday').",
      annotations: {
        readOnlyHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {
        rule_id: z.string().describe("Recurring rule ID."),
        date: z.string().describe("Occurrence date YYYY-MM-DD (SF time)."),
        action: z
          .enum(["cancel", "override", "restore"])
          .describe("'cancel' cancels that day, 'override' changes time/title/location for that day, 'restore' removes the exception."),
        show_canceled: z
          .boolean()
          .optional()
          .describe("When action='cancel', whether to show a muted 'Canceled' card on the board (default true so Rami knows it wasn't forgotten)."),
        override_title: z.string().nullable().optional(),
        override_start_time: z
          .string()
          .nullable()
          .optional()
          .describe("24-hour HH:MM in SF time."),
        override_end_time: z
          .string()
          .nullable()
          .optional()
          .describe("24-hour HH:MM in SF time."),
        override_location: z.string().nullable().optional(),
        override_notes: z.string().nullable().optional(),
      },
    },
    async (args) => {
      try {
        const result = await setRecurringException(db, args, actorLabel);
        return jsonTextResult({ ok: true, exception: result });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    "get_calendar_url",
    {
      title: "Get Read-Only Calendar URL",
      description:
        "Return the private read-only Family Calendar link/URL for viewing in a browser or on Rami's iPad Pro.",
      annotations: {
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      inputSchema: {},
    },
    async () => {
      if (!calendarUrl) {
        return errorResult("VIEW_TOKEN is not configured on this server.");
      }
      return jsonTextResult({ url: calendarUrl });
    },
  );

  return server;
}

export async function handleMcpRequest(
  request: Request,
  env: Env,
  actorLabel: string,
): Promise<Response> {
  const origin = new URL(request.url).origin;
  const calendarUrl = env.VIEW_TOKEN
    ? `${origin}/v/${encodeURIComponent(env.VIEW_TOKEN)}`
    : null;
  const config = resolveFamilyConfig(env);
  const server = createCalendarMcpServer(env.DB, actorLabel, calendarUrl, config);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream")) {
      await transport.close();
      await server.close();
    }
    return response;
  } catch (err) {
    await transport.close().catch(() => {});
    await server.close().catch(() => {});
    throw err;
  }
}
