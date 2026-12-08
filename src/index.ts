import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { handleAuthorize, handleCallback } from "./auth";
import { resolveFamilyConfig } from "./config";
import { addDays, getTodayInTz, isValidDate } from "./dates";
import { getScheduleRange } from "./db";
import { STYLES_CSS } from "./generated/styles";
import { handleMcpRequest } from "./mcp";
import type { AuthProps, Env } from "./types";
import { ICON_SVG, PAGE_VERSION, renderCalendarHtml, renderManifestJson } from "./ui/calendar";

const PRIVATE_VIEW_HEADERS = {
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
} as const;

export async function constantTimeEqual(a: string, b: string): Promise<boolean> {
  if (!a || !b) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function resolveWeekBounds(
  weekStartParam: string | null,
  homeTimezone: string,
): {
  weekStart: string;
  weekEnd: string;
} {
  const baseDate =
    weekStartParam && isValidDate(weekStartParam)
      ? weekStartParam
      : getTodayInTz(homeTimezone);
  // Seven days starting at the requested date (default: today), not snapped to Monday.
  const weekStart = baseDate;
  const weekEnd = addDays(weekStart, 6);
  return { weekStart, weekEnd };
}

export const mcpApiHandler = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const props = (ctx as ExecutionContext & { props?: AuthProps }).props;
    const actorLabel = props?.actorLabel || props?.name || props?.email || "Parent";
    return handleMcpRequest(request, env, actorLabel);
  },
};

export const defaultHandler = {
  async fetch(request: Request, env: Env, _ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (request.method === "GET" && pathname === "/health") {
      return Response.json({ ok: true });
    }

    if (request.method === "GET" && pathname === "/styles.css") {
      return new Response(STYLES_CSS, {
        headers: {
          "Content-Type": "text/css; charset=utf-8",
          // The page links /styles.css?v=<content hash>, so each version can be cached for good.
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    if (request.method === "GET" && pathname === "/icon.svg") {
      return new Response(ICON_SVG, {
        headers: {
          "Content-Type": "image/svg+xml; charset=utf-8",
          "Cache-Control": "public, max-age=86400",
        },
      });
    }

    if (request.method === "GET" && pathname === "/authorize") {
      return handleAuthorize(request, env);
    }

    if (request.method === "GET" && pathname === "/callback") {
      return handleCallback(request, env);
    }

    // Secret read-only calendar routes: /v/<token>, /v/<token>/data, /v/<token>/manifest.json
    const viewMatch = /^\/v\/([^/]+)(?:\/(data|manifest\.json))?$/.exec(pathname);
    if (request.method === "GET" && viewMatch) {
      const providedToken = decodeURIComponent(viewMatch[1]);
      const expectedToken = env.VIEW_TOKEN ?? "";
      const authorized = await constantTimeEqual(providedToken, expectedToken);
      if (!authorized) {
        return new Response("Not Found", {
          status: 404,
          headers: PRIVATE_VIEW_HEADERS,
        });
      }

      const config = resolveFamilyConfig(env);
      const subRoute = viewMatch[2];
      if (subRoute === "manifest.json") {
        return new Response(renderManifestJson(expectedToken, config), {
          headers: {
            "Content-Type": "application/manifest+json; charset=utf-8",
            ...PRIVATE_VIEW_HEADERS,
          },
        });
      }

      const { weekStart, weekEnd } = resolveWeekBounds(
        url.searchParams.get("weekStart"),
        config.homeTimezone,
      );
      const data = await getScheduleRange(
        env.DB,
        weekStart,
        weekEnd,
        config.homeTimezone,
      );

      if (subRoute === "data") {
        return Response.json({ ...data, pageVersion: PAGE_VERSION }, {
          headers: PRIVATE_VIEW_HEADERS,
        });
      }

      return new Response(renderCalendarHtml(data, expectedToken, config), {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          ...PRIVATE_VIEW_HEADERS,
        },
      });
    }

    return new Response("Not Found", {
      status: 404,
      headers: {
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  },
};

const providerCache = new Map<string, OAuthProvider<Env>>();

export function getOAuthProviderForResource(resource: string): OAuthProvider<Env> {
  let provider = providerCache.get(resource);
  if (!provider) {
    provider = new OAuthProvider<Env>({
      apiRoute: "/mcp",
      apiHandler: mcpApiHandler,
      defaultHandler,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/oauth/token",
      clientRegistrationEndpoint: "/oauth/register",
      scopesSupported: ["calendar"],
      resourceMetadata: {
        resource,
        resource_name: "Family Calendar MCP",
      },
    });
    providerCache.set(resource, provider);
  }
  return provider;
}

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const reqUrl = new URL(request.url);
    const canonicalResource =
      env.MCP_RESOURCE?.trim() ||
      `${reqUrl.protocol.toLowerCase()}//${reqUrl.host.toLowerCase()}/mcp`;
    const provider = getOAuthProviderForResource(canonicalResource);
    return provider.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
