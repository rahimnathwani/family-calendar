import { afterEach, describe, expect, it, vi } from "vitest";
import { getScheduleRange } from "../src/db";
import worker, { defaultHandler, mcpApiHandler } from "../src/index";
import type { AuthProps, Env, WeekScheduleResponse } from "../src/types";
import { createTestD1Database, createTestKV } from "./helpers/d1-sqlite";

function makeEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: createTestD1Database(),
    OAUTH_KV: createTestKV(),
    VIEW_TOKEN: "super-secret-family-token-123",
    GOOGLE_CLIENT_ID: "test-google-client-id",
    GOOGLE_CLIENT_SECRET: "test-google-client-secret",
    ALLOWED_EMAILS: "daddy@example.com, mommy@example.com",
    DADDY_EMAIL: "daddy@example.com",
    MOMMY_EMAIL: "mommy@example.com",
    DEFAULT_TIMEZONE: "America/Los_Angeles",
    ...overrides,
  };
}

function makeExecCtx(props?: AuthProps): ExecutionContext {
  return {
    waitUntil: () => {},
    passThroughOnException: () => {},
    ...(props ? { props } : {}),
  } as unknown as ExecutionContext;
}

async function callMcp(
  env: Env,
  body: unknown,
  actorLabel = "Daddy",
): Promise<{ status: number; json: Record<string, unknown> }> {
  const req = new Request("https://calendar.example.test/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
    },
    body: JSON.stringify(body),
  });
  const res = await mcpApiHandler.fetch(
    req,
    env,
    makeExecCtx({
      email: "daddy@example.com",
      name: actorLabel,
      actorLabel,
    }),
  );
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

