import test from 'node:test';
import assert from 'node:assert/strict';
import {
  authenticateUser,
  calculateAttendanceSummary,
  createSeedRooms,
  createSeedStudents,
  createSeedUsers,
  createStaffAccount,
  DEFAULT_HALL_CAPACITY,
  hashPassword,
  incidentsToCsv,
  lookupCandidateForCheckIn,
  MAX_HALL_CAPACITY,
  parseExamIdRegNumber,
  parseQrPayload,
  PRIMARY_ADMIN_EMAIL,
  PRIMARY_ADMIN_PASSWORD,
  processQrScan,
  registerExamRoom,
  registerInvigilatorAccount,
  resolveLiveAlert,
  startEmptyExamSession,
  triggerSensorTelemetryAlert,
  verifyPassword,
} from './eimsEngine';
import { buildAttendanceReportData } from './pdfExport';

test('primary admin login resolves strictly to ADMIN', () => {
  const users = createSeedUsers();
  const res = authenticateUser(users, PRIMARY_ADMIN_EMAIL, PRIMARY_ADMIN_PASSWORD);
  assert.equal(res.ok, true);
  assert.equal(res.user?.role, 'ADMIN');
  assert.equal(res.user?.isPrimaryAdmin, true);

  const badPass = authenticateUser(users, PRIMARY_ADMIN_EMAIL, 'wrongpass');
  assert.equal(badPass.ok, false);
  assert.ok(badPass.error);
});

test('sign up creates INVIGILATOR and rejects duplicate or invalid emails', () => {
  const users = createSeedUsers();
  const dup = registerInvigilatorAccount(users, 'Dup User', PRIMARY_ADMIN_EMAIL, 'secret123');
  assert.equal(dup.ok, false);

  const invalid = registerInvigilatorAccount(users, 'Bad Email', 'not-an-email', 'secret123');
  assert.equal(invalid.ok, false);

  const created = registerInvigilatorAccount(users, 'Dr. Jane Doe', 'jane@uni.edu', 'pass1234');
  assert.equal(created.ok, true);
  assert.equal(created.user?.role, 'INVIGILATOR');
  assert.equal(created.users?.length, 2);

  const loginRes = authenticateUser(created.users!, 'jane@uni.edu', 'pass1234');
  assert.equal(loginRes.ok, true);
  assert.equal(loginRes.user?.role, 'INVIGILATOR');
});

test('exam session starts 100% empty with 80 desks and assigns desks only on valid QR scan', () => {
  const users = createSeedUsers();
  const invig = registerInvigilatorAccount(users, 'Invigilator One', 'inv1@uni.edu', 'pass1234').user!;
  const students = createSeedStudents();
  assert.equal(students.length, 114);
  assert.equal(students.every((s) => s.programme === 'B.Sc. Computer Science'), true);
  assert.equal(DEFAULT_HALL_CAPACITY, 80);
  assert.equal(MAX_HALL_CAPACITY, 80);

  const session = startEmptyExamSession('COMP 301 - System Analysis & Design', invig, 80);
  assert.equal(session.desks.length, 80);
  assert.equal(session.desks.every((d) => d.status === 'EMPTY' && d.student === null), true);
  assert.equal(session.alerts.length, 0);

  // Parse EXAMID QR payloads and 1D linear barcode payloads (Code 128 / Code 39)
  assert.equal(parseQrPayload('EXAMID:IN13/00046/25'), 'IN13/00046/25');
  assert.equal(parseQrPayload('in13/00046/25'), 'IN13/00046/25');
  assert.equal(parseQrPayload('*IN13/00046/25*\n'), 'IN13/00046/25');
  assert.equal(parseQrPayload('  IN13/00128/25  '), 'IN13/00128/25');

  // Valid scan assigns Desk 01
  const scan1 = processQrScan(session, students, 'EXAMID:IN13/00046/25');
  assert.equal(scan1.outcome, 'ASSIGNED');
  assert.equal(scan1.assignedDeskNumber, 1);
  assert.equal(scan1.session.desks[0].status, 'VERIFIED');
  assert.equal(scan1.session.desks[0].student?.fullName, 'Peter Mogaka');
  assert.equal(scan1.session.desks.filter((d) => d.status === 'VERIFIED').length, 1);

  // Duplicate scan triggers RED Proxy Impersonation Alert
  const dupScan = processQrScan(scan1.session, students, 'IN13/00046/25');
  assert.equal(dupScan.outcome, 'DUPLICATE_IMPERSONATION');
  assert.match(dupScan.message, /already verified at Desk 01/i);
  assert.equal(dupScan.session.desks[0].status, 'ALERT');
  assert.equal(dupScan.session.alerts.length, 1);
  assert.equal(dupScan.session.alerts[0].type, 'PROXY_IMPERSONATION');

  // Unregistered scan blocks entry and creates UNREGISTERED_ID alert
  const unregScan = processQrScan(dupScan.session, students, 'EXAMID:FAKE/999');
  assert.equal(unregScan.outcome, 'UNREGISTERED');
  assert.equal(unregScan.session.alerts[0].type, 'UNREGISTERED_ID');
});

