import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GCAL_BASE = "https://www.googleapis.com/calendar/v3";

interface TaskSyncPayload {
  id: string;
  title: string;
  notes?: string;
  dueDate?: string;
  estimatedMinutes?: number;
  status?: "active" | "parked" | "done";
  doWhen?: string;
  googleEventId?: string;
  googleCalendarId?: string;
}

interface RequestBody {
  action: "status" | "connect" | "disconnect" | "upsert_task" | "delete_task" | "list_events";
  providerToken?: string;
  providerRefreshToken?: string;
  scopes?: string;
  timeZone?: string;
  task?: TaskSyncPayload;
  taskId?: string;
  googleEventId?: string;
  googleCalendarId?: string;
  timeMin?: string;
  timeMax?: string;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

async function refreshGoogleAccessToken(refreshToken: string): Promise<string | null> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret || !refreshToken) return null;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string };
  return data.access_token ?? null;
}

async function gcalFetch(
  path: string,
  accessToken: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${GCAL_BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function resolveAccessToken(
  providedToken: string | undefined,
  storedRefreshToken: string | null | undefined,
): Promise<{ token: string | null; refreshed: boolean }> {
  if (providedToken) {
    return { token: providedToken, refreshed: false };
  }
  if (storedRefreshToken) {
    const fresh = await refreshGoogleAccessToken(storedRefreshToken);
    if (fresh) return { token: fresh, refreshed: true };
  }
  return { token: null, refreshed: false };
}

async function ensurePebbleCalendar(
  accessToken: string,
  existingCalendarId: string | null | undefined,
  timeZone?: string,
): Promise<string> {
  if (existingCalendarId) {
    const check = await gcalFetch(`/calendars/${encodeURIComponent(existingCalendarId)}`, accessToken);
    if (check.ok) return existingCalendarId;
  }

  // Look for an already-created "Pebble" secondary calendar before creating a new one
  const listRes = await gcalFetch("/users/me/calendarList?minAccessRole=owner", accessToken);
  if (listRes.ok) {
    const listData = (await listRes.json()) as {
      items?: Array<{ id?: string; summary?: string; primary?: boolean }>;
    };
    const found = listData.items?.find((c) => !c.primary && c.summary === "Pebble" && c.id);
    if (found?.id) return found.id;
  }

  const createRes = await gcalFetch("/calendars", accessToken, {
    method: "POST",
    body: JSON.stringify({
      summary: "Pebble",
      description: "Gentle tasks and scheduled steps synced from Pebble.",
      timeZone: timeZone || "UTC",
    }),
  });
  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Could not create Pebble calendar (${createRes.status}): ${errText}`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return jsonResponse({ ok: false, error: "Missing Authorization header" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

  const token = authHeader.replace(/^Bearer\s+/i, "");
  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userErr,
  } = await userClient.auth.getUser(token);

  if (userErr || !user) {
    return jsonResponse({ ok: false, error: "Unauthorized session" }, 401);
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  let body: RequestBody;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON body" }, 400);
  }

  // Fetch existing server-only connection row
  const { data: conn } = await adminClient
    .from("google_calendar_connections")
    .select("pebble_calendar_id, refresh_token, scopes, connected_at")
    .eq("user_id", user.id)
    .maybeSingle();

  if (body.action === "status") {
    return jsonResponse({
      ok: true,
      connected: Boolean(conn?.pebble_calendar_id),
      pebbleCalendarId: conn?.pebble_calendar_id ?? null,
      hasRefreshToken: Boolean(conn?.refresh_token),
      canAutoRefresh: Boolean(
        conn?.refresh_token &&
          Deno.env.get("GOOGLE_CLIENT_ID") &&
          Deno.env.get("GOOGLE_CLIENT_SECRET"),
      ),
    });
  }

  if (body.action === "disconnect") {
    await adminClient.from("google_calendar_connections").delete().eq("user_id", user.id);
    await adminClient
      .from("user_settings")
      .upsert(
        {
          user_id: user.id,
          calendar_sync_enabled: false,
          pebble_calendar_id: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
    return jsonResponse({ ok: true, connected: false });
  }

  const storedRefresh = body.providerRefreshToken || conn?.refresh_token || null;
  let { token: accessToken, refreshed } = await resolveAccessToken(body.providerToken, storedRefresh);

  if (!accessToken) {
    return jsonResponse(
      {
        ok: false,
        needsReconnect: true,
        error: "Google Calendar access expired. Click Reconnect Google Calendar in Settings.",
      },
      200,
    );
  }

  const withRetry = async (fn: (tok: string) => Promise<Response>): Promise<Response> => {
    const first = await fn(accessToken!);
    if (first.status === 401 && !refreshed && storedRefresh) {
      const fresh = await refreshGoogleAccessToken(storedRefresh);
      if (fresh) {
        accessToken = fresh;
        refreshed = true;
        return fn(accessToken);
      }
    }
    return first;
  };

  try {
    if (body.action === "connect") {
      const pebbleCalendarId = await ensurePebbleCalendar(
        accessToken,
        conn?.pebble_calendar_id,
        body.timeZone,
      );
      const nowIso = new Date().toISOString();
      await adminClient.from("google_calendar_connections").upsert(
        {
          user_id: user.id,
          pebble_calendar_id: pebbleCalendarId,
          refresh_token: storedRefresh,
          scopes: body.scopes || conn?.scopes || "calendar",
          updated_at: nowIso,
        },
        { onConflict: "user_id" },
      );
      await adminClient.from("user_settings").upsert(
        {
          user_id: user.id,
          calendar_sync_enabled: true,
          pebble_calendar_id: pebbleCalendarId,
          updated_at: nowIso,
        },
        { onConflict: "user_id" },
      );
      return jsonResponse({
        ok: true,
        connected: true,
        pebbleCalendarId,
        hasRefreshToken: Boolean(storedRefresh),
      });
    }

    if (body.action === "list_events") {
      const timeMin = body.timeMin || new Date(Date.now() - 31 * 86400_000).toISOString();
      const timeMax = body.timeMax || new Date(Date.now() + 62 * 86400_000).toISOString();
      const params = new URLSearchParams({
        singleEvents: "true",
        orderBy: "startTime",
        timeMin,
        timeMax,
        maxResults: "100",
      });
      const res = await withRetry((tok) =>
        gcalFetch(`/calendars/primary/events?${params.toString()}`, tok),
      );
      if (res.status === 401 || res.status === 403) {
        return jsonResponse({
          ok: false,
          needsReconnect: true,
          error: "Calendar permission expired or needs reconnect.",
          events: [],
        });
      }
      if (!res.ok) {
        return jsonResponse({ ok: false, error: `Google Calendar API error (${res.status})`, events: [] });
      }
      const data = (await res.json()) as {
        items?: Array<{
          id?: string;
          summary?: string;
          status?: string;
          location?: string;
          htmlLink?: string;
          start?: { date?: string; dateTime?: string };
          end?: { date?: string; dateTime?: string };
        }>;
      };
      const events = (data.items ?? [])
        .filter((ev) => ev.status !== "cancelled" && ev.id && (ev.start?.date || ev.start?.dateTime))
        .map((ev) => ({
          id: ev.id!,
          title: ev.summary || "(No title)",
          start: ev.start?.dateTime ?? ev.start?.date ?? "",
          end: ev.end?.dateTime ?? ev.end?.date ?? "",
          allDay: Boolean(ev.start?.date && !ev.start?.dateTime),
          location: ev.location ?? undefined,
          htmlLink: ev.htmlLink ?? undefined,
        }));
      return jsonResponse({ ok: true, events });
    }

    if (body.action === "upsert_task" && body.task) {
      const task = body.task;
      const calId =
        task.googleCalendarId ||
        conn?.pebble_calendar_id ||
        (await ensurePebbleCalendar(accessToken, conn?.pebble_calendar_id, body.timeZone));

      // Remove Google Calendar event if dueDate cleared or task parked
      if (!task.dueDate || task.status === "parked") {
        if (task.googleEventId) {
          await withRetry((tok) =>
            gcalFetch(
              `/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(task.googleEventId!)}`,
              tok,
              { method: "DELETE" },
            ),
          );
          await adminClient
            .from("tasks")
            .update({ google_event_id: null, google_calendar_id: null })
            .eq("user_id", user.id)
            .eq("id", task.id);
        }
        return jsonResponse({ ok: true, googleCalendarId: null, googleEventId: null });
      }

      const summary = `${task.status === "done" ? "✓ " : ""}${task.title}`;
      const descParts = [
        task.notes?.trim(),
        task.doWhen ? `Cue: ${task.doWhen}` : null,
        task.estimatedMinutes ? `Estimate: ~${task.estimatedMinutes} min` : null,
        "Synced from Pebble (edits in Pebble update this event automatically).",
      ].filter(Boolean);

      const eventPayload = {
        summary,
        description: descParts.join("\n\n"),
        start: { date: task.dueDate },
        end: { date: addOneDay(task.dueDate) },
        extendedProperties: {
          private: {
            pebbleTaskId: task.id,
          },
        },
      };

      let eventId = task.googleEventId;
      let res: Response | null = null;

      if (eventId) {
        res = await withRetry((tok) =>
          gcalFetch(
            `/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(eventId!)}`,
            tok,
            { method: "PATCH", body: JSON.stringify(eventPayload) },
          ),
        );
        // If user manually deleted the event in Google Calendar, recreate cleanly
        if (res.status === 404 || res.status === 410) {
          eventId = undefined;
        }
      }

      if (!eventId) {
        res = await withRetry((tok) =>
          gcalFetch(`/calendars/${encodeURIComponent(calId)}/events`, tok, {
            method: "POST",
            body: JSON.stringify(eventPayload),
          }),
        );
      }

      if (!res || !res.ok) {
        if (res && (res.status === 401 || res.status === 403)) {
          return jsonResponse({
            ok: false,
            needsReconnect: true,
            error: "Google Calendar permission needs refresh.",
          });
        }
        return jsonResponse({
          ok: false,
          error: `Calendar event sync failed (${res?.status ?? "unknown"})`,
        });
      }

      const saved = (await res.json()) as { id: string };
      await adminClient
        .from("tasks")
        .update({ google_calendar_id: calId, google_event_id: saved.id })
        .eq("user_id", user.id)
        .eq("id", task.id);

      return jsonResponse({ ok: true, googleCalendarId: calId, googleEventId: saved.id });
    }

    if (body.action === "delete_task") {
      const calId = body.googleCalendarId || conn?.pebble_calendar_id;
      if (calId && body.googleEventId) {
        await withRetry((tok) =>
          gcalFetch(
            `/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(body.googleEventId!)}`,
            tok,
            { method: "DELETE" },
          ),
        );
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ ok: false, error: "Unsupported action" }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unexpected Google Calendar sync error";
    return jsonResponse({ ok: false, error: message }, 500);
  }
});
