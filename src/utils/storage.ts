import type {
  DisciplinaryIncident,
  ExamRoom,
  ExamSession,
  HallSettings,
  StudentRecord,
  UserAccount,
} from '../types/eims';
import {
  createSeedRooms,
  createSeedStudents,
  createSeedUsers,
  DEFAULT_HALL_CAPACITY,
  hashPassword,
  MASTER_COMPUTER_SCIENCE_STUDENTS,
  MAX_HALL_CAPACITY,
  PRIMARY_ADMIN_EMAIL,
  PRIMARY_ADMIN_PASSWORD,
  verifyPassword,
} from './eimsEngine';

const KEYS = {
  USERS: 'eims_users_v1',
  CURRENT_USER_ID: 'eims_current_user_id_v1',
  STUDENTS: 'eims_students_v3',
  STUDENTS_MASTER_SEEDED: 'eims_master_students_seeded_v3',
  ROOMS: 'eims_rooms_v1',
  ROOMS_SEEDED: 'eims_rooms_seeded_v1',
  HALL_SETTINGS: 'eims_hall_settings_v1',
  HALL_CAPACITY_80_MIGRATED: 'eims_hall_capacity_80_migrated_v1',
  ACTIVE_SESSION: 'eims_active_session_v1',
  COMPLETED_SESSIONS: 'eims_completed_sessions_v1',
  INCIDENTS: 'eims_incidents_v1',
} as const;

export const DEFAULT_MASTER_STUDENTS = MASTER_COMPUTER_SCIENCE_STUDENTS;

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

type LegacyStoredUser = Partial<UserAccount> & { password?: string };

function sanitizeStoredUser(raw: LegacyStoredUser): { user: UserAccount; changed: boolean } {
  const email = typeof raw.email === 'string' ? raw.email.trim().toLowerCase() : '';
  const isPrimary = email === PRIMARY_ADMIN_EMAIL;
  const hasLegacyPassword = typeof raw.password === 'string';

  let passwordHash = typeof raw.passwordHash === 'string' ? raw.passwordHash : '';
  let changed = hasLegacyPassword || !passwordHash;

  if (!passwordHash && hasLegacyPassword && raw.password) {
    passwordHash = hashPassword(raw.password);
    changed = true;
  }

  if (isPrimary) {
    if (!passwordHash || !verifyPassword(PRIMARY_ADMIN_PASSWORD, passwordHash)) {
      passwordHash = hashPassword(PRIMARY_ADMIN_PASSWORD);
      changed = true;
    }
    if (raw.role !== 'ADMIN' || !raw.isPrimaryAdmin || !raw.invigilatorActive) {
      changed = true;
    }
  }

  const user: UserAccount = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fullName: typeof raw.fullName === 'string' && raw.fullName ? raw.fullName : 'Examination Staff',
    email,
    passwordHash,
    role: isPrimary ? 'ADMIN' : raw.role === 'ADMIN' ? 'ADMIN' : 'INVIGILATOR',
    isPrimaryAdmin: isPrimary,
    invigilatorActive: isPrimary ? true : Boolean(raw.invigilatorActive ?? true),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : new Date().toISOString(),
  };

  return { user, changed };
}

export function loadUsers(): UserAccount[] {
  const stored = safeReadJson<LegacyStoredUser[] | null>(KEYS.USERS, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    const seeded = createSeedUsers();
    safeWriteJson(KEYS.USERS, seeded);
    return seeded;
  }

  let needsPersist = false;
  const normalized = stored.map((raw) => {
    const { user, changed } = sanitizeStoredUser(raw);
    if (changed) needsPersist = true;
    return user;
  });

  // Ensure Primary Admin is always present with ADMIN role and valid hashed credentials
  const hasPrimary = normalized.some(
    (u) => u.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL
  );
  if (!hasPrimary) {
    const updated = [...createSeedUsers(), ...normalized];
    safeWriteJson(KEYS.USERS, updated);
    return updated;
  }

  if (needsPersist) {
    safeWriteJson(KEYS.USERS, normalized);
  }
  return normalized;
}

export function saveUsers(users: UserAccount[]): void {
  const sanitized = users.map((u) => sanitizeStoredUser(u).user);
  safeWriteJson(KEYS.USERS, sanitized);
}

export function loadCurrentUserId(): string | null {
  try {
    return localStorage.getItem(KEYS.CURRENT_USER_ID);
  } catch {
    return null;
  }
}

export function saveCurrentUserId(userId: string | null): void {
  try {
    if (userId) {
      localStorage.setItem(KEYS.CURRENT_USER_ID, userId);
    } else {
      localStorage.removeItem(KEYS.CURRENT_USER_ID);
    }
  } catch {
    // Ignore storage errors
  }
}

function markMasterStudentsSeeded(): void {
  try {
    localStorage.setItem(KEYS.STUDENTS_MASTER_SEEDED, 'true');
  } catch {
    // Ignore storage errors
  }
}

