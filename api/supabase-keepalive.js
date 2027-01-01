/**
 * Vercel Serverless Cron endpoint — runs every 3 days (vercel.json: "0 6 *\/3 * *")
 * to perform a lightweight read-only check against Supabase Auth and Postgres
 * so free-tier Supabase projects do not auto-pause after 7 days of inactivity.
 *
 * Security:
 * - Uses only the public publishable key (never service_role).
 * - Queries an RLS-protected table (`activity_days`), which safely returns 0 rows
 *   while registering real Postgres activity.
 * - If `CRON_SECRET` is configured in Vercel Environment Variables, requires
 *   `Authorization: Bearer <CRON_SECRET>` (automatically attached by Vercel Cron).
 */

const REQUEST_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
    if (authHeader !== `Bearer ${cronSecret}`) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/+$/, '');
  const supabaseKey = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) {
    return res.status(500).json({
      ok: false,
      error: 'Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY environment variable',
    });
  }

  const startedAt = Date.now();
  const checks = {
    auth: { ok: false, status: 0 },
    database: { ok: false, status: 0 },
  };

  try {
    const [authRes, dbRes] = await Promise.all([
      fetchWithTimeout(`${supabaseUrl}/auth/v1/health`, {
        method: 'GET',
        headers: { apikey: supabaseKey },
      }),
      fetchWithTimeout(`${supabaseUrl}/rest/v1/activity_days?select=date&limit=1`, {
        method: 'GET',
        headers: {
          apikey: supabaseKey,
          Accept: 'application/json',
        },
      }),
    ]);

    checks.auth = { ok: authRes.ok, status: authRes.status };
    checks.database = { ok: dbRes.ok, status: dbRes.status };

    const allOk = checks.auth.ok && checks.database.ok;
    return res.status(allOk ? 200 : 502).json({
      ok: allOk,
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      checks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Supabase keep-alive check failed';
    return res.status(502).json({
      ok: false,
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      error: message,
      checks,
    });
  }
}
