import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { validateHostedProof } from '../src/hosted-proof-validation.mjs';

const probeBytes = readFileSync(new URL('../evidence/reference-orders/47075345145-probe.json', import.meta.url));
const probe = JSON.parse(probeBytes);
const audit = JSON.parse(readFileSync(new URL('../evidence/reference-orders/47075345145-d1-audit.json', import.meta.url)));
const sourceCommit = probe.sourceCommit;
const run = { status: 'completed', conclusion: 'success', head_sha: sourceCommit };
const validate = (changes = {}) => validateHostedProof({ probe, probeBytes, audit, run, sourceCommit, ...changes });

test('hosted proof accepts the public passing report and independent count', () => {
  assert.doesNotThrow(() => validate());
});

test('hosted proof admits a consistent failing report and a failing CI run for adjudication', () => {
  const failedProbe = structuredClone(probe);
  failedProbe.results[0].success = false;
  failedProbe.passed = false;
  const failedAudit = structuredClone(audit);
  failedAudit.results[0].count = 2;
  failedAudit.allCountsOne = false;
  assert.doesNotThrow(() => validate({ probe: failedProbe, audit: failedAudit,
    run: { ...run, conclusion: 'failure' } }));
});

test('hosted proof admits missing independent audit as evidence insufficiency', () => {
  assert.doesNotThrow(() => validate({ audit: null }));
});

test('hosted proof rejects a success summary that contradicts its rounds', () => {
  const contradictory = structuredClone(probe);
  contradictory.results[0].success = false;
  assert.throws(() => validate({ probe: contradictory }), /Probe summary contradicts/);
});

test('hosted proof rejects an audit whose summary contradicts the persisted counts', () => {
  const contradictory = structuredClone(audit);
  contradictory.results[0].count = 2;
  assert.throws(() => validate({ audit: contradictory }), /D1 summary contradicts/);
});
