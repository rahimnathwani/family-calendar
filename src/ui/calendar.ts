import { escapeHtml } from "../auth";
import { resolveFamilyConfig, type FamilyConfig } from "../config";
import type { WeekScheduleResponse } from "../types";
import { SUN_JS, SUNSET_ELEVATION_DEG } from "./sun";
import { STYLES_VERSION } from "../generated/styles";

export const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <rect width="128" height="128" rx="28" fill="#0284c7"/>
  <rect x="16" y="24" width="96" height="88" rx="18" fill="#ffffff"/>
  <path d="M16 42a18 18 0 0 1 18-18h60a18 18 0 0 1 18 18v12H16V42z" fill="#0369a1"/>
  <rect x="38" y="14" width="10" height="20" rx="5" fill="#e0f2fe"/>
  <rect x="80" y="14" width="10" height="20" rx="5" fill="#e0f2fe"/>
  <circle cx="40" cy="74" r="10" fill="#0284c7"/>
  <circle cx="64" cy="74" r="10" fill="#e11d48"/>
  <circle cx="88" cy="74" r="10" fill="#f97316"/>
  <rect x="30" y="92" width="68" height="10" rx="5" fill="#e2e8f0"/>
</svg>`;

export function renderManifestJson(
  viewToken: string,
  config: FamilyConfig = resolveFamilyConfig({}),
): string {
  const encodedToken = encodeURIComponent(viewToken);
  return JSON.stringify(
    {
      name: config.calendarTitle,
      short_name: config.calendarTitle.slice(0, 12),
      description: `At-a-glance family calendar for ${config.childName}, ${config.parent1Name}, and ${config.parent2Name}`,
      start_url: `/v/${encodedToken}`,
      scope: `/v/${encodedToken}`,
      display: "standalone",
      background_color: "#f8fafc",
      theme_color: "#ffffff",
      icons: [
        {
          src: "/icon.svg",
          sizes: "any",
          type: "image/svg+xml",
          purpose: "any maskable",
        },
      ],
    },
    null,
    2,
  );
}

export function renderCalendarHtml(
  initialData: WeekScheduleResponse,
  viewToken: string,
  config: FamilyConfig = resolveFamilyConfig({}),
): string {
  const encodedToken = encodeURIComponent(viewToken);
  const safeDataJson = JSON.stringify(initialData).replace(/</g, "\\u003c");
  const safeTzJson = JSON.stringify(config.timezones).replace(/</g, "\\u003c");
  const safeConfigJson = JSON.stringify({
    childName: config.childName,
    childInitial: config.childInitial,
    parent1Name: config.parent1Name,
    parent1Initial: config.parent1Initial,
    parent2Name: config.parent2Name,
    parent2Initial: config.parent2Initial,
    lunchProgramName: config.lunchProgramName,
    homeTimezone: config.homeTimezone,
    homeCityName: config.homeCityName,
    homeShortName: config.homeShortName,
  }).replace(/</g, "\\u003c");
  const safeThemeJson = JSON.stringify({
    latitude: config.homeLatitude,
    longitude: config.homeLongitude,
    sunsetElevation: SUNSET_ELEVATION_DEG,
  });

  const tzOptionsHtml = config.timezones
    .map((tz) => `<option value="${escapeHtml(tz.id)}">${escapeHtml(tz.label)}</option>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-status-bar-style" content="default" />
  <meta name="apple-mobile-web-app-title" content="${escapeHtml(config.calendarTitle)}" />
  <title>${escapeHtml(config.calendarTitle)}</title>
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <link rel="apple-touch-icon" href="/icon.svg" />
  <link rel="manifest" href="/v/${encodedToken}/manifest.json" />
  <link rel="stylesheet" href="/styles.css?v=${STYLES_VERSION}" />
  <script>
    // Dark theme from sunset to sunrise at home; ?theme=dark or ?theme=light forces one.
    (function () {
      ${SUN_JS}
      var THEME = ${safeThemeJson};
      var forced = null;
      try {
        var t = new URLSearchParams(location.search).get("theme");
        if (t === "dark" || t === "light") forced = t;
      } catch (_) {}
      function isNight() {
        if (forced) return forced === "dark";
        if (THEME.latitude === null || THEME.longitude === null) return false;
        return solarElevationDeg(Date.now(), THEME.latitude, THEME.longitude) < THEME.sunsetElevation;
      }
      window.FamilyCalTheme = {
        isDark: function () {
          return document.documentElement.classList.contains("dark");
        },
        // Returns true when the theme changed.
        apply: function () {
          var dark = isNight();
          var changed = dark !== this.isDark();
          document.documentElement.classList.toggle("dark", dark);
          return changed;
        },
      };
      window.FamilyCalTheme.apply();
    })();
  </script>
