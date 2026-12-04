import { describe, expect, it } from "vitest";
import {
  addDays,
  formatTimeInTz,
  getDayOfWeekIso,
  getMondayOfWeek,
  isValidDate,
  isValidTime,
  normalizeDaysOfWeek,
} from "../src/dates";

describe("date helpers", () => {
  it("validates calendar dates and 24h times", () => {
    expect(isValidDate("2026-12-03")).toBe(true);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2024-02-29")).toBe(true);
    expect(isValidDate("12-03-2026")).toBe(false);

    expect(isValidTime("00:00")).toBe(true);
    expect(isValidTime("16:30")).toBe(true);
    expect(isValidTime("23:59")).toBe(true);
    expect(isValidTime("24:00")).toBe(false);
    expect(isValidTime("4:30")).toBe(false);
  });

  it("computes ISO weekdays and Mon-Sun week start", () => {
    // 2026-12-03 is a Thursday
    expect(getDayOfWeekIso("2026-12-03")).toBe(4);
    expect(getMondayOfWeek("2026-12-03")).toBe("2026-11-30");
    // Sunday maps back to Monday of the same Mon-Sun week
    expect(getDayOfWeekIso("2026-12-06")).toBe(7);
    expect(getMondayOfWeek("2026-12-06")).toBe("2026-11-30");
    // Monday maps to itself
    expect(getMondayOfWeek("2026-11-30")).toBe("2026-11-30");
    expect(addDays("2026-11-30", 6)).toBe("2026-12-06");
  });

  it("normalizes weekday inputs", () => {
    expect(normalizeDaysOfWeek(["thu", "tue", "Thu"])).toEqual([2, 4]);
    expect(normalizeDaysOfWeek([5, 1, "wed"])).toEqual([1, 3, 5]);
    expect(() => normalizeDaysOfWeek([])).toThrow();
    expect(() => normalizeDaysOfWeek(["funday"])).toThrow();
  });
});

describe("timezone conversions from San Francisco", () => {
  it("keeps SF time unchanged", () => {
    const res = formatTimeInTz("2026-12-03", "16:30", "America/Los_Angeles");
    expect(res.displayTime).toBe("4:30 PM");
    expect(res.dayOffset).toBe(0);
    expect(res.sfTime).toBe("4:30 PM");
  });

  it("converts PST -> EST (Detroit, +3h) and PST -> GMT (London, +8h) in winter", () => {
    // 2026-12-03 16:30 SF (PST, UTC-8) => 19:30 Detroit (EST, UTC-5), 00:30 next day London (GMT, UTC+0)
    const detroit = formatTimeInTz("2026-12-03", "16:30", "America/Detroit");
    expect(detroit.displayTime).toBe("7:30 PM");
    expect(detroit.dayOffset).toBe(0);

    const london = formatTimeInTz("2026-12-03", "16:30", "Europe/London");
    expect(london.displayTime).toBe("12:30 AM");
    expect(london.targetDate).toBe("2026-12-04");
    expect(london.dayOffset).toBe(1);
    expect(london.sfTime).toBe("4:30 PM");
  });

  it("handles the March US-DST vs UK-GMT gap week accurately", () => {
    // On 2026-03-18: US is on PDT (UTC-7) and EDT (UTC-4), while UK is still on GMT (UTC+0) -> +7h to London!
    const detroit = formatTimeInTz("2026-03-18", "16:00", "America/Detroit");
    expect(detroit.displayTime).toBe("7:00 PM");
    expect(detroit.dayOffset).toBe(0);

    const london = formatTimeInTz("2026-03-18", "16:00", "Europe/London");
    expect(london.displayTime).toBe("11:00 PM");
    expect(london.targetDate).toBe("2026-03-18");
    expect(london.dayOffset).toBe(0);

    // 17:30 PDT -> 00:30 GMT (+1 day)
    const londonLate = formatTimeInTz("2026-03-18", "17:30", "Europe/London");
    expect(londonLate.displayTime).toBe("12:30 AM");
    expect(londonLate.dayOffset).toBe(1);
  });

  it("handles summer PDT -> BST (+8h) cleanly", () => {
    const londonSummer = formatTimeInTz("2026-07-15", "16:30", "Europe/London");
    expect(londonSummer.displayTime).toBe("12:30 AM");
    expect(londonSummer.dayOffset).toBe(1);
  });
});