export function loadStudents(): StudentRecord[] {
  const stored = safeReadJson<StudentRecord[] | null>(KEYS.STUDENTS, null);
  const seeded = createSeedStudents();

  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    safeWriteJson(KEYS.STUDENTS, seeded);
    markMasterStudentsSeeded();
    return seeded;
  }

  let hasMasterSeedFlag = false;
  try {
    hasMasterSeedFlag = localStorage.getItem(KEYS.STUDENTS_MASTER_SEEDED) === 'true';
  } catch {
    hasMasterSeedFlag = false;
  }

  if (!hasMasterSeedFlag) {
    const existingRegs = new Set(stored.map((s) => s.regNumber.trim().toUpperCase()));
    const missingDefaults = seeded.filter(
      (s) => !existingRegs.has(s.regNumber.trim().toUpperCase())
    );
    const merged = missingDefaults.length > 0 ? [...stored, ...missingDefaults] : stored;
    safeWriteJson(KEYS.STUDENTS, merged);
    markMasterStudentsSeeded();
    return merged;
  }

  return stored;
}

export function saveStudents(students: StudentRecord[]): void {
  safeWriteJson(KEYS.STUDENTS, students);
  markMasterStudentsSeeded();
}

export function loadHallSettings(): HallSettings {
  const stored = safeReadJson<HallSettings | null>(KEYS.HALL_SETTINGS, null);
  let migratedTo80 = false;
  try {
    migratedTo80 = localStorage.getItem(KEYS.HALL_CAPACITY_80_MIGRATED) === 'true';
  } catch {
    migratedTo80 = false;
  }

  if (!stored || typeof stored.capacity !== 'number' || stored.capacity < 1) {
    const initial: HallSettings = { capacity: DEFAULT_HALL_CAPACITY };
    safeWriteJson(KEYS.HALL_SETTINGS, initial);
    try {
      localStorage.setItem(KEYS.HALL_CAPACITY_80_MIGRATED, 'true');
    } catch {
      // Ignore
    }
    return initial;
  }

  if (!migratedTo80) {
    const upgradedCapacity =
      stored.capacity === 16 || stored.capacity === 64
        ? DEFAULT_HALL_CAPACITY
        : Math.min(MAX_HALL_CAPACITY, stored.capacity);
    const updated: HallSettings = { capacity: upgradedCapacity };
    safeWriteJson(KEYS.HALL_SETTINGS, updated);
    try {
      localStorage.setItem(KEYS.HALL_CAPACITY_80_MIGRATED, 'true');
    } catch {
      // Ignore
    }
    return updated;
  }

  return {
    capacity: Math.max(1, Math.min(MAX_HALL_CAPACITY, stored.capacity)),
  };
}

export function saveHallSettings(settings: HallSettings): void {
  safeWriteJson(KEYS.HALL_SETTINGS, settings);
  try {
    localStorage.setItem(KEYS.HALL_CAPACITY_80_MIGRATED, 'true');
  } catch {
    // Ignore
  }
}

export function loadActiveSession(): ExamSession | null {
  return safeReadJson<ExamSession | null>(KEYS.ACTIVE_SESSION, null);
}

export function saveActiveSession(session: ExamSession | null): void {
  if (!session) {
    try {
      localStorage.removeItem(KEYS.ACTIVE_SESSION);
    } catch {
      // Ignore
    }
    return;
  }
  safeWriteJson(KEYS.ACTIVE_SESSION, session);
}

export function loadCompletedSessions(): ExamSession[] {
  const stored = safeReadJson<ExamSession[] | null>(KEYS.COMPLETED_SESSIONS, null);
  return Array.isArray(stored) ? stored : [];
}

export function saveCompletedSessions(sessions: ExamSession[]): void {
  safeWriteJson(KEYS.COMPLETED_SESSIONS, sessions.slice(0, 20));
}

export function loadIncidents(): DisciplinaryIncident[] {
  const stored = safeReadJson<DisciplinaryIncident[] | null>(KEYS.INCIDENTS, null);
  return Array.isArray(stored) ? stored : [];
}

export function saveIncidents(incidents: DisciplinaryIncident[]): void {
  safeWriteJson(KEYS.INCIDENTS, incidents);
}

function markRoomsSeeded(): void {
  try {
    localStorage.setItem(KEYS.ROOMS_SEEDED, 'true');
  } catch {
    // Ignore storage errors
  }
}

export function loadRooms(): ExamRoom[] {
  const stored = safeReadJson<ExamRoom[] | null>(KEYS.ROOMS, null);
  const seeded = createSeedRooms();

  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    safeWriteJson(KEYS.ROOMS, seeded);
    markRoomsSeeded();
    return seeded;
  }

  let hasRoomsSeedFlag = false;
  try {
    hasRoomsSeedFlag = localStorage.getItem(KEYS.ROOMS_SEEDED) === 'true';
  } catch {
    hasRoomsSeedFlag = false;
  }

  if (!hasRoomsSeedFlag) {
    const existingCodes = new Set(stored.map((r) => r.roomCode.trim().toUpperCase()));
    const missingDefaults = seeded.filter(
      (r) => !existingCodes.has(r.roomCode.trim().toUpperCase())
    );
    const merged = missingDefaults.length > 0 ? [...stored, ...missingDefaults] : stored;
    safeWriteJson(KEYS.ROOMS, merged);
    markRoomsSeeded();
    return merged;
  }

  return stored;
}

export function saveRooms(rooms: ExamRoom[]): void {
  safeWriteJson(KEYS.ROOMS, rooms);
  markRoomsSeeded();
}
