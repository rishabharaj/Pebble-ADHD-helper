import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/supabase-keepalive.js';

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Vercel 3-day Supabase keep-alive cron endpoint', () => {
  const origEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...origEnv };
    delete process.env.CRON_SECRET;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_PUBLISHABLE_KEY;
    process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test_key';
  });

  afterEach(() => {
    process.env = { ...origEnv };
    vi.restoreAllMocks();
  });

  it('rejects non-GET/HEAD methods with 405', async () => {
    const res = createMockRes();
    await handler({ method: 'POST', headers: {} }, res);
    expect(res.statusCode).toBe(405);
    expect(res.body.ok).toBe(false);
  });

  it('enforces CRON_SECRET bearer auth when configured', async () => {
    process.env.CRON_SECRET = 'super-secret-cron';
    const resBad = createMockRes();
    await handler({ method: 'GET', headers: { authorization: 'Bearer wrong' } }, resBad);
    expect(resBad.statusCode).toBe(401);

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]', { status: 200 }));
    const resOk = createMockRes();
    await handler({ method: 'GET', headers: { authorization: 'Bearer super-secret-cron' } }, resOk);
    expect(resOk.statusCode).toBe(200);
    expect(resOk.body.ok).toBe(true);
  });

  it('returns 500 when Supabase URL or publishable key is missing', async () => {
    delete process.env.VITE_SUPABASE_URL;
    const res = createMockRes();
    await handler({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(500);
    expect(res.body.ok).toBe(false);
  });

  it('pings both Auth health and PostgREST activity_days and returns 200 when healthy', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(new Response('[]', { status: 200 }));
    const res = createMockRes();
    await handler({ method: 'GET', headers: {} }, res);

    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.ok).toBe(true);
    expect(res.body.checks.auth).toEqual({ ok: true, status: 200 });
    expect(res.body.checks.database).toEqual({ ok: true, status: 200 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(fetchSpy.mock.calls[0][0]).toBe('https://example.supabase.co/auth/v1/health');
    expect(fetchSpy.mock.calls[1][0]).toBe(
      'https://example.supabase.co/rest/v1/activity_days?select=date&limit=1',
    );
  });

  it('returns 502 if either Supabase endpoint reports an error', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('ok', { status: 200 }))
      .mockResolvedValueOnce(new Response('paused', { status: 503 }));
    const res = createMockRes();
    await handler({ method: 'GET', headers: {} }, res);
    expect(res.statusCode).toBe(502);
    expect(res.body.ok).toBe(false);
    expect(res.body.checks.auth.ok).toBe(true);
    expect(res.body.checks.database).toEqual({ ok: false, status: 503 });
  });
});