test('EXAMID parser and candidate lookup prepare check-in modal without mutating desks', () => {
  const users = createSeedUsers();
  const invig = registerInvigilatorAccount(users, 'Invigilator One', 'inv1@uni.edu', 'pass1234').user!;
  const students = createSeedStudents();
  const session = startEmptyExamSession('COMP 301 - System Analysis & Design', invig, 16);

  const parsedExamId = parseExamIdRegNumber('examid: in13/00046/25 \n');
  assert.deepEqual(parsedExamId, { regNumber: 'IN13/00046/25', hasExamIdPrefix: true });

  const emptyExamId = parseExamIdRegNumber('EXAMID:   ');
  assert.deepEqual(emptyExamId, { regNumber: null, hasExamIdPrefix: true });

  const lookup = lookupCandidateForCheckIn(session, students, 'EXAMID:IN13/00046/25');
  assert.equal(lookup.status, 'MATCHED');
  if (lookup.status === 'MATCHED') {
    assert.equal(lookup.regNumber, 'IN13/00046/25');
    assert.equal(lookup.hasExamIdPrefix, true);
    assert.equal(lookup.student.fullName, 'Peter Mogaka');
    assert.equal(lookup.suggestedDeskNumber, 1);
  }
  // Hall remains empty until confirmed via processQrScan
  assert.equal(session.desks.every((d) => d.status === 'EMPTY'), true);

  const confirmed = processQrScan(session, students, lookup.regNumber!, 1);
  assert.equal(confirmed.outcome, 'ASSIGNED');

  // Re-scanning EXAMID:IN13/00046/25 after check-in blocks modal and raises impersonation alert
  const dupLookup = lookupCandidateForCheckIn(confirmed.session, students, 'EXAMID:IN13/00046/25');
  assert.equal(dupLookup.status, 'DUPLICATE_IMPERSONATION');
  if (dupLookup.status === 'DUPLICATE_IMPERSONATION') {
    assert.equal(dupLookup.regNumber, 'IN13/00046/25');
    assert.equal(dupLookup.existingDeskNumber, 1);
    assert.equal(dupLookup.alert.type, 'PROXY_IMPERSONATION');
  }

  // Unregistered EXAMID lookup parses regNumber and raises UNREGISTERED_ID alert
  const unregLookup = lookupCandidateForCheckIn(confirmed.session, students, 'EXAMID:FAKE/999');
  assert.equal(unregLookup.status, 'UNREGISTERED');
  if (unregLookup.status === 'UNREGISTERED') {
    assert.equal(unregLookup.regNumber, 'FAKE/999');
    assert.equal(unregLookup.alert.type, 'UNREGISTERED_ID');
  }
});

