import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const baseUrl = process.env.ORDER_API_BASE_URL;
const token = process.env.ORDER_API_TOKEN;
const outputPath = process.argv[2];
if (!baseUrl || !token || !outputPath) throw new Error('Set ORDER_API_BASE_URL and ORDER_API_TOKEN, then provide an output JSON path.');
const origin = new URL(baseUrl);
if (!['https:', 'http:'].includes(origin.protocol) || (origin.protocol === 'http:' && !['localhost', '127.0.0.1'].includes(origin.hostname))) throw new Error('Use HTTPS except for local development.');
if (origin.username || origin.password || origin.search || origin.hash) throw new Error('Provide a bare API base URL.');
const url = path => new URL(path, origin);
const rounds = Number(process.env.ORDER_API_ROUNDS ?? 5);
if (!Number.isInteger(rounds) || rounds < 1 || rounds > 25) throw new Error('ORDER_API_ROUNDS must be 1 to 25.');
const headers = { authorization: `Bearer ${token}`, 'content-type': 'application/json' };
const payload = { product: 'probe-notebook', quantity: 2 };
const read = async response => ({ status: response.status, body: await response.json().catch(() => null) });

const health = await read(await fetch(url('/health'), { signal: AbortSignal.timeout(10000) }));
assert.equal(health.status, 200);
assert.equal(health.body?.service, 'reference-orders');
if (process.env.ORDER_API_DEPLOY_COMMIT) assert.equal(health.body?.sourceCommit, process.env.ORDER_API_DEPLOY_COMMIT, 'Deployed Worker does not match the pinned source commit.');
const results = [];
let passed = true;
for (let round = 0; round < rounds; round++) {
  const key = `probe_${randomUUID().replaceAll('-', '')}`;
  const request = async () => {
    const startedAt = new Date().toISOString();
    const response = await fetch(url('/orders'), { method: 'POST', headers: { ...headers, 'idempotency-key': key },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(15000) });
    return { ...await read(response), startedAt, completedAt: new Date().toISOString() };
  };
  const concurrent = await Promise.all([request(), request()]);
  const sequential = await request();
  const inspection = await read(await fetch(url(`/orders/by-key?key=${encodeURIComponent(key)}`), {
    headers, signal: AbortSignal.timeout(10000),
  }));
  const ids = concurrent.map(item => item.body?.id);
  const success = concurrent.every(item => [200, 201].includes(item.status))
    && concurrent.filter(item => item.status === 201).length === 1
    && ids.every(id => typeof id === 'string' && id === ids[0])
    && sequential.status === 200 && sequential.body?.id === ids[0]
    && inspection.status === 200 && inspection.body?.key === key && inspection.body?.count === 1
    && Array.isArray(inspection.body?.orders) && inspection.body.orders.length === 1
    && inspection.body.orders[0]?.id === ids[0];
  results.push({ round: round + 1, key, concurrent, sequential, inspection, success });
  if (!success) passed = false;
}
const report = { schemaVersion: 1, collectedAt: new Date().toISOString(), target: origin.origin,
  workflowCommit: process.env.GITHUB_SHA ?? null, deployedSourceCommit: health.body.sourceCommit ?? null, ciRun: process.env.GITHUB_RUN_ID ? 'https://github.com/' + process.env.GITHUB_REPOSITORY + '/actions/runs/' + process.env.GITHUB_RUN_ID : null,
  environment: health.body, method: 'Two simultaneous HTTP POST requests per fresh key, followed by a sequential retry and D1-backed key inspection.',
  limitation: 'Client-side simultaneous dispatch does not prove server execution overlapped; the deployed database uniqueness constraint and authoritative lookup establish persisted cardinality.',
  rounds, passed, results };
await writeFile(outputPath, JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify({ target: origin.origin, rounds, passed, outputPath }));
if (!passed) process.exitCode = 1;
