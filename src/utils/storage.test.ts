import test from 'node:test';
import assert from 'node:assert/strict';
import { authenticateUser, PRIMARY_ADMIN_EMAIL, PRIMARY_ADMIN_PASSWORD, verifyPassword } from './eimsEngine';
import {
  DEFAULT_MASTER_STUDENTS,
  loadCompletedSessions,
  loadHallSettings,
  loadRooms,
  loadStudents,
  loadUsers,
  saveCompletedSessions,
  saveHallSettings,
  saveRooms,
  saveStudents,
} from './storage';

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return store;
}

test('loadStudents initializes all 114 Computer Science students on fresh storage', () => {
  installMockLocalStorage();
  const students = loadStudents();
  assert.equal(students.length, 114);
  assert.equal(students.every((s) => s.programme === 'B.Sc. Computer Science'), true);
  assert.deepEqual(
    students.map((s) => ({ regNumber: s.regNumber, fullName: s.fullName })),
    DEFAULT_MASTER_STUDENTS.map((s) => ({ regNumber: s.regNumber, fullName: s.fullName }))
  );
});

test('loadStudents recovers default 114 students from empty array and persists admin edits', () => {
  const store = installMockLocalStorage();
  store.set('eims_students_v3', '[]');

  const recovered = loadStudents();
  assert.equal(recovered.length, 114);
  assert.equal(recovered[0].fullName, 'Purity Kemunto');
  assert.equal(recovered[recovered.length - 1].fullName, 'Tom Ojijo');

  // After initialization, admin edits/deletions persist across reloads
  const afterDelete = recovered.filter((s) => s.regNumber !== 'IN13/00023/25');
  saveStudents(afterDelete);
  const reloaded = loadStudents();
  assert.equal(reloaded.length, 113);
});

test('loadHallSettings defaults to 80 desks and upgrades legacy 64-desk config', () => {
  const store = installMockLocalStorage();
  assert.equal(loadHallSettings().capacity, 80);

  // Simulate legacy 64-desk setting without migration flag
  store.clear();
  store.set('eims_hall_settings_v1', JSON.stringify({ capacity: 64 }));
  assert.equal(loadHallSettings().capacity, 80);

  // Explicit admin change persists afterwards
  saveHallSettings({ capacity: 72 });
  assert.equal(loadHallSettings().capacity, 72);
});

test('loadUsers seeds hashed Primary Admin and strips legacy plaintext passwords on migration', () => {
  const store = installMockLocalStorage();
  const seededUsers = loadUsers();
  assert.equal(seededUsers.length, 1);
  assert.equal('password' in seededUsers[0], false);
  assert.equal(verifyPassword(PRIMARY_ADMIN_PASSWORD, seededUsers[0].passwordHash), true);

  // Inject legacy plaintext user accounts
  store.set(
    'eims_users_v1',
    JSON.stringify([
      {
        id: 'usr-primary-admin',
        fullName: 'Chief Examination Administrator',
        email: PRIMARY_ADMIN_EMAIL,
        password: PRIMARY_ADMIN_PASSWORD,
        role: 'ADMIN',
        isPrimaryAdmin: true,
        invigilatorActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'usr-legacy-inv',
        fullName: 'Legacy Invigilator',
        email: 'legacy@uni.edu',
        password: 'legacyPassword99',
        role: 'INVIGILATOR',
        isPrimaryAdmin: false,
        invigilatorActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
      },
    ])
  );

  const migrated = loadUsers();
  assert.equal(migrated.length, 2);
  for (const user of migrated) {
    assert.equal('password' in user, false);
    assert.match(user.passwordHash, /^sha256\$/);
  }

  // Raw persisted JSON must not contain any plaintext password keys or legacy plaintext values
  const persistedRaw = store.get('eims_users_v1') ?? '';
  assert.equal(persistedRaw.includes('"password"'), false);
  assert.equal(persistedRaw.includes('legacyPassword99'), false);

  const adminAuth = authenticateUser(migrated, PRIMARY_ADMIN_EMAIL, PRIMARY_ADMIN_PASSWORD);
  assert.equal(adminAuth.ok, true);
  const legacyAuth = authenticateUser(migrated, 'legacy@uni.edu', 'legacyPassword99');
  assert.equal(legacyAuth.ok, true);
});

test('loadRooms initializes TC 1-54 and persists admin-registered rooms across reloads', () => {
  installMockLocalStorage();
  const initialRooms = loadRooms();
  assert.equal(initialRooms.length, 54);
  assert.equal(initialRooms.some((r) => r.roomCode === 'TC 32'), true);

  const customRoom = {
    id: 'room-custom-1',
    roomCode: 'LH 10',
    building: 'Main Tuition Block',
    createdAt: '2026-01-01T00:00:00.000Z',
  };
  saveRooms([customRoom, ...initialRooms]);
  const reloaded = loadRooms();
  assert.equal(reloaded.length, 55);
  assert.equal(reloaded[0].roomCode, 'LH 10');

  saveCompletedSessions([]);
  assert.deepEqual(loadCompletedSessions(), []);
});
