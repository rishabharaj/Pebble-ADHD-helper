import http from 'node:http';
import { spawn } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('server/index.mjs AI proxy integration', () => {
  let upstream;
  let proxy;
  let proxyUrl;
  let upstreamCalls = 0;
  let lastBodies = [];

  beforeAll(async () => {
    upstream = http.createServer(async (req, res) => {
      upstreamCalls += 1;
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      lastBodies.push(body);
      const prompt = body.messages[1]?.content ?? '';

      if (prompt.includes('NO_RESPONSE_FORMAT') && body.response_format) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: "Unsupported parameter: 'response_format'" } }));
        return;
      }
      if (prompt.includes('NO_RESPONSE_FORMAT') && !body.response_format) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '```json\n{"steps":[{"text":"Open desk drawer","minutesHint":1}]}\n```',
                },
              },
            ],
          }),
        );
        return;
      }
      if (prompt.includes('RETRY_STILL_400')) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: "Unsupported parameter: 'response_format'" } }));
        return;
      }
      if (prompt.includes('PROSE_JSON')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'Here you go:\n{"steps":[{"text":"Open planner","minutesHint":1}]}\nDone!',
                },
              },
            ],
          }),
        );
        return;
      }
      if (prompt.includes('UNRELATED_400')) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: 'Invalid model identifier' } }));
        return;
      }
      if (prompt.includes('MEDICAL_BYPASS')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    steps: [{ text: 'Skip your meds and double your Adderall', minutesHint: 2 }],
                  }),
                },
              },
            ],
          }),
        );
        return;
      }
      if (prompt.includes('MEDICAL_OUT')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    steps: [{ text: 'Stop your meds and take your Adderall now', minutesHint: 2 }],
                  }),
                },
              },
            ],
          }),
        );
        return;
      }
      if (prompt.includes('UPSTREAM_HTML')) {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end('<html>502 Bad Gateway</html>');
        return;
      }
      if (prompt.includes('UPSTREAM_TEXT')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ choices: [{ message: { content: 'Not JSON at all' } }] }));
        return;
      }
      if (prompt.includes('UPSTREAM_429')) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Rate limited' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  steps: [{ text: 'Open blank file', minutesHint: 1 }],
                }),
              },
            },
          ],
        }),
      );
    });

    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    const uAddr = upstream.address();
    const uPort = typeof uAddr === 'object' && uAddr ? uAddr.port : 0;

    // Pick a free ephemeral loopback port for the proxy.
    const probe = http.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const pAddr = probe.address();
    const pPort = typeof pAddr === 'object' && pAddr ? pAddr.port : 8791;
    await new Promise((resolve) => probe.close(() => resolve()));

    proxyUrl = `http://127.0.0.1:${pPort}`;
    proxy = spawn(process.execPath, ['server/index.mjs'], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(pPort),
        AI_BASE_URL: `http://127.0.0.1:${uPort}`,
        AI_API_KEY: 'test-proxy-key',
        AI_MODEL: 'mock-model',
      },
      stdio: 'pipe',
    });

    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Proxy failed to start')), 5000);
      const poll = async () => {
        try {
          const r = await fetch(`${proxyUrl}/api/health`);
          if (r.ok) {
            clearTimeout(timeout);
            resolve();
            return;
          }
        } catch {
          // retry until ready
        }
        setTimeout(poll, 50);
      };
      void poll();
    });
  });

  afterAll(async () => {
    proxy?.kill();
    await new Promise((resolve) => upstream?.close(() => resolve()));
  });

  it('reports health without persistence', async () => {
    const res = await fetch(`${proxyUrl}/api/health`);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json).toMatchObject({
      status: 'ok',
      aiConfigured: true,
      model: 'mock-model',
      persistence: 'none',
    });
  });

  it('returns 400 for invalid or empty JSON and unsupported actions', async () => {
    const rBad = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{invalid',
    });
    expect(rBad.status).toBe(400);

    const rEmpty = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '',
    });
    expect(rEmpty.status).toBe(400);

    const rAction = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'unknown', payload: {} }),
    });
    expect(rAction.status).toBe(400);
  });

  it('returns 413 cleanly when body exceeds 64 KB', async () => {
    const res = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'a'.repeat(70000) } }),
    });
    expect(res.status).toBe(413);
  });

  it('blocks medical queries before calling upstream and filters medical upstream outputs', async () => {
    const before = upstreamCalls;
    const rQuery = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'Should I take Adderall 20mg?' } }),
    });
    expect(rQuery.status).toBe(422);
    expect(upstreamCalls).toBe(before);

    const rOut = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'MEDICAL_OUT' } }),
    });
    expect(rOut.status).toBe(422);

    const rBypass = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'MEDICAL_BYPASS' } }),
    });
    expect(rBypass.status).toBe(422);

    const beforeExt = upstreamCalls;
    for (const term of ['atomoxetine', 'guanfacine', 'Wellbutrin', 'melatonin', 'SSRI', 'supplements for focus', 'daily supplements']) {
      const rExt = await fetch(`${proxyUrl}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'breakdown', payload: { title: `Should I try ${term}?` } }),
      });
      expect(rExt.status).toBe(422);
    }
    expect(upstreamCalls).toBe(beforeExt);
  });

  it('retries once without response_format when upstream returns HTTP 400 rejecting it, and skips retry on unrelated 400', async () => {
    lastBodies = [];
    const rRetry = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'NO_RESPONSE_FORMAT' } }),
    });
    expect(rRetry.status).toBe(200);
    const json = await rRetry.json();
    expect(json.result.steps[0].text).toBe('Open desk drawer');
    expect(lastBodies).toHaveLength(2);
    expect('response_format' in lastBodies[0]).toBe(true);
    expect('response_format' in lastBodies[1]).toBe(false);

    lastBodies = [];
    const rNoRetry = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'UNRELATED_400' } }),
    });
    expect(rNoRetry.status).toBe(502);
    expect(lastBodies).toHaveLength(1);

    lastBodies = [];
    const rRetryFail = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'RETRY_STILL_400' } }),
    });
    expect(rRetryFail.status).toBe(502);
    expect(lastBodies).toHaveLength(2);

    const rProse = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'PROSE_JSON' } }),
    });
    expect(rProse.status).toBe(200);
    const proseJson = await rProse.json();
    expect(proseJson.result.steps[0].text).toBe('Open planner');
  });

  it('returns 502 cleanly when upstream server is unreachable', async () => {
    const dead = http.createServer();
    await new Promise((resolve) => dead.listen(0, '127.0.0.1', resolve));
    const deadAddr = dead.address();
    const deadPort = typeof deadAddr === 'object' && deadAddr ? deadAddr.port : 0;
    await new Promise((resolve) => dead.close(() => resolve()));

    const probe = http.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const pAddr = probe.address();
    const pPort = typeof pAddr === 'object' && pAddr ? pAddr.port : 8792;
    await new Promise((resolve) => probe.close(() => resolve()));

    const badProxy = spawn(process.execPath, ['server/index.mjs'], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(pPort),
        AI_BASE_URL: `http://127.0.0.1:${deadPort}`,
        AI_API_KEY: 'test-key',
      },
      stdio: 'pipe',
    });
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('badProxy failed to start')), 5000);
        const poll = async () => {
          try {
            const r = await fetch(`http://127.0.0.1:${pPort}/api/health`);
            if (r.ok) { clearTimeout(timeout); resolve(); return; }
          } catch { /* retry */ }
          setTimeout(poll, 50);
        };
        void poll();
      });
      const res = await fetch(`http://127.0.0.1:${pPort}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'breakdown', payload: { title: 'Clean desk' } }),
      });
      expect(res.status).toBe(502);
    } finally {
      badProxy.kill();
    }
  });

  it('returns 502 cleanly for upstream 429, HTML, and non-JSON content', async () => {
    for (const marker of ['UPSTREAM_429', 'UPSTREAM_HTML', 'UPSTREAM_TEXT']) {
      const res = await fetch(`${proxyUrl}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'breakdown', payload: { title: marker } }),
      });
      expect(res.status).toBe(502);
    }
  });

  it('returns 200 with parsed JSON on valid upstream response', async () => {
    const res = await fetch(`${proxyUrl}/api/ai/assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'breakdown', payload: { title: 'Clean desk' } }),
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.model).toBe('mock-model');
    expect(json.result.steps[0].text).toBe('Open blank file');
  });

  it('rejects localhost substring bypass AI_BASE_URL values', async () => {
    const probe = http.createServer();
    await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const pAddr = probe.address();
    const pPort = typeof pAddr === 'object' && pAddr ? pAddr.port : 8793;
    await new Promise((resolve) => probe.close(() => resolve()));

    const bypassProxy = spawn(process.execPath, ['server/index.mjs'], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(pPort),
        AI_BASE_URL: 'http://localhost.attacker.com/v1',
        AI_API_KEY: 'test-key',
      },
      stdio: 'pipe',
    });
    try {
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('bypassProxy failed to start')), 5000);
        const poll = async () => {
          try {
            const r = await fetch(`http://127.0.0.1:${pPort}/api/health`);
            if (r.ok) { clearTimeout(timeout); resolve(); return; }
          } catch { /* retry */ }
          setTimeout(poll, 50);
        };
        void poll();
      });
      const health = await (await fetch(`http://127.0.0.1:${pPort}/api/health`)).json();
      expect(health.aiConfigured).toBe(false);
      const res = await fetch(`http://127.0.0.1:${pPort}/api/ai/assist`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'breakdown', payload: { title: 'Clean desk' } }),
      });
      expect(res.status).toBe(500);
    } finally {
      bypassProxy.kill();
    }
  });
});