async function callMcpTool(
  env: Env,
  name: string,
  args: Record<string, unknown>,
  actorLabel = "Daddy",
): Promise<Record<string, unknown>> {
  const { status, json } = await callMcp(
    env,
    {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name, arguments: args },
    },
    actorLabel,
  );
  expect(status).toBe(200);
  const result = json.result as {
    isError?: boolean;
    content: Array<{ type: string; text: string }>;
  };
  expect(result.isError).not.toBe(true);
  return JSON.parse(result.content[0].text) as Record<string, unknown>;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("MCP Streamable HTTP server + D1 schedule engine", () => {
  it("lists tools and updates travel, lunch, one-off events, and recurring rules with exceptions", async () => {
    const env = makeEnv();

    const init = await callMcp(env, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        capabilities: {},
        clientInfo: { name: "vitest", version: "1.0.0" },
      },
    });
    expect(init.status).toBe(200);
    expect((init.json.result as { serverInfo: { name: string } }).serverInfo.name).toBe(
      "family-calendar",
    );

    const listRes = await callMcp(env, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    const tools = (listRes.json.result as { tools: Array<{ name: string }> }).tools;
    const toolNames = tools.map((t) => t.name);
    expect(toolNames).toEqual(
      expect.arrayContaining([
        "get_schedule",
        "set_travel",
        "delete_travel",
        "set_lunch",
        "upsert_event",
        "delete_event",
        "list_recurring_activities",
        "upsert_recurring_activity",
        "delete_recurring_activity",
        "set_recurring_exception",
        "get_calendar_url",
      ]),
    );

    const urlRes = await callMcpTool(env, "get_calendar_url", {});
    expect(urlRes).toEqual({
      url: "https://calendar.example.test/v/super-secret-family-token-123",
    });

    // 1. Add Daddy & Mommy travel
    const daddyTravel = await callMcpTool(env, "set_travel", {
      person: "daddy",
      start_date: "2026-12-01",
      end_date: "2026-12-03",
      label: "NYC",
    });
    const travelId = (daddyTravel.travel as { id: string }).id;

    await callMcpTool(
      env,
      "set_travel",
      {
        person: "mommy",
        start_date: "2026-12-04",
        end_date: "2026-12-05",
        label: "London",
      },
      "Mommy",
    );

    // 2. Set School Foodies lunch days
    await callMcpTool(env, "set_lunch", {
      dates: ["2026-12-02", "2026-12-04"],
      status: "school_foodies",
      note: "Pasta day",
    });

    // 3. Add a recurring activity (Wushu Tue/Thu 16:30-17:30)
    const wushuRes = await callMcpTool(env, "upsert_recurring_activity", {
      title: "Wushu",
      person: "rami",
      days_of_week: ["tue", "thu"],
      start_time: "16:30",
      end_time: "17:30",
      location: "Wushu Studio",
    });
    const wushuId = (wushuRes.rule as { id: string }).id;

    // 4. Cancel Thursday Dec 3 (showing canceled card) and add Dentist event
    await callMcpTool(env, "set_recurring_exception", {
      rule_id: wushuId,
      date: "2026-12-03",
      action: "cancel",
      show_canceled: true,
      override_notes: "Coach traveling",
    });

    const dentistRes = await callMcpTool(env, "upsert_event", {
      title: "Dentist Checkup",
      person: "rami",
      date: "2026-12-03",
      start_time: "14:30",
      end_time: "15:15",
      category: "medical",
      location: "UCSF Dental",
    });
    const dentistId = (dentistRes.event as { id: string }).id;

    // 5. Multi-person event (2 people) and legacy 'family' event (all 3) plus 2-person recurring
    await callMcpTool(env, "upsert_event", {
      title: "Father-Son Bike Ride",
      people: ["rami", "daddy"],
      date: "2026-12-05",
      start_time: "10:00",
    });
    await callMcpTool(env, "upsert_event", {
      title: "Family Dinner",
      person: "family",
      date: "2026-12-05",
      start_time: "18:00",
    });
    await callMcpTool(env, "upsert_recurring_activity", {
      title: "Parents Sync",
      people: ["daddy", "mommy"],
      days_of_week: ["sat"],
      start_time: "08:30",
    });

    // Inspect schedule for Mon 2026-11-30 .. Sun 2026-12-06
    const schedule = await getScheduleRange(env.DB, "2026-11-30", "2026-12-06");
    expect(schedule.days).toHaveLength(7);
    expect(schedule.meta.lastUpdatedBy).toBe("Daddy");

    const sat = schedule.days[5]; // 2026-12-05
    expect(sat.items.map((i) => i.title)).toEqual([
      "Parents Sync",
      "Father-Son Bike Ride",
      "Family Dinner",
    ]);
    expect(sat.items[0].people).toEqual(["daddy", "mommy"]);
    expect(sat.items[1].people).toEqual(["rami", "daddy"]);
    expect(sat.items[2].people).toEqual(["rami", "daddy", "mommy"]);

    const tue = schedule.days[1]; // 2026-12-01
    expect(tue.date).toBe("2026-12-01");
    expect(tue.away).toHaveLength(1);
    expect(tue.away[0].person).toBe("daddy");
    expect(tue.away[0].label).toBe("NYC");
    expect(tue.items.map((i) => i.title)).toEqual(["Wushu"]);

    const wed = schedule.days[2]; // 2026-12-02
    expect(wed.lunch?.status).toBe("school_foodies");
    expect(wed.lunch?.note).toBe("Pasta day");

    const thu = schedule.days[3]; // 2026-12-03
    expect(thu.items).toHaveLength(2);
    expect(thu.items[0].title).toBe("Dentist Checkup");
    expect(thu.items[0].canceled).toBe(false);
    expect(thu.items[1].title).toBe("Wushu");
    expect(thu.items[1].canceled).toBe(true);
    expect(thu.items[1].notes).toBe("Coach traveling");

    // Verify show_canceled=false hides it and delete tools remove items
    await callMcpTool(env, "set_recurring_exception", {
      rule_id: wushuId,
      date: "2026-12-03",
      action: "cancel",
      show_canceled: false,
    });
    await callMcpTool(env, "delete_event", { id: dentistId });
    await callMcpTool(env, "delete_travel", { id: travelId });

    const afterDelete = await getScheduleRange(env.DB, "2026-11-30", "2026-12-06");
    expect(afterDelete.days[1].away).toHaveLength(0);
    expect(afterDelete.days[3].items).toHaveLength(0);
  });
});