test('sensor telemetry alert can be dismissed to restore green or confirmed into audit log', () => {
  const users = createSeedUsers();
  const invig = registerInvigilatorAccount(users, 'Invigilator One', 'inv1@uni.edu', 'pass1234').user!;
  const students = createSeedStudents();
  const session0 = startEmptyExamSession('COMP 305 - Database Systems', invig, 8);
  const scan = processQrScan(session0, students, 'IN13/00128/25');

  // Trigger RF burst on Desk 01
  const triggered = triggerSensorTelemetryAlert(scan.session, 1, 'RF_BLUETOOTH_BURST');
  assert.ok(triggered.alert);
  assert.equal(triggered.session.desks[0].status, 'ALERT');
  assert.equal(triggered.alert.confidence, 94);

  // Dismiss false positive -> restores Desk 01 to VERIFIED (Green)
  const dismissed = resolveLiveAlert(triggered.session, triggered.alert.id, 'DISMISSED', invig);
  assert.equal(dismissed.incident, null);
  assert.equal(dismissed.session.desks[0].status, 'VERIFIED');
  assert.equal(dismissed.session.alerts[0].status, 'DISMISSED');

  // Trigger Smartwatch anomaly and confirm violation -> creates DisciplinaryIncident & exports CSV
  const triggered2 = triggerSensorTelemetryAlert(dismissed.session, 1, 'SMARTWATCH_GAZE_ANOMALY');
  const confirmed = resolveLiveAlert(triggered2.session, triggered2.alert!.id, 'CONFIRMED', invig);
  assert.ok(confirmed.incident);
  assert.equal(confirmed.incident.studentName, 'Maxwel Kimaiyo Wafula');
  assert.equal(confirmed.incident.courseUnit, 'COMP 305 - Database Systems');
  assert.equal(confirmed.session.desks[0].status, 'VERIFIED');
  assert.equal(confirmed.session.desks[0].confirmedIncidentCount, 1);

  const csv = incidentsToCsv([confirmed.incident]);
  assert.match(csv, /Maxwel Kimaiyo Wafula/);
  assert.match(csv, /IN13\/00128\/25/);
});

