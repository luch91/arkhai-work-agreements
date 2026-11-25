import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapDecision } from '../app/assessment.mjs';

const agreement = { version: { terms: { criteria: ['One output per key', 'All supported clients'] } } };
const manifest = [{ id: 'evidence-1', reference: 'https://raw.githubusercontent.com/example/report',
  contentHash: `0x${'1'.repeat(64)}` }];
const finding = (criterion, result, references = [manifest[0].reference]) => ({
  criterion, result, finding: 'The linked report covers this criterion.', evidence_references: references,
  limitation: 'Report only.',
});
const record = (verdict, ...findings) => ({ verdict, reason: 'Recorded reason', evidence_findings: findings });

test('complete structured findings resolve citations to frozen IDs and content hashes', () => {
  const mapped = mapDecision(record('approve', finding(1, 'met'), finding(2, 'met')), agreement, manifest);
  assert.equal(mapped.outcome, 'FULFILLED');
  assert.deepEqual(mapped.findings[0].evidence, manifest);
  assert.equal(mapDecision(record('reject', finding(1, 'unmet'), finding(2, 'uncertain')), agreement, manifest).outcome,
    'NOT_FULFILLED');
});

test('missing citations fail closed', () => {
  assert.equal(mapDecision(record('approve', finding(1, 'met', []), finding(2, 'met')), agreement, manifest).outcome,
    'INDETERMINATE');
});

test('invalid finding JSON fails closed', () => {
  assert.equal(mapDecision(record('approve', '{bad json', finding(2, 'met')), agreement, manifest).outcome,
    'INDETERMINATE');
});

test('missing criteria fail closed', () => {
  assert.equal(mapDecision(record('approve', finding(1, 'met')), agreement, manifest).outcome, 'INDETERMINATE');
});

test('contradictory findings fail closed', () => {
  assert.equal(mapDecision(record('approve', finding(1, 'met'), finding(2, 'unmet')), agreement, manifest).outcome,
    'INDETERMINATE');
  assert.equal(mapDecision(record('reject', finding(1, 'met'), finding(2, 'uncertain')), agreement, manifest).outcome,
    'INDETERMINATE');
});

test('malformed or substituted evidence references fail closed', () => {
  for (const references of [[2], ['https://raw.githubusercontent.com/example/other'], [manifest[0].reference, manifest[0].reference]]) {
    assert.equal(mapDecision(record('approve', finding(1, 'met', references), finding(2, 'met')), agreement, manifest).outcome,
      'INDETERMINATE');
  }
});

test('undetermined verdict never authorises release', () => {
  assert.equal(mapDecision(record('undetermined', finding(1, 'met'), finding(2, 'unmet')), agreement, manifest).outcome,
    'INDETERMINATE');
});
