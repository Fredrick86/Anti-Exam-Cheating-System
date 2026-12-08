import type { StudentRecord } from '../types/eims';
import { parseQrPayload } from './eimsEngine';

export interface ExtractedIdFields {
  fullName: string;
  regNumber: string;
  programme: string;
}

export function normalizeExtractedIdFields(
  input: Partial<ExtractedIdFields>
): ExtractedIdFields {
  return {
    fullName: (input.fullName ?? '').replace(/\s+/g, ' ').trim(),
    regNumber: (input.regNumber ?? '').replace(/\s+/g, '').trim().toUpperCase(),
    programme: (input.programme ?? '').replace(/\s+/g, ' ').trim(),
  };
}

export interface CapturedQrDetails {
  regNumber: string;
  fullName: string | null;
  programme: string | null;
}

export function captureCandidateDetailsFromQr(
  rawPayload: string,
  students: StudentRecord[]
): CapturedQrDetails | null {
  const regNumber = parseQrPayload(rawPayload);
  if (!regNumber) return null;

  const matched = students.find(
    (s) => s.regNumber.trim().toUpperCase() === regNumber
  );

  return {
    regNumber,
    fullName: matched ? matched.fullName : null,
    programme: matched ? matched.programme : null,
  };
}