test('passwords use unique salted SHA-256 hashes and never store plaintext password fields', () => {
  const hashA = hashPassword('ExamPass123');
  const hashB = hashPassword('ExamPass123');
  assert.match(hashA, /^sha256\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.notEqual(hashA, hashB);
  assert.equal(verifyPassword('ExamPass123', hashA), true);
  assert.equal(verifyPassword('WrongPass', hashA), false);

  const seedUsers = createSeedUsers();
  assert.equal('password' in seedUsers[0], false);
  assert.match(seedUsers[0].passwordHash, /^sha256\$/);

  const staffRes = createStaffAccount(
    seedUsers,
    'Prof. Mercy Wanjiku',
    'mercy@uni.edu',
    'StaffSecret9',
    'INVIGILATOR'
  );
  assert.equal(staffRes.ok, true);
  assert.ok(staffRes.user);
  assert.equal('password' in staffRes.user, false);
  assert.equal(verifyPassword('StaffSecret9', staffRes.user.passwordHash), true);

  const loginRes = authenticateUser(staffRes.users!, 'mercy@uni.edu', 'StaffSecret9');
  assert.equal(loginRes.ok, true);
  assert.equal(loginRes.user?.role, 'INVIGILATOR');
});

test('seeded rooms include TC 1 through TC 54 and admin room registration rejects duplicates', () => {
  const rooms = createSeedRooms();
  assert.equal(rooms.length, 54);
  assert.equal(rooms[0].roomCode, 'TC 1');
  assert.equal(rooms[31].roomCode, 'TC 32');
  assert.equal(rooms[53].roomCode, 'TC 54');
  assert.equal(rooms[31].building, 'TC Building');

  const dup = registerExamRoom(rooms, 'tc 32', 'TC Building');
  assert.equal(dup.ok, false);

  const added = registerExamRoom(rooms, 'LH 12', 'Science Complex');
  assert.equal(added.ok, true);
  assert.equal(added.room?.roomCode, 'LH 12');
  assert.equal(added.rooms?.length, 55);
});

test('calculateAttendanceSummary computes assigned vs empty percentages in real time', () => {
  const users = createSeedUsers();
  const invig = registerInvigilatorAccount(users, 'Invig Two', 'inv2@uni.edu', 'pass1234').user!;
  const students = createSeedStudents();

  const session = startEmptyExamSession('COMP 301 - System Analysis & Design', invig, 16, {
    roomCode: 'TC 32',
    building: 'TC Building',
  });
  assert.equal(session.roomCode, 'TC 32');
  assert.equal(session.roomBuilding, 'TC Building');

  const emptySummary = calculateAttendanceSummary(session.desks);
  assert.equal(emptySummary.assignedDesks, 0);
  assert.equal(emptySummary.emptyDesks, 16);
  assert.equal(emptySummary.assignedPercent, 0);
  assert.equal(emptySummary.emptyPercent, 100);

  const after1 = processQrScan(session, students, 'EXAMID:IN13/00046/25');
  const after2 = processQrScan(after1.session, students, 'EXAMID:IN13/00128/25');
  const summary2 = calculateAttendanceSummary(after2.session.desks);
  assert.equal(summary2.assignedDesks, 2);
  assert.equal(summary2.emptyDesks, 14);
  assert.equal(summary2.assignedPercent, 12.5);
  assert.equal(summary2.emptyPercent, 87.5);
});

test('buildAttendanceReportData exports checked-in candidates and 80-desk summary for PDF generation', () => {
  const users = createSeedUsers();
  const invig = registerInvigilatorAccount(users, 'Dr. Jane Doe', 'jane@uni.edu', 'pass1234').user!;
  const students = createSeedStudents();

  const session = startEmptyExamSession('COMP 301 - System Analysis & Design', invig, 80, {
    roomCode: 'TC 32',
    building: 'TC Building',
  });
  const scan1 = processQrScan(session, students, 'EXAMID:IN13/00206/25');
  const scan2 = processQrScan(scan1.session, students, 'EXAMID:IN13/00128/25');

  const report = buildAttendanceReportData(scan2.session, '2026-12-09T10:00:00.000Z');
  assert.equal(report.totalDesks, 80);
  assert.equal(report.assignedDesks, 2);
  assert.equal(report.emptyDesks, 78);
  assert.equal(report.assignedPercent, 2.5);
  assert.equal(report.emptyPercent, 97.5);
  assert.equal(report.filename, 'attendance-tc-32-comp-301-2026-12-09.pdf');
  assert.equal(report.rows.length, 2);
  assert.equal(report.rows[0].fullName, 'Purity Kemunto');
  assert.equal(report.rows[0].programme, 'B.Sc. Computer Science');
  assert.equal(report.rows[1].fullName, 'Maxwel Kimaiyo Wafula');
});

test('combined hall multi-unit seating separates same-unit neighbors and blocks unlisted candidates', () => {
  const users = createSeedUsers();
  const invig = registerInvigilatorAccount(users, 'Invigilator Two', 'inv2@uni.edu', 'pass1234').user!;
  const students = createSeedStudents();

  const unitA = 'COMP 301 - System Analysis & Design';
  const unitB = 'COMP 305 - Database Systems';

  const session = startEmptyExamSession(
    'COMP 301 + COMP 305',
    invig,
    16,
    { roomCode: 'TC 2', building: 'TC Building' },
    new Date().toISOString(),
    [],
    [
      { courseUnit: unitA, regNumbers: ['IN13/00046/25', 'IN13/00128/25'] },
      { courseUnit: unitB, regNumbers: ['IN13/00206/25'] },
    ],
    8
  );

  // 1. First COMP 301 candidate takes Desk 01
  const s1 = processQrScan(session, students, 'EXAMID:IN13/00046/25');
  assert.equal(s1.outcome, 'ASSIGNED');
  assert.equal(s1.assignedDeskNumber, 1);
  assert.equal(s1.session.desks[0].courseUnit, unitA);

  // 2. Second COMP 301 candidate must skip Desk 02 (adjacent to Desk 01) and take Desk 03
  const s2 = processQrScan(s1.session, students, 'EXAMID:IN13/00128/25');
  assert.equal(s2.outcome, 'ASSIGNED');
  assert.equal(s2.assignedDeskNumber, 3);
  assert.equal(s2.session.desks[2].courseUnit, unitA);

  // 3. COMP 305 candidate safely fills the interleaved Desk 02 between them
  const s3 = processQrScan(s2.session, students, 'EXAMID:IN13/00206/25');
  assert.equal(s3.outcome, 'ASSIGNED');
  assert.equal(s3.assignedDeskNumber, 2);
  assert.equal(s3.session.desks[1].courseUnit, unitB);

  // 4. Student not listed on either unit roster is blocked
  const blocked = processQrScan(s3.session, students, 'EXAMID:IN13/00186/25');
  assert.equal(blocked.outcome, 'NOT_ENROLLED_IN_UNIT');
  assert.equal(blocked.alert?.type, 'NOT_ENROLLED_IN_UNIT');
});
