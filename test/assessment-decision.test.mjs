import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mapDecision } from '../app/assessment.mjs';

const agreement = { version: { terms: { criteria: ['One output per key', 'All supported clients'] } } };
const references = ['https://raw.githubusercontent.com/example/report'];
const finding = (criterion, status, indexes = [1]) => JSON.stringify({
  criterion, status, finding: 'The linked report covers this criterion.', references: indexes, limitation: 'Report only.',
});
const record = (verdict, ...findings) => ({ verdict, reason: 'Recorded reason', evidence_findings: findings });

test('only complete, cited and consistent criterion findings can authorise a settlement outcome', () => {
  const mapped = mapDecision(record('approve', finding(1, 'met'), finding(2, 'met')), agreement, references);
  assert.equal(mapped.outcome, 'FULFILLED');
  assert.deepEqual(mapped.findings[0].references, references);
  assert.equal(mapDecision(record('reject', finding(1, 'unmet'), finding(2, 'uncertain')), agreement, references).outcome, 'NOT_FULFILLED');
  for (const decision of [
    record('approve', finding(1, 'met'), finding(2, 'unmet')),
    record('approve', finding(1, 'met'), finding(2, 'met', [2])),
    record('approve', finding(1, 'met'), finding(1, 'met')),
    record('reject', finding(1, 'met'), finding(2, 'uncertain')),
    record('undetermined', finding(1, 'met'), finding(2, 'unmet')),
  ]) assert.equal(mapDecision(decision, agreement, references).outcome, 'INDETERMINATE');
});
