import { describe, expect, it } from "vitest";
import { resolveFamilyConfig } from "../src/config";
import { renderCalendarHtml } from "../src/ui/calendar";
import { SUN_JS, SUNSET_ELEVATION_DEG } from "../src/ui/sun";
import type { WeekScheduleResponse } from "../src/types";

const solarElevationDeg = new Function(`${SUN_JS}; return solarElevationDeg;`)() as (
  ms: number,
  lat: number,
  lon: number,
) => number;

const SF = { lat: 37.7749, lon: -122.4194 };

// Minute-by-minute scan of one local day, returning "HH:MM" sunrise and sunset.
function sunTimes(localMidnightUtcMs: number): { rise: string; set: string } {
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  let rise = "";
  let set = "";
  let prevUp = solarElevationDeg(localMidnightUtcMs, SF.lat, SF.lon) >= SUNSET_ELEVATION_DEG;
  for (let m = 1; m < 1440; m++) {
    const up = solarElevationDeg(localMidnightUtcMs + m * 60_000, SF.lat, SF.lon) >= SUNSET_ELEVATION_DEG;
    if (up && !prevUp) rise = fmt(m);
    if (!up && prevUp) set = fmt(m);
    prevUp = up;
  }
  return { rise, set };
}

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

describe("sunset/sunrise dark theme", () => {
  // Published San Francisco times (US Naval Observatory), local clock time.
  it.each([
    ["2026-12-06T08:00:00Z", "07:11", "16:51"], // PST
    ["2026-06-21T07:00:00Z", "05:48", "20:35"], // PDT
  ])("matches published sunrise/sunset within 2 minutes for %s", (midnight, rise, set) => {
    const got = sunTimes(Date.parse(midnight));
    expect(Math.abs(minutes(got.rise) - minutes(rise))).toBeLessThanOrEqual(2);
    expect(Math.abs(minutes(got.set) - minutes(set))).toBeLessThanOrEqual(2);
  });

  it("defaults to San Francisco coordinates only for the default home timezone", () => {
    expect(resolveFamilyConfig({})).toMatchObject({ homeLatitude: 37.7749, homeLongitude: -122.4194 });
    expect(resolveFamilyConfig({ DEFAULT_TIMEZONE: "Europe/London" })).toMatchObject({
      homeLatitude: null,
      homeLongitude: null,
    });
    expect(
      resolveFamilyConfig({ DEFAULT_TIMEZONE: "Europe/London", HOME_LATITUDE: "51.5", HOME_LONGITUDE: "-0.12" }),
    ).toMatchObject({ homeLatitude: 51.5, homeLongitude: -0.12 });
    // Out-of-range or partial coordinates fall back to the default rule.
    expect(resolveFamilyConfig({ HOME_LATITUDE: "95", HOME_LONGITUDE: "10" })).toMatchObject({
      homeLatitude: 37.7749,
    });
  });

  it("inlines the theme script with the configured coordinates", () => {
    const data = {
      meta: { weekStart: "2026-11-30", weekEnd: "2026-12-06", todaySf: "2026-12-06" },
      days: [],
    } as unknown as WeekScheduleResponse;
    const html = renderCalendarHtml(
      data,
      "token",
      resolveFamilyConfig({ HOME_LATITUDE: "40.7", HOME_LONGITUDE: "-74" }),
    );
    expect(html).toContain("function solarElevationDeg(ms, lat, lon)");
    expect(html).toContain('"latitude":40.7,"longitude":-74');
    // The theme script runs in <head>, before the body paints.
    expect(html.indexOf("window.FamilyCalTheme")).toBeLessThan(html.indexOf("<body"));
  });
});
