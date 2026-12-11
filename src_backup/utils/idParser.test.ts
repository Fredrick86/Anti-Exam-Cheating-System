import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedStudents } from './eimsEngine';
import {
  captureCandidateDetailsFromQr,
  normalizeExtractedIdFields,
} from './idParser';

test('normalizeExtractedIdFields cleans printed student card fields', () => {
  const result = normalizeExtractedIdFields({
    fullName: '  MAXWEL   KIMAIYO WAFULA ',
    regNumber: ' in13/00128/25 ',
    programme: ' BACHELOR OF SCIENCE IN  COMPUTER SCIENCE ',
  });

  assert.equal(result.fullName, 'MAXWEL KIMAIYO WAFULA');
  assert.equal(result.regNumber, 'IN13/00128/25');
  assert.equal(result.programme, 'BACHELOR OF SCIENCE IN COMPUTER SCIENCE');
});

test('captureCandidateDetailsFromQr extracts reg number and matched name', () => {
  const students = createSeedStudents();
  const matched = captureCandidateDetailsFromQr('EXAMID:IN13/00128/25', students);
  assert.ok(matched);
  assert.equal(matched.regNumber, 'IN13/00128/25');
  assert.equal(matched.fullName, 'Maxwel Kimaiyo Wafula');

  const unknown = captureCandidateDetailsFromQr('EXAMID:FAKE/2025/999', students);
  assert.ok(unknown);
  assert.equal(unknown.regNumber, 'FAKE/2025/999');
  assert.equal(unknown.fullName, null);
});