</head>
<body class="min-h-screen bg-slate-100 text-slate-900 selection:bg-sky-200 dark:bg-slate-950 dark:text-slate-100 dark:selection:bg-sky-800">
  <!-- Tailwind safelist for person & state styling rendered in client script -->
  <div class="hidden bg-sky-50 border-sky-200 border-l-sky-600 text-sky-950 text-sky-700 bg-sky-600 bg-rose-50 border-rose-200 border-l-rose-600 text-rose-950 text-rose-700 bg-rose-600 bg-amber-50 border-amber-300 border-l-orange-500 text-orange-950 text-orange-700 bg-orange-500 bg-emerald-50 border-emerald-300 text-emerald-900 bg-violet-50 border-violet-200 text-violet-900 bg-slate-50 bg-slate-50/80 border-slate-200 border-slate-200/90 border-slate-300 border-slate-900 bg-slate-900 text-slate-900 text-slate-800 text-slate-700 text-slate-500 ring-2 ring-slate-900 shadow-md bg-amber-400 text-amber-950 border-amber-500 ring-amber-400 relative overflow-hidden pl-3.5 w-1 flex-col gap-1 flex-1 h-5 w-5 text-[10px] inset-y-0 left-0"></div>

  <div id="board-root" class="mx-auto flex max-w-[1600px] flex-col px-1.5 py-1.5 sm:px-2 sm:py-2">
    <!-- Top Header -->
    <header class="border border-slate-200 bg-white px-2.5 py-2 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <!-- Brand + Week Range -->
        <div class="flex flex-wrap items-center gap-2">
          <div class="flex items-center gap-2.5">
            <img src="/icon.svg" alt="" class="h-9 w-9 rounded-xl shadow-xs" />
            <div>
              <h1 class="text-lg font-bold tracking-tight text-slate-900 sm:text-xl dark:text-slate-100">${escapeHtml(config.calendarTitle)}</h1>
              <p id="week-range-label" class="text-xs font-medium text-slate-500 sm:text-sm dark:text-slate-400"></p>
            </div>
          </div>

          <!-- Navigation Controls -->
          <div class="flex items-center gap-0.5 bg-slate-100 p-0.5 dark:bg-slate-800">
            <button id="btn-prev" type="button" aria-label="Previous 7 days"
              class="px-2 py-1 text-sm font-semibold text-slate-700 transition hover:bg-white hover:shadow-xs active:scale-95 dark:text-slate-300 dark:hover:bg-slate-700">
              &lsaquo;
            </button>
            <button id="btn-this-week" type="button"
              class="px-2 py-1 text-xs font-semibold transition sm:text-sm">
              Today
            </button>
            <button id="btn-next-week" type="button"
              class="px-2 py-1 text-xs font-semibold transition sm:text-sm">
              Next 7 Days
            </button>
            <button id="btn-next" type="button" aria-label="Next 7 days"
              class="px-2 py-1 text-sm font-semibold text-slate-700 transition hover:bg-white hover:shadow-xs active:scale-95 dark:text-slate-300 dark:hover:bg-slate-700">
              &rsaquo;
            </button>
          </div>
        </div>

        <!-- Legend + Timezone Dropdown + Sync Info -->
        <div class="flex flex-wrap items-center gap-2">
          <!-- Person Color Legend -->
          <div class="flex items-center gap-1.5 border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
            <span class="inline-flex items-center gap-1.5 text-sky-900 dark:text-sky-300">
              <span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-[11px] font-bold text-white">${escapeHtml(config.childInitial)}</span>
              ${escapeHtml(config.childName)}
            </span>
            <span class="text-slate-300 dark:text-slate-600">&middot;</span>
            <span class="inline-flex items-center gap-1.5 text-rose-900 dark:text-rose-300">
              <span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-rose-600 text-[11px] font-bold text-white">${escapeHtml(config.parent1Initial)}</span>
              ${escapeHtml(config.parent1Name)}
            </span>
            <span class="text-slate-300 dark:text-slate-600">&middot;</span>
            <span class="inline-flex items-center gap-1.5 text-orange-900 dark:text-orange-300">
              <span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-orange-500 text-[11px] font-bold text-white">${escapeHtml(config.parent2Initial)}</span>
              ${escapeHtml(config.parent2Name)}
            </span>
          </div>

          <!-- Timezone Selector -->
          <label class="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
            <span class="sr-only">Viewing timezone</span>
            <select id="tz-select" aria-label="Viewing timezone"
              class="border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 shadow-xs outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:focus:ring-sky-800">
              ${tzOptionsHtml}
            </select>
          </label>

          <!-- Updated indicator -->
          <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span id="live-clock" class="font-semibold text-slate-700 dark:text-slate-300"></span>
            <span class="text-slate-300 dark:text-slate-600">&middot;</span>
            <span id="updated-label">Synced</span>
          </div>
        </div>
      </div>
    </header>

    <!-- Prominent Non-San Francisco Timezone Warning Banner -->
    <div id="tz-warning-banner" class="mt-1.5 hidden border-2 border-amber-500 bg-amber-300 px-4 py-3 text-amber-950 shadow-md">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-start gap-3">
          <span class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-950 text-sm font-black text-amber-300">!</span>
          <div>
            <div id="tz-banner-title" class="text-sm font-extrabold uppercase tracking-wide sm:text-base"></div>
            <div id="tz-banner-detail" class="text-xs font-semibold text-amber-900 sm:text-sm"></div>
          </div>
        </div>
        <button id="btn-reset-sf" type="button"
          class="bg-amber-950 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-slate-900 active:scale-95 sm:text-sm">
          Switch back to ${escapeHtml(config.homeCityName)}
        </button>
      </div>
    </div>

    <!-- 7-Day Mon-Sun Board -->
    <main id="calendar-grid" class="mt-1.5 grid flex-1 grid-cols-1 md:grid-cols-2 lg:grid-cols-7"></main>

    <!-- Quiet Footer -->
    <footer class="mt-1 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-400 dark:text-slate-500">
      <span>7 days from the first column &middot; Home timezone: ${escapeHtml(config.homeLabel)}</span>
      <span id="footer-sync-status">Auto-refreshes every 2 minutes</span>
    </footer>
  </div>

  <script>
    (function () {
      const VIEW_TOKEN = ${JSON.stringify(encodedToken)};
      const PAGE_VERSION = ${JSON.stringify(PAGE_VERSION)};
      const FAMILY = ${safeConfigJson};
      const HOME_TZ = FAMILY.homeTimezone;
      const TZ_STORAGE_KEY = "family_cal_timezone_v1";
      const TIMEZONES = ${safeTzJson};
      let scheduleData = ${safeDataJson};
      let currentWeekStart = scheduleData.meta.weekStart;
      let selectedTz = HOME_TZ;

      try {
        const saved = localStorage.getItem(TZ_STORAGE_KEY);
        if (saved && TIMEZONES.some((t) => t.id === saved)) {
          selectedTz = saved;
        }
      } catch (_) {}

      const tzSelect = document.getElementById("tz-select");
      tzSelect.value = selectedTz;

      function escapeHtml(str) {
        return String(str ?? "")
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#39;");
      }

      function addDaysStr(dateStr, days) {
        const [y, m, d] = dateStr.split("-").map(Number);
        const dt = new Date(Date.UTC(y, m - 1, d + days));
        return (
          dt.getUTCFullYear() +
          "-" +
          String(dt.getUTCMonth() + 1).padStart(2, "0") +
          "-" +
          String(dt.getUTCDate()).padStart(2, "0")
        );
      }

      function getDatePartsInTz(utcMs, tz) {
        const fmt = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          hour12: false,
        });
        const map = {};
        for (const p of fmt.formatToParts(new Date(utcMs))) {
          if (p.type !== "literal") map[p.type] = p.value;
        }
        let hour = Number(map.hour);
        if (hour === 24) hour = 0;
        return {
          year: Number(map.year),
          month: Number(map.month),
          day: Number(map.day),
          hour,
          minute: Number(map.minute),
          second: Number(map.second),
        };
      }

      function sfLocalToUtcMs(dateStr, timeStr) {
        const [year, month, day] = dateStr.split("-").map(Number);
        const [hour, minute] = timeStr.split(":").map(Number);
        const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
        let guess = targetAsUtc;
        for (let i = 0; i < 3; i++) {
          const p = getDatePartsInTz(guess, HOME_TZ);
          const renderedAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
          const diff = targetAsUtc - renderedAsUtc;
          guess += diff;
          if (diff === 0) break;
        }
        return guess;
      }

      function formatClock(hour, minute) {
        const period = hour >= 12 ? "PM" : "AM";
        const h12 = hour % 12 === 0 ? 12 : hour % 12;
        return h12 + ":" + String(minute).padStart(2, "0") + "\u00a0" + period;
      }

      // "9:00 AM – 10:00 AM" -> "9:00 – 10:00 AM" when both ends share AM/PM.
      function formatRange(start, end) {
        const sp = start.slice(-3);
        if (sp === end.slice(-3) && (sp === "\u00a0AM" || sp === "\u00a0PM")) {
          return start.slice(0, -3) + " – " + end;
        }
        return start + " – " + end;
      }

      function convertSfTime(dateStr, timeStr, targetTz) {
        const [sfH, sfM] = timeStr.split(":").map(Number);
        const sfTime = formatClock(sfH, sfM);
        if (targetTz === HOME_TZ) {
          return { displayTime: sfTime, dayOffset: 0, targetDateLabel: "", sfTime };
        }
        const utcMs = sfLocalToUtcMs(dateStr, timeStr);
        const p = getDatePartsInTz(utcMs, targetTz);
        const [sy, sm, sd] = dateStr.split("-").map(Number);
        const sfMidnight = Date.UTC(sy, sm - 1, sd);
        const targetMidnight = Date.UTC(p.year, p.month - 1, p.day);
        const dayOffset = Math.round((targetMidnight - sfMidnight) / 86400000);
        const targetDateLabel = new Intl.DateTimeFormat("en-US", {
          timeZone: "UTC",
          weekday: "short",
          month: "short",
          day: "numeric",
        }).format(new Date(targetMidnight));
        return {
          displayTime: formatClock(p.hour, p.minute),
          dayOffset,
          targetDateLabel,
          sfTime,
        };
      }

      function formatNowInTz(tz) {
        const now = new Date();
        const formatted = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          weekday: "short",
          hour: "numeric",
          minute: "2-digit",
          hour12: true,
        }).format(now);
        const parts = new Intl.DateTimeFormat("en-US", {
          timeZone: tz,
          timeZoneName: "short",
        }).formatToParts(now);
        const abbrev = (parts.find((p) => p.type === "timeZoneName") || {}).value || "";
        return { formatted, abbrev };
      }

      function formatRelativeUpdated(isoStr, by) {
        if (!isoStr) return "Ready";
        const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(isoStr)) / 1000));
        let ago = "just now";
        if (diffSec >= 86400) ago = Math.floor(diffSec / 86400) + "d ago";
        else if (diffSec >= 3600) ago = Math.floor(diffSec / 3600) + "h ago";
        else if (diffSec >= 60) ago = Math.floor(diffSec / 60) + "m ago";
        return by ? "Updated " + ago + " by " + by : "Updated " + ago;
      }

      function formatWeekRangeLabel(startStr, endStr) {
        const [sy, sm, sd] = startStr.split("-").map(Number);
        const [ey, em, ed] = endStr.split("-").map(Number);
        const s = new Date(Date.UTC(sy, sm - 1, sd));
        const e = new Date(Date.UTC(ey, em - 1, ed));
        const sameMonth = sy === ey && sm === em;
        const sFmt = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(s);
        // Built by hand for the same month: Firefox renders {day, year} without a month
        // as "2026 (day: 12)".
        const eFmt = sameMonth
          ? ed + ", " + ey
          : new Intl.DateTimeFormat("en-US", {
              timeZone: "UTC",
              month: "short",
              day: "numeric",
              year: "numeric",
            }).format(e);
        return sFmt + " – " + eFmt;
      }

      const PERSON_STYLES = {
        rami: {
          label: FAMILY.childName,
          initial: FAMILY.childInitial,
          card: "bg-sky-50 border-sky-200 border-l-sky-600 text-sky-950 dark:bg-sky-950/70 dark:border-sky-700 dark:border-l-sky-500 dark:text-sky-100",
          timeText: "text-sky-700 dark:text-sky-300",
          badge: "bg-sky-600 text-white",
          barBg: "bg-sky-600",
          pastelHex: "#d8f0fe",
          pastelDarkHex: "#0b3550",
        },
        daddy: {
          label: FAMILY.parent1Name,
          initial: FAMILY.parent1Initial,
          card: "bg-rose-50 border-rose-200 border-l-rose-600 text-rose-950 dark:bg-rose-950/70 dark:border-rose-700 dark:border-l-rose-500 dark:text-rose-100",
          timeText: "text-rose-700 dark:text-rose-300",
          badge: "bg-rose-600 text-white",
          barBg: "bg-rose-600",
          pastelHex: "#ffd6dc",
          pastelDarkHex: "#4a1626",
        },
        mommy: {
          label: FAMILY.parent2Name,
          initial: FAMILY.parent2Initial,
          card: "bg-amber-50 border-amber-300 border-l-orange-500 text-orange-950 dark:bg-orange-950/70 dark:border-orange-700 dark:border-l-orange-500 dark:text-orange-100",
          timeText: "text-orange-700 dark:text-orange-300",
          badge: "bg-orange-500 text-white",
          barBg: "bg-orange-500",
          pastelHex: "#ffe0b8",
          pastelDarkHex: "#4a2a0e",
        },
      };

      function resolveItemPeople(item) {
        if (Array.isArray(item.people) && item.people.length > 0) {
          return item.people.filter((p) => PERSON_STYLES[p]);
        }
        if (item.person === "family") return ["rami", "daddy", "mommy"];
        return PERSON_STYLES[item.person] ? [item.person] : ["rami"];
      }

      function pastelOf(person) {
        const st = PERSON_STYLES[person];
        return window.FamilyCalTheme.isDark() ? st.pastelDarkHex : st.pastelHex;
      }

      function buildDiagonalBackground(people) {
        if (people.length === 2) {
          const cA = pastelOf(people[0]);
          const cB = pastelOf(people[1]);
          return (
            "background-image: repeating-linear-gradient(135deg, " +
            cA +
            " 0px, " +
            cA +
            " 34px, " +
            cB +
            " 34px, " +
            cB +
            " 68px);"
          );
        }
        if (people.length >= 3) {
          const cA = pastelOf(people[0]);
          const cB = pastelOf(people[1]);
          const cC = pastelOf(people[2]);
          return (
            "background-image: repeating-linear-gradient(135deg, " +
            cA +
            " 0px, " +
            cA +
            " 28px, " +
            cB +
            " 28px, " +
            cB +
            " 56px, " +
            cC +
            " 56px, " +
            cC +
            " 84px);"
          );
        }
        return "";
      }

      function renderPersonBadges(people, muted) {
        if (people.length > 1) {
          const groupTitle = people.map((p) => PERSON_STYLES[p].label).join(", ");
          return (
            '<div title="' +
            escapeHtml(groupTitle) +
            '" class="float-right ml-1 flex gap-0.5">' +
            people
              .map((p) => {
                const st = PERSON_STYLES[p];
                const bg = muted ? "bg-slate-300 text-white dark:bg-slate-600 dark:text-slate-300" : st.badge;
                return (
                  '<span title="' +
                  st.label +
                  '" class="inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold shadow-2xs ' +
                  bg +
                  '">' +
                  st.initial +
                  "</span>"
                );
              })
              .join("") +
            "</div>"
          );
        }
        const style = PERSON_STYLES[people[0]] || PERSON_STYLES.rami;
        const bg = muted ? "bg-slate-300 text-white dark:bg-slate-600 dark:text-slate-300" : style.badge;
        return (
          '<span title="' +
          style.label +
          '" class="float-right ml-1 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold shadow-2xs ' +
          bg +
          '">' +
          style.initial +
          "</span>"
        );
      }

      function categoryIcon(cat) {
        if (cat === "medical") return "🩺 ";
        if (cat === "school") return "🎒 ";
        return "";
      }

      function renderTimezoneState() {
        const isNonSf = selectedTz !== HOME_TZ;
        const banner = document.getElementById("tz-warning-banner");
        const tzInfo = TIMEZONES.find((t) => t.id === selectedTz) || TIMEZONES[0];
        const activeNow = formatNowInTz(selectedTz);
        const sfNow = formatNowInTz(HOME_TZ);

        document.getElementById("live-clock").textContent =
          activeNow.formatted + " " + activeNow.abbrev;

        if (isNonSf) {
          tzSelect.className =
            "border-2 border-amber-500 bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-amber-950 shadow-sm outline-none transition focus:ring-2 focus:ring-amber-400 sm:text-sm";
          banner.classList.remove("hidden");
          document.getElementById("tz-banner-title").textContent =
            "Viewing in " + tzInfo.cityName + " time (" + activeNow.abbrev + ") — Not " + FAMILY.homeCityName;
          document.getElementById("tz-banner-detail").textContent =
            "Now " + activeNow.formatted + " in " + tzInfo.cityName + " (" + sfNow.formatted + " " + sfNow.abbrev + " in " + FAMILY.homeCityName + "). Columns stay on " + FAMILY.homeShortName + " days with times converted.";
        } else {
          tzSelect.className =
            "border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 shadow-xs outline-none transition focus:border-sky-500 focus:ring-2 focus:ring-sky-200 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:focus:ring-sky-800";
          banner.classList.add("hidden");
        }
      }

      function renderNavButtons() {
        const today = scheduleData.meta.todaySf;
        const nextStart = addDaysStr(today, 7);
        const btnThis = document.getElementById("btn-this-week");
        const btnNext = document.getElementById("btn-next-week");
        const activeCls = "bg-white px-2 py-1 text-xs font-bold text-slate-900 shadow-xs sm:text-sm dark:bg-slate-700 dark:text-slate-100";
        const idleCls = "px-2 py-1 text-xs font-semibold text-slate-600 transition hover:bg-white/70 sm:text-sm dark:text-slate-400 dark:hover:bg-slate-700/70";
        btnThis.className = currentWeekStart === today ? activeCls : idleCls;
        btnNext.className = currentWeekStart === nextStart ? activeCls : idleCls;
      }

      function renderBoard() {
        renderTimezoneState();
        renderNavButtons();

        document.getElementById("week-range-label").textContent = formatWeekRangeLabel(
          scheduleData.meta.weekStart,
          scheduleData.meta.weekEnd,
        );
        document.getElementById("updated-label").textContent = formatRelativeUpdated(
          scheduleData.meta.lastUpdatedAt,
          scheduleData.meta.lastUpdatedBy,
        );

        const isNonSf = selectedTz !== HOME_TZ;
        const grid = document.getElementById("calendar-grid");

        grid.innerHTML = scheduleData.days
          .map((day) => {
            const [y, m, d] = day.date.split("-").map(Number);
            const dt = new Date(Date.UTC(y, m - 1, d));
            const weekdayName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short" }).format(dt);
            const monthShort = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short" }).format(dt);

            const colRing = day.isToday
              ? "relative z-10 ring-2 ring-inset ring-slate-900 bg-white border-slate-900 dark:ring-slate-300 dark:border-slate-300 dark:bg-slate-900"
              : "border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900";

            const dayNumCircle = day.isToday
              ? "inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-900 text-base font-extrabold text-white shadow-xs dark:bg-slate-100 dark:text-slate-900"
              : "inline-flex h-8 w-8 items-center justify-center rounded-full text-base font-extrabold text-slate-800 dark:text-slate-200";

            const awayHtml = day.away
              .map((t) => {
                const isDaddy = t.person === "daddy";
                const pillCls = isDaddy
                  ? "bg-rose-600 text-white"
                  : "bg-orange-500 text-white";
                const who = isDaddy ? FAMILY.parent1Name + " away" : FAMILY.parent2Name + " away";
                const label = t.label ? " · " + escapeHtml(t.label) : "";
                const titleAttr = t.notes ? ' title="' + escapeHtml(t.notes) + '"' : "";
                return (
                  '<div class="flex items-center gap-1 border border-black/15 px-1.5 py-1 text-xs font-bold ' +
                  pillCls +
                  '"' +
                  titleAttr +
                  '>' +
                  '<span aria-hidden="true">✈</span>' +
                  '<span class="truncate">' +
                  escapeHtml(who) +
                  label +
                  "</span>" +
                  "</div>"
                );
              })
              .join("");

            let lunchHtml = "";
            if (day.lunch) {
              const notePart = day.lunch.note ? " · " + escapeHtml(day.lunch.note) : "";
              if (day.lunch.status === "school_foodies") {
                lunchHtml =
                  '<div class="border border-emerald-300 bg-emerald-50 px-1.5 py-1 text-xs font-bold text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-200">' +
                  "🍱 No packed lunch · " +
                  escapeHtml(FAMILY.lunchProgramName) +
                  notePart +
                  "</div>";
              } else if (day.lunch.status === "no_school") {
                lunchHtml =
                  '<div class="border border-violet-200 bg-violet-50 px-1.5 py-1 text-xs font-bold text-violet-900 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200">' +
                  "🏫 No school" +
                  notePart +
                  "</div>";
              } else if (day.lunch.status === "packed") {
                lunchHtml =
                  '<div class="border border-slate-200 bg-slate-50 px-1.5 py-1 text-xs font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300">' +
                  "🥪 Packed lunch" +
                  notePart +
                  "</div>";
              }
            }

            const itemsHtml =
              day.items.length === 0
                ? '<div class="flex flex-1 items-center justify-center px-1 py-6 text-center text-xs font-medium text-slate-400 dark:text-slate-500">No scheduled activities</div>'
                : day.items
                    .map((item) => {
                      const people = resolveItemPeople(item);
                      const isMulti = people.length > 1;
                      const singleStyle = PERSON_STYLES[people[0]] || PERSON_STYLES.rami;

                      let primaryTime = "All day";
                      let shiftBadge = "";
                      let sfHint = "";

                      if (item.start_time) {
                        const startConv = convertSfTime(day.date, item.start_time, selectedTz);
                        if (item.end_time) {
                          const endConv = convertSfTime(day.date, item.end_time, selectedTz);
                          primaryTime = formatRange(startConv.displayTime, endConv.displayTime);
                          sfHint = FAMILY.homeShortName + ": " + formatRange(startConv.sfTime, endConv.sfTime);
                        } else {
                          primaryTime = startConv.displayTime;
                          sfHint = FAMILY.homeShortName + ": " + startConv.sfTime;
                        }
                        if (isNonSf && startConv.dayOffset !== 0) {
                          const sign = startConv.dayOffset > 0 ? "+" : "";
                          shiftBadge =
                            '<span class="bg-amber-300 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-950">' +
                            sign +
                            startConv.dayOffset +
                            " day (" +
                            escapeHtml(startConv.targetDateLabel) +
                            ")</span>";
                        }
                      }

                      if (item.canceled) {
                        return (
                          '<div class="border border-dashed border-slate-300 bg-slate-50 p-1.5 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">' +
                          "<div>" +
                          '<div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">' +
                          '<div class="text-xs font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500">Canceled</div>' +
                          '<span class="ml-auto">' +
                          renderPersonBadges(people, true) +
                          "</span>" +
                          "</div>" +
                          '<div class="mt-0.5 text-sm font-semibold line-through">' +
                          escapeHtml(item.title) +
                          "</div>" +
                          '<div class="mt-0.5 text-xs">' +
                          escapeHtml(primaryTime) +
                          "</div>" +
                          (item.notes
                            ? '<div class="mt-1 text-xs text-slate-400 dark:text-slate-500">' + escapeHtml(item.notes) + "</div>"
                            : "") +
                          "</div>" +
                          "</div>"
                        );
                      }

                      const cardFrameCls = isMulti
                        ? "relative overflow-hidden border border-slate-300 py-1.5 pl-2.5 pr-1.5 text-slate-900 dark:border-slate-600 dark:text-slate-100"
                        : "border border-l-4 px-1.5 py-1.5 " + singleStyle.card;
                      const bgStyleAttr = isMulti
                        ? ' style="' + buildDiagonalBackground(people) + '"'
                        : "";
                      const multiAccentBar = isMulti
                        ? '<div class="absolute inset-y-0 left-0 flex w-1 flex-col" aria-hidden="true">' +
                          people
                            .map((p) => '<span class="flex-1 ' + PERSON_STYLES[p].barBg + '"></span>')
                            .join("") +
                          "</div>"
                        : "";
                      const timeTextCls = isMulti ? "text-slate-800 dark:text-slate-100" : singleStyle.timeText;

                      return (
                        '<div class="' +
                        cardFrameCls +
                        '"' +
                        bgStyleAttr +
                        ">" +
                        multiAccentBar +
                        '<div class="flow-root">' +
                        '<div class="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs leading-snug">' +
                        '<span class="whitespace-nowrap font-extrabold ' +
                        timeTextCls +
                        '">' +
                        escapeHtml(primaryTime) +
                        "</span>" +
                        shiftBadge +
                        "</div>" +
                        (isNonSf && item.start_time
                          ? '<div class="text-[11px] font-medium text-slate-500 dark:text-slate-400">' + escapeHtml(sfHint) + "</div>"
                          : "") +
                        '<div class="mt-0.5 text-sm font-bold leading-snug">' +
                        renderPersonBadges(people, false) +
                        categoryIcon(item.category) +
                        escapeHtml(item.title) +
                        "</div>" +
                        (item.location
                          ? '<div class="mt-0.5 text-xs font-medium opacity-80">📍 ' + escapeHtml(item.location) + "</div>"
                          : "") +
                        (item.notes
                          ? '<div class="mt-1 text-xs opacity-75">' + escapeHtml(item.notes) + "</div>"
                          : "") +
                        "</div>" +
                        "</div>"
                      );
                    })
                    .join("");

            return (
              '<section class="flex min-h-[300px] flex-col border-y border-r first:border-l ' +
              colRing +
              '">' +
              '<div class="flex items-center justify-between border-b border-slate-100 px-1.5 py-1.5 dark:border-slate-800">' +
              "<div>" +
              '<div class="text-xs font-bold uppercase tracking-wider ' +
              (day.isToday ? "text-slate-900 dark:text-slate-100" : "text-slate-500 dark:text-slate-400") +
              '">' +
              weekdayName +
              (day.isToday ? ' <span class="ml-1 rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] text-white dark:bg-slate-100 dark:text-slate-900">TODAY</span>' : "") +
              "</div>" +
              '<div class="text-xs font-medium text-slate-400 dark:text-slate-500">' +
              monthShort +
              "</div>" +
              "</div>" +
              '<span class="' +
              dayNumCircle +
              '">' +
              d +
              "</span>" +
              "</div>" +
              (awayHtml || lunchHtml
                ? '<div class="flex flex-col gap-px">' + awayHtml + lunchHtml + "</div>"
                : "") +
              '<div class="mt-px flex flex-1 flex-col gap-px">' +
              itemsHtml +
              "</div>" +
              "</section>"
            );
          })
          .join("");
        fitToScreen();
      }

      // Zoom the whole board to the largest size that still fits the screen without
      // scrolling, then stretch the day columns to the bottom. Zoom narrows the layout
      // width too, so text rewraps; each step is measured rather than computed.
      const boardRoot = document.getElementById("board-root");
      const MAX_ZOOM = 2.5;
      const MIN_ZOOM = 0.5;

      function overflows() {
        const de = document.documentElement;
        return de.scrollHeight > de.clientHeight + 1 || de.scrollWidth > de.clientWidth + 1;
      }

      // When all days sit in one row, give each day a width in proportion to how much
      // it holds (its natural height x width), so busy days get room and the columns
      // come out about equally tall. Quiet days keep at least half the average
      // share, and plain fr tracks never shrink below a column's longest word.
      function isSingleRow(grid) {
        const tracks = getComputedStyle(grid).gridTemplateColumns.split(" ").length;
        return grid.children.length > 1 && tracks === grid.children.length;
      }

      function balanceColumns(grid) {
        const sections = Array.from(grid.children);
        grid.style.alignItems = "start";
        sections.forEach((sec) => (sec.style.minHeight = "0"));
        const areas = sections.map((sec) => sec.offsetHeight * sec.offsetWidth);
        grid.style.alignItems = "";
        sections.forEach((sec) => (sec.style.minHeight = ""));
        const mean = areas.reduce((a, b) => a + b, 0) / areas.length || 1;
        grid.style.gridTemplateColumns = areas
          .map((a) => (Math.max(a, mean * 0.5) / mean).toFixed(3) + "fr")
          .join(" ");
      }

      // The focus day is today until 6:30 PM home time, then tomorrow; -1 when that
      // day isn't on the board.
      const FOCUS_SWITCH_MINUTES = 18 * 60 + 30;
      const MAX_FOCUS_ZOOM = 5; // relative to the rest of the board
      function focusDayIndex() {
        const todayIdx = scheduleData.days.findIndex((d) => d.isToday);
        if (todayIdx < 0) return -1;
        const now = getDatePartsInTz(Date.now(), HOME_TZ);
        const idx = now.hour * 60 + now.minute >= FOCUS_SWITCH_MINUTES ? todayIdx + 1 : todayIdx;
        return idx < scheduleData.days.length ? idx : -1;
      }
      let lastFocusIdx = null;

      // Focus layout: the focus day fills the left half, read from across the room;
      // the other days sit in date order in a 3 x 2 grid on the right.
      function applyFocusLayout(grid, f) {
        const sections = Array.from(grid.children);
        grid.style.gridTemplateColumns = "3fr 1fr 1fr 1fr";
        // Rows sized by their own content (equal 1fr rows each took the busiest day's
        // height, which overflowed at 1x); the board stretches them to fill the screen.
        grid.style.gridTemplateRows = "auto auto";
        let cell = 0;
        sections.forEach((sec, i) => {
          if (i === f) {
            sec.style.gridColumn = "1";
            sec.style.gridRow = "1 / span 2";
            sec.style.borderLeftWidth = "1px";
            // It stretches to full height anyway; a min-height would scale with its zoom.
            sec.style.minHeight = "0";
            return;
          }
          // Explicit cells, so borders can collapse: no left edge, and the bottom
          // row drops its top edge where it meets the row above.
          sec.style.gridColumn = String(2 + (cell % 3));
          sec.style.gridRow = String(1 + Math.floor(cell / 3));
          sec.style.borderLeftWidth = "0";
          if (cell >= 3) sec.style.borderTopWidth = "0";
          sec.style.minHeight = "0";
          cell++;
        });
      }

      function resetLayout(grid) {
        grid.style.gridTemplateColumns = "";
        grid.style.gridTemplateRows = "";
        Array.from(grid.children).forEach((sec) => {
          for (const prop of ["gridColumn", "gridRow", "borderLeftWidth", "borderTopWidth", "minHeight", "zoom"]) {
            sec.style[prop] = "";
          }
        });
      }

      function overflowAmount() {
        const de = document.documentElement;
        return Math.max(0, de.scrollHeight - de.clientHeight) + Math.max(0, de.scrollWidth - de.clientWidth);
      }

      function largestFittingZoom(el, lo, hi, fits = () => !overflows()) {
        for (let i = 0; i < 9; i++) {
          const mid = (lo + hi) / 2;
          el.style.zoom = String(mid);
          if (fits()) lo = mid;
          else hi = mid;
        }
        el.style.zoom = String(lo);
        return lo;
      }

      function fitToScreen() {
        const grid = document.getElementById("calendar-grid");
        boardRoot.style.minHeight = "";
        boardRoot.style.zoom = "1";
        boardRoot.dataset.zoom = "1";
        boardRoot.dataset.focusZoom = "";
        resetLayout(grid);
        lastFocusIdx = focusDayIndex();
        const wide = isSingleRow(grid);
        const focus = wide ? grid.children[lastFocusIdx] : null;
        if (focus) applyFocusLayout(grid, lastFocusIdx);
        else if (wide) {
          balanceColumns(grid);
          balanceColumns(grid);
        }
        let lo;
        if (overflows()) {
          // Phones and small windows keep normal scrolling; wide layouts shrink to fit.
          if (!wide) return;
          lo = largestFittingZoom(boardRoot, MIN_ZOOM, 1);
        } else {
          lo = largestFittingZoom(boardRoot, 1, MAX_ZOOM);
        }
        if (wide && !focus) {
          // Wrapping changes with size; rebalance at the chosen zoom and search again.
          balanceColumns(grid);
          if (overflows()) lo = largestFittingZoom(boardRoot, MIN_ZOOM, lo);
          else lo = largestFittingZoom(boardRoot, lo, MAX_ZOOM);
        }
        // Stay a little short of the edge: right at it, a line can wrap one way or
        // the other from one layout pass to the next, and the page tips into scrolling.
        lo = lo >= 1 ? Math.max(1, lo * 0.98) : lo * 0.98;
        boardRoot.style.zoom = String(lo);
        boardRoot.dataset.zoom = lo.toFixed(2);
        boardRoot.style.minHeight =
          Math.floor(document.documentElement.clientHeight / lo) - 1 + "px";
        if (focus) {
          // Then enlarge the focus day on its own, as far as the screen height allows.
          // Judge it only by overflow it adds, so a stray pixel elsewhere can't pin it at 1x.
          const base = overflowAmount();
          const fz = largestFittingZoom(focus, 1, MAX_FOCUS_ZOOM, () => overflowAmount() <= base + 1);
          boardRoot.dataset.focusZoom = fz.toFixed(2);
        }
      }

      async function loadWeek(weekStart) {
        try {
          // null = the server's today, so a board left on "Today" rolls over at midnight.
          const url =
            "/v/" + VIEW_TOKEN + "/data" + (weekStart ? "?weekStart=" + encodeURIComponent(weekStart) : "");
          const res = await fetch(url, { cache: "no-store" });
          if (!res.ok) return;
          const next = await res.json();
          // A deploy changed the page itself: reload to pick up the new code.
          if (next.pageVersion && next.pageVersion !== PAGE_VERSION) {
            location.reload();
            return;
          }
          scheduleData = next;
          currentWeekStart = scheduleData.meta.weekStart;
          renderBoard();
        } catch (_) {
          // Keep current view if momentarily offline
        }
      }

      document.getElementById("btn-prev").addEventListener("click", () => {
        loadWeek(addDaysStr(currentWeekStart, -7));
      });
      document.getElementById("btn-next").addEventListener("click", () => {
        loadWeek(addDaysStr(currentWeekStart, 7));
      });
      document.getElementById("btn-this-week").addEventListener("click", () => {
        loadWeek(null);
      });
      document.getElementById("btn-next-week").addEventListener("click", () => {
        loadWeek(addDaysStr(scheduleData.meta.todaySf, 7));
      });

      tzSelect.addEventListener("change", () => {
        selectedTz = tzSelect.value;
        try {
          localStorage.setItem(TZ_STORAGE_KEY, selectedTz);
        } catch (_) {}
        renderBoard();
      });

      document.getElementById("btn-reset-sf").addEventListener("click", () => {
        selectedTz = HOME_TZ;
        tzSelect.value = HOME_TZ;
        try {
          localStorage.setItem(TZ_STORAGE_KEY, HOME_TZ);
        } catch (_) {}
        renderBoard();
      });

      renderBoard();

      // Refresh live clock and day/night theme every 30s, schedule data every 2 minutes
      setInterval(() => {
        if (window.FamilyCalTheme.apply()) renderBoard();
        else {
          renderTimezoneState();
          // A longer clock string can wrap the header; refit only if that overflowed,
          // or when the focus day moves from today to tomorrow at 6:30 PM.
          if (overflows() || focusDayIndex() !== lastFocusIdx) fitToScreen();
        }
      }, 30000);
      window.addEventListener("resize", fitToScreen);
      const refresh = () =>
        loadWeek(currentWeekStart === scheduleData.meta.todaySf ? null : currentWeekStart);
      setInterval(refresh, 120000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") refresh();
      });
    })();
  </script>
</body>
</html>`;
}

// Changes whenever the page's code or stylesheet does. /data reports it, and an open
// page that sees a different one reloads itself, so a deploy reaches screens that are
// left running (a kitchen display) without anyone restarting the browser.
export const PAGE_VERSION = fnv1a(renderCalendarHtml.toString() + SUN_JS + STYLES_VERSION);

function fnv1a(str: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
