import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessmentFundingAllowed } from '../app/assessment.mjs';

test('assessment spending requires explicit case authority and preserves the original single-case configuration', () => {
  const pilot = '6f61265a-56d1-4988-942b-ce976c56cba0';
  const next = '5ba9a475-b61a-45d5-914b-208742b8b409';
  assert.equal(assessmentFundingAllowed({}, pilot), false);
  assert.equal(assessmentFundingAllowed({ STUDIO_NEXT_FUNDED_AGREEMENT: '' }, pilot), false);
  assert.equal(assessmentFundingAllowed({ STUDIO_NEXT_FUNDED_AGREEMENT: pilot }, pilot), true);
  assert.equal(assessmentFundingAllowed({ STUDIO_NEXT_FUNDED_AGREEMENT: pilot }, next), false);
  assert.equal(assessmentFundingAllowed({ STUDIO_NEXT_FUNDED_AGREEMENT: `${pilot}, ${next}` }, next), true);
  assert.equal(assessmentFundingAllowed({ STUDIO_NEXT_FUNDED_AGREEMENT: `${pilot},*` }, pilot), false);
  assert.equal(assessmentFundingAllowed({ STUDIO_NEXT_FUNDED_AGREEMENT: Array(21).fill(pilot).join(',') }, pilot), false);
});