describe("read-only secret view & headers", () => {
  it("rejects root and bad tokens with 404, serves calendar HTML & JSON for valid token", async () => {
    const env = makeEnv();
    const ctx = makeExecCtx();

    const rootRes = await defaultHandler.fetch(
      new Request("https://calendar.example.test/"),
      env,
      ctx,
    );
    expect(rootRes.status).toBe(404);

    const badTokenRes = await defaultHandler.fetch(
      new Request("https://calendar.example.test/v/wrong-token"),
      env,
      ctx,
    );
    expect(badTokenRes.status).toBe(404);

    const validRes = await defaultHandler.fetch(
      new Request(`https://calendar.example.test/v/${env.VIEW_TOKEN}`),
      env,
      ctx,
    );
    expect(validRes.status).toBe(200);
    expect(validRes.headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    expect(validRes.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(validRes.headers.get("Cache-Control")).toBe("no-store");

    const html = await validRes.text();
    expect(html).toMatch(/href="\/styles\.css\?v=[0-9a-f]{12}"/);
    expect(html).toContain("America/Los_Angeles");
    expect(html).toContain("America/Detroit");
    expect(html).toContain("Europe/London");
    expect(html).toContain("tz-warning-banner");
    expect(html).toContain("Switch back to San Francisco");
    expect(html).toContain("Daddy");
    expect(html).toContain("Mommy");
    expect(html).toContain("Rami");
    expect(html).not.toContain('initial: "F"');
    expect(html).toContain("renderPersonBadges");
    expect(html).toContain("buildDiagonalBackground");
    expect(html).toContain("repeating-linear-gradient(135deg");

    const jsonRes = await defaultHandler.fetch(
      new Request(
        `https://calendar.example.test/v/${env.VIEW_TOKEN}/data?weekStart=2026-12-03`,
      ),
      env,
      ctx,
    );
    expect(jsonRes.status).toBe(200);
    const data = (await jsonRes.json()) as WeekScheduleResponse & { pageVersion: string };
    // The page reloads itself when /data reports a version other than its own.
    expect(data.pageVersion).toMatch(/^[0-9a-f]{8}$/);
    expect(html).toContain(`const PAGE_VERSION = "${data.pageVersion}"`);
    // Seven days from the requested date, not snapped to Monday.
    expect(data.meta.weekStart).toBe("2026-12-03");
    expect(data.meta.weekEnd).toBe("2026-12-09");
    expect(data.days).toHaveLength(7);

    const cssRes = await defaultHandler.fetch(
      new Request("https://calendar.example.test/styles.css"),
      env,
      ctx,
    );
    expect(cssRes.status).toBe(200);
    const cssText = await cssRes.text();
    expect(cssText).toContain("bg-sky-50");
    expect(cssText).toContain("bg-rose-600");
    expect(cssText).toContain("bg-orange-500");
  });

  it("supports customizing family names, lunch label, and home timezone via env vars", async () => {
    const customEnv = makeEnv({
      CALENDAR_TITLE: "Miller Board",
      CHILD_NAME: "Leo",
      PARENT1_NAME: "Alex",
      PARENT2_NAME: "Sam",
      LUNCH_PROGRAM_NAME: "Hot Lunch",
      DEFAULT_TIMEZONE: "America/New_York",
    });
    const ctx = makeExecCtx();

    const res = await defaultHandler.fetch(
      new Request(`https://calendar.example.test/v/${customEnv.VIEW_TOKEN}`),
      customEnv,
      ctx,
    );
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain("Miller Board");
    expect(html).toContain("Leo");
    expect(html).toContain("Alex");
    expect(html).toContain("Sam");
    expect(html).toContain("Hot Lunch");
    expect(html).toContain("America/New_York");
    expect(html).toContain("Switch back to New York");
  });
});

describe("OAuth protection & Google allowlist", () => {
  it("returns 401 Bearer challenge on unauthenticated /mcp and serves discovery metadata", async () => {
    const env = makeEnv();
    const ctx = makeExecCtx();

    const mcpRes = await worker.fetch(
      new Request("https://calendar.example.test/mcp", { method: "POST" }),
      env,
      ctx,
    );
    expect(mcpRes.status).toBe(401);
    expect(mcpRes.headers.get("WWW-Authenticate")).toContain("Bearer");

    const metaRes = await worker.fetch(
      new Request(
        "https://calendar.example.test/.well-known/oauth-authorization-server",
      ),
      env,
      ctx,
    );
    expect(metaRes.status).toBe(200);
    const meta = (await metaRes.json()) as {
      authorization_endpoint: string;
      token_endpoint: string;
      registration_endpoint: string;
    };
    expect(meta.authorization_endpoint).toBe(
      "https://calendar.example.test/authorize",
    );
    expect(meta.token_endpoint).toBe(
      "https://calendar.example.test/oauth/token",
    );
    expect(meta.registration_endpoint).toBe(
      "https://calendar.example.test/oauth/register",
    );
  });

  it("redirects /authorize to Google and enforces ALLOWED_EMAILS on /callback", async () => {
    const mockAuthRequest = {
      responseType: "code",
      clientId: "client-1",
      redirectUri: "https://claude.ai/api/mcp/auth_callback",
      scope: ["calendar"],
      state: "claude-state-1",
      codeChallenge: "abc",
      codeChallengeMethod: "S256",
    };

    const completeAuthorization = vi.fn(async () => ({
      redirectTo: "https://claude.ai/api/mcp/auth_callback?code=issued-code&state=claude-state-1",
    }));

    const env = makeEnv({
      OAUTH_PROVIDER: {
        parseAuthRequest: vi.fn(async () => mockAuthRequest),
        completeAuthorization,
      } as unknown as Env["OAUTH_PROVIDER"],
    });
    const ctx = makeExecCtx();

    // 1. /authorize redirects to accounts.google.com
    const authRes = await defaultHandler.fetch(
      new Request("https://calendar.example.test/authorize?client_id=client-1"),
      env,
      ctx,
    );
    expect(authRes.status).toBe(302);
    const googleUrl = new URL(authRes.headers.get("Location")!);
    expect(googleUrl.origin).toBe("https://accounts.google.com");
    const state = googleUrl.searchParams.get("state")!;
    expect(state).toBeTruthy();

    // 2. Unauthorized Google user is rejected with 403
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("oauth2.googleapis.com/token")) {
          return Response.json({ access_token: "g-tok" });
        }
        return Response.json({
          email: "stranger@example.com",
          email_verified: true,
          name: "Stranger",
        });
      }),
    );

    const denyRes = await defaultHandler.fetch(
      new Request(
        `https://calendar.example.test/callback?code=g-code&state=${state}`,
      ),
      env,
      ctx,
    );
    expect(denyRes.status).toBe(403);
    expect(completeAuthorization).not.toHaveBeenCalled();

    // 3. Re-authorize and sign in as allowed user (Mommy)
    const authRes2 = await defaultHandler.fetch(
      new Request("https://calendar.example.test/authorize?client_id=client-1"),
      env,
      ctx,
    );
    const state2 = new URL(authRes2.headers.get("Location")!).searchParams.get(
      "state",
    )!;

    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("oauth2.googleapis.com/token")) {
          return Response.json({ access_token: "g-tok-2" });
        }
        return Response.json({
          email: "Mommy@Example.com",
          email_verified: true,
          name: "Mommy Name",
        });
      }),
    );

    const allowRes = await defaultHandler.fetch(
      new Request(
        `https://calendar.example.test/callback?code=g-code-2&state=${state2}`,
      ),
      env,
      ctx,
    );
    expect(allowRes.status).toBe(302);
    expect(allowRes.headers.get("Location")).toBe(
      "https://claude.ai/api/mcp/auth_callback?code=issued-code&state=claude-state-1",
    );
    expect(completeAuthorization).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "mommy@example.com",
        props: {
          email: "mommy@example.com",
          name: "Mommy Name",
          actorLabel: "Mommy",
        },
      }),
    );
  });
});
