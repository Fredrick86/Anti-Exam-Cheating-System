import type {
  AlertType,
  DeskAssignment,
  DisciplinaryIncident,
  ExamRoom,
  ExamSession,
  LiveAlert,
  StudentRecord,
  UnitRosterEntry,
  UserAccount,
  UserRole,
} from '../types/eims';
import { IMPORTED_STUDENTS } from '../data/importedStudents';

export const PRIMARY_ADMIN_EMAIL = 'group7b@gmail.com';
export const PRIMARY_ADMIN_PASSWORD = '987654321';
export const DEFAULT_HALL_CAPACITY = 80;
export const MAX_HALL_CAPACITY = 80;
export const MIN_ATTENDANCE_PERCENTAGE = 25;

export const PRESET_COURSE_UNITS = [
  'COMP 301 - System Analysis & Design',
  'COMP 305 - Database Systems',
  'COMP 312 - Data Communication & Networks',
  'COMP 320 - Artificial Intelligence & Ethics',
  'SENG 314 - Software Verification & Quality',
];

export function formatDeskLabel(deskNumber: number): string {
  return `Desk ${String(deskNumber).padStart(2, '0')}`;
}

export function formatQrPayload(regNumber: string): string {
  return `EXAMID:${regNumber.trim().toUpperCase()}`;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function sha256Hex(input: string): string {
  const utf8 = new TextEncoder().encode(input);
  const bitLen = utf8.length * 8;
  const paddedLen = Math.ceil((utf8.length + 9) / 64) * 64;
  const bytes = new Uint8Array(paddedLen);
  bytes.set(utf8);
  bytes[utf8.length] = 0x80;

  const view = new DataView(bytes.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return h.map((val) => val.toString(16).padStart(8, '0')).join('');
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

const HASH_ITERATIONS = 1000;

export function hashPassword(password: string, salt = generateSalt()): string {
  let digest = `${salt}:${password}`;
  for (let i = 0; i < HASH_ITERATIONS; i += 1) {
    digest = sha256Hex(`${salt}:${digest}`);
  }
  return `sha256$${salt}$${digest}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'sha256' || !parts[1] || !parts[2]) {
    return false;
  }
  const computed = hashPassword(password, parts[1]);
  return constantTimeEqual(computed, storedHash);
}

export function resolveEffectiveRole(user: UserAccount): UserRole {
  if (user.email.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    return 'ADMIN';
  }
  return user.role === 'ADMIN' ? 'ADMIN' : 'INVIGILATOR';
}

export function createSeedUsers(now = new Date().toISOString()): UserAccount[] {
  return [
    {
      id: 'usr-primary-admin',
      fullName: 'Chief Examination Administrator',
      email: PRIMARY_ADMIN_EMAIL,
      passwordHash: hashPassword(PRIMARY_ADMIN_PASSWORD),
      role: 'ADMIN',
      isPrimaryAdmin: true,
      invigilatorActive: true,
      createdAt: now,
    },
  ];
}

export const MASTER_COMPUTER_SCIENCE_STUDENTS: ReadonlyArray<
  Pick<StudentRecord, 'regNumber' | 'fullName' | 'programme'>
> = [
  { regNumber: 'IN13/00206/25', fullName: 'Purity Kemunto', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00186/25', fullName: 'Humphrey Okoth', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00150/25', fullName: 'Zablon Junior', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00150/25', fullName: 'Brian Ombambia', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00197/25', fullName: 'Bright Mokaya', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00205/25', fullName: 'Brian Osoro', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00207/25', fullName: 'Clinton Ouko', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00202/25', fullName: 'Japhet Nyachio', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00193/25', fullName: 'Filbert Bosire', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00148/25', fullName: 'Emmanuel Kibiwott', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00176/25', fullName: 'Marion Chloe', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00187/25', fullName: 'Ayako Ernest', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00166/23', fullName: 'Dalton Marube', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00127/25', fullName: 'Doreen Bahati', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00089/25', fullName: 'Sheila Kimani', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00083/25', fullName: 'Rahma Nyambura', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00138/25', fullName: 'Wayne Osoro', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00204/25', fullName: 'Benard Odhiambo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00162/25', fullName: 'David Akoyi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00143/25', fullName: 'Laurine Cherotich', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00152/25', fullName: 'Faith Chepkemoi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00130/25', fullName: 'Esther Nyanchama', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00203/25', fullName: 'Caleb Omwamba', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00016/25', fullName: 'Shem Douglas', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00108/25', fullName: 'Kevin Maranga', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00116/25', fullName: 'Selah Kayanzi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00167/25', fullName: 'Jefferson Dipondo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00215/25', fullName: 'Abed Koech', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00191/25', fullName: 'Jaspher Omari', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00136/25', fullName: 'John Kamau', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00165/25', fullName: 'Isaac Kiama', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00133/25', fullName: 'Charles Akashar', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00132/25', fullName: 'Kevin Kiprotich', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00185/25', fullName: 'Maurice Langa', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00163/25', fullName: 'Emmanuel Brian', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00158/25', fullName: 'Xaviar Barasa', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00184/25', fullName: 'Wendy Achieng', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00171/25', fullName: 'Gloria Luyali', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00210/25', fullName: 'Brian Omondi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00124/25', fullName: 'Samuel Chonjo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00209/25', fullName: 'Martin Otieno', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00218/25', fullName: 'Douglas Mwebi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00125/25', fullName: 'Ezra Ngetich', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00123/25', fullName: 'Kelvin Kipkirui', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00164/25', fullName: 'Collins Wandera', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00129/25', fullName: 'Elisha Tarus', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00110/25', fullName: 'David Onyadi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00146/25', fullName: 'Dancan Kipngeno', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00211/25', fullName: 'Edward Barak', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00119/25', fullName: 'Mokeira Derick', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00183/25', fullName: 'Alphonce Oduor', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00106/25', fullName: 'Austine Oduor', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00140/25', fullName: 'John Mbote', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00112/25', fullName: 'Amos Mogaka', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00113/25', fullName: 'Mangeyi Hellen', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00118/25', fullName: 'Dorcas Chepkirui', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00008/25', fullName: 'Paul Maina', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00128/25', fullName: 'Maxwel Kimaiyo Wafula', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00135/25', fullName: 'Dalton Njenga', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00046/25', fullName: 'Peter Mogaka', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00173/25', fullName: 'Thiery Chivini', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00179/25', fullName: 'John Wasaka', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00080/25', fullName: 'John Njenga', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00055/25', fullName: 'Fredrick Ongware', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00170/25', fullName: 'Ronney Ochieng', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00244/25', fullName: 'Collins Ogechi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00011/25', fullName: 'Mogoi Clinton', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00043/25', fullName: 'Samwel Nyabuto', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/0047/25', fullName: 'Bilgah Mokaya', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00033/25', fullName: 'Humphrey Okoth', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00192/25', fullName: 'Brian Nchaga', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00008/25', fullName: 'Caleb Mokaya', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00020/25', fullName: 'Geoffrey Otieno', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00057/25', fullName: 'Faith Madafu', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00034/25', fullName: 'Benard Opingo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00030/25', fullName: 'Doncarlos Ouma', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00005/25', fullName: 'Collins Moseti', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00012/25', fullName: 'Joseph Nyakundi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00062/25', fullName: 'Pascal Andima', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00085/23', fullName: 'Mary Atieno', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00063/25', fullName: 'Nicholas Achuka', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00077/25', fullName: 'Tom Senna', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00002/25', fullName: 'Sydney Omondi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00003/25', fullName: 'Enock Nyagoto', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00052/25', fullName: 'Fred Ontieri', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00045/25', fullName: 'Mark Kerina', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00061/25', fullName: 'Mstapha Haji', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00091/23', fullName: 'Mercy Kerubo Nyangau', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00051/25', fullName: 'Naomi Bosibori', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00019/25', fullName: 'Michael Ondiri', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00031/25', fullName: 'Migwa Hulder', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00076/25', fullName: 'Wilson Salash', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00072/23', fullName: 'Yvonne Bosire', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00026/22', fullName: 'Samuel Okochi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00014/24', fullName: 'Brian Kireru', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00013/25', fullName: 'Shalom Morara', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00097/25', fullName: 'John Kyalo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00096/25', fullName: 'Henry Nzioka', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00087/25', fullName: 'Brian Willy', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00084/25', fullName: 'Sebastian Mule', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/000094/25', fullName: 'Dennis Mwanzia', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00074/25', fullName: 'Hamuel Muguro', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00064/25', fullName: 'Alfred Oketch', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00042/25', fullName: 'Albert Annan', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00027/25', fullName: 'Kevin Nyangila', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00036/25', fullName: 'Yvonne Lydia', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00029/25', fullName: 'Hillary Okelo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00065/25', fullName: 'Cliff Omondi', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00035/25', fullName: 'Dancan ouma', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00038/25', fullName: 'Lameck Oduor', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00037/25', fullName: 'Reagan Osure', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00099/25', fullName: 'Anthony Muendo', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00079/25', fullName: 'Thindi Grace', programme: 'B.Sc. Computer Science' },
  { regNumber: 'IN13/00023/25', fullName: 'Tom Ojijo', programme: 'B.Sc. Computer Science' },
];

export function createSeedStudents(now = new Date().toISOString()): StudentRecord[] {
  const importedByReg = new Map(
    IMPORTED_STUDENTS.map((s) => [s.regNumber.trim().toUpperCase(), s])
  );
  return MASTER_COMPUTER_SCIENCE_STUDENTS.map((student, index) => {
    const imported = importedByReg.get(student.regNumber.trim().toUpperCase());
    const pct = imported?.attendancePercentage;
    return {
      id: imported?.id ?? `stu-${String(index + 1).padStart(3, '0')}`,
      regNumber: student.regNumber,
      fullName: student.fullName,
      programme: student.programme,
      hoursAttended: imported?.hoursAttended,
      totalHours: imported?.totalHours,
      attendancePercentage: pct,
      eligible: typeof pct === 'number' ? pct > MIN_ATTENDANCE_PERCENTAGE : true,
      createdAt: imported?.createdAt ?? now,
    };
  });
}

export interface AuthResult {
  ok: boolean;
  user?: UserAccount;
  users?: UserAccount[];
  error?: string;
}

export function authenticateUser(
  users: UserAccount[],
  emailInput: string,
  passwordInput: string
): AuthResult {
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput;

  if (!email) {
    return { ok: false, error: 'Please enter your university email address.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (!password) {
    return { ok: false, error: 'Please enter your password.' };
  }

  const matched = users.find((u) => u.email.trim().toLowerCase() === email);
  if (!matched || !verifyPassword(password, matched.passwordHash)) {
    return { ok: false, error: 'Invalid email or password. Please verify your credentials.' };
  }

  const effectiveRole = resolveEffectiveRole(matched);
  if (effectiveRole === 'INVIGILATOR' && !matched.invigilatorActive) {
    return {
      ok: false,
      error: 'Your Invigilator access has been revoked by the Primary Administrator.',
    };
  }

  const resolvedUser: UserAccount = {
    ...matched,
    role: effectiveRole,
  };

  return { ok: true, user: resolvedUser };
}

export function registerInvigilatorAccount(
  users: UserAccount[],
  fullNameInput: string,
  emailInput: string,
  passwordInput: string,
  now = new Date().toISOString()
): AuthResult {
  const fullName = fullNameInput.trim();
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput;

  if (fullName.length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters long.' };
  }
  if (users.some((u) => u.email.trim().toLowerCase() === email)) {
    return { ok: false, error: 'An account with this email address already exists.' };
  }

  const newUser: UserAccount = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    fullName,
    email,
    passwordHash: hashPassword(password),
    role: 'INVIGILATOR',
    isPrimaryAdmin: false,
    invigilatorActive: true,
    createdAt: now,
  };

  return {
    ok: true,
    user: newUser,
    users: [...users, newUser],
  };
}

export function createStaffAccount(
  users: UserAccount[],
  fullNameInput: string,
  emailInput: string,
  passwordInput: string,
  role: UserRole,
  now = new Date().toISOString()
): AuthResult {
  const fullName = fullNameInput.trim();
  const email = emailInput.trim().toLowerCase();

  if (fullName.length < 2) {
    return { ok: false, error: 'Full name must be at least 2 characters.' };
  }
  if (!isValidEmail(email)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (passwordInput.length < 6) {
    return { ok: false, error: 'Password must be at least 6 characters.' };
  }
  if (users.some((u) => u.email.trim().toLowerCase() === email)) {
    return { ok: false, error: 'An account with that email already exists.' };
  }

  const newUser: UserAccount = {
    id: `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fullName,
    email,
    passwordHash: hashPassword(passwordInput),
    role: role === 'ADMIN' ? 'ADMIN' : 'INVIGILATOR',
    isPrimaryAdmin: false,
    invigilatorActive: true,
    createdAt: now,
  };

  return {
    ok: true,
    user: newUser,
    users: [...users, newUser],
  };
}

export function createEmptyDesks(capacity: number): DeskAssignment[] {
  const safeCapacity = Math.max(1, Math.min(MAX_HALL_CAPACITY, Math.floor(capacity)));
  return Array.from({ length: safeCapacity }, (_, index) => ({
    deskNumber: index + 1,
    status: 'EMPTY',
    student: null,
    checkedInAt: null,
    activeAlertIds: [],
    confirmedIncidentCount: 0,
  }));
}

export function createSeedRooms(now = new Date().toISOString()): ExamRoom[] {
  return Array.from({ length: 54 }, (_, index) => {
    const roomNum = index + 1;
    return {
      id: `room-tc-${roomNum}`,
      roomCode: `TC ${roomNum}`,
      building: 'TC Building',
      createdAt: now,
    };
  });
}

export interface RoomRegistrationResult {
  ok: boolean;
  room?: ExamRoom;
  rooms?: ExamRoom[];
  error?: string;
}

export function registerExamRoom(
  rooms: ExamRoom[],
  roomCodeInput: string,
  buildingInput: string,
  now = new Date().toISOString()
): RoomRegistrationResult {
  const roomCode = roomCodeInput.replace(/\s+/g, ' ').trim().toUpperCase();
  const building = buildingInput.replace(/\s+/g, ' ').trim();

  if (roomCode.length < 2) {
    return { ok: false, error: 'Enter a valid room code or number (e.g. TC 32 or LH 4).' };
  }
  if (building.length < 2) {
    return { ok: false, error: 'Enter the building or wing name (e.g. TC Building).' };
  }
  if (rooms.some((r) => r.roomCode.trim().toUpperCase() === roomCode)) {
    return { ok: false, error: `Room "${roomCode}" is already registered.` };
  }

  const newRoom: ExamRoom = {
    id: `room-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    roomCode,
    building,
    createdAt: now,
  };

  return {
    ok: true,
    room: newRoom,
    rooms: [newRoom, ...rooms],
  };
}

export function parseAttendanceList(rawInput: string): string[] {
  const tokens = rawInput
    .split(/[\r\n,;|\t]+/)
    .map((item) => item.trim().replace(/^["'*]+|["'*]+$/g, '').trim())
    .filter(Boolean);

  const normalizedSet = new Set<string>();
  for (const token of tokens) {
    const cleaned = token.replace(/^EXAMID:\s*/i, '').trim().toUpperCase();
    if (cleaned && /\d/.test(cleaned) && !/^REG/i.test(cleaned)) {
      normalizedSet.add(cleaned);
    }
  }
  return Array.from(normalizedSet);
}

export const DEFAULT_HALL_COLUMNS = 8;

function pickAntiCollusionDesk(
  desks: DeskAssignment[],
  candidateCourseUnit: string,
  columnsPerRow = DEFAULT_HALL_COLUMNS,
  preferredDeskNumber?: number,
  useAntiCollusion = false
): DeskAssignment | undefined {
  const emptyDesks = desks.filter((d) => d.status === 'EMPTY' && !d.student);
  if (emptyDesks.length === 0) return undefined;

  if (preferredDeskNumber !== undefined) {
    const preferred = emptyDesks.find((d) => d.deskNumber === preferredDeskNumber);
    if (preferred) return preferred;
  }

  if (!useAntiCollusion) return emptyDesks[0];

  const normalizedUnit = candidateCourseUnit.trim().toUpperCase();
  const isSameUnitNeighbor = (deskNum: number): boolean => {
    const colIndex = (deskNum - 1) % columnsPerRow;
    const left = colIndex > 0 ? deskNum - 1 : null;
    const right = colIndex < columnsPerRow - 1 ? deskNum + 1 : null;
    return [left, right].some((n) => {
      if (n === null) return false;
      const neighbor = desks.find((d) => d.deskNumber === n);
      return (
        neighbor?.student !== null &&
        (neighbor?.courseUnit ?? '').trim().toUpperCase() === normalizedUnit
      );
    });
  };

  const safeDesks = emptyDesks.filter((d) => !isSameUnitNeighbor(d.deskNumber));
  return safeDesks.length > 0 ? safeDesks[0] : emptyDesks[0];
}

export function startEmptyExamSession(
  courseUnit: string,
  invigilator: UserAccount,
  hallCapacity: number,
  room: { roomCode: string; building: string } = { roomCode: 'TC 1', building: 'TC Building' },
  now = new Date().toISOString(),
  unitAttendanceList: string[] = [],
  unitRosters: UnitRosterEntry[] = [],
  columnsPerRow = DEFAULT_HALL_COLUMNS
): ExamSession {
  const normalizedList = Array.from(
    new Set(
      unitAttendanceList
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean)
    )
  );

  return {
    id: `sess-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    roomCode: room.roomCode.trim(),
    roomBuilding: room.building.trim(),
    courseUnit: courseUnit.trim(),
    unitAttendanceList: normalizedList,
    unitRosters: unitRosters.map((r) => ({
      courseUnit: r.courseUnit.trim(),
      regNumbers: Array.from(new Set(r.regNumbers.map((reg) => reg.trim().toUpperCase()).filter(Boolean))),
    })),
    columnsPerRow,
    invigilatorEmail: invigilator.email,
    invigilatorName: invigilator.fullName,
    startedAt: now,
    hallCapacity,
    desks: createEmptyDesks(hallCapacity),
    alerts: [],
  };
}

export interface ParsedExamId {
  regNumber: string | null;
  hasExamIdPrefix: boolean;
}

export function parseExamIdRegNumber(rawPayload: string): ParsedExamId {
  const cleaned = rawPayload
    .replace(/[\r\n\t]+/g, '')
    .trim()
    .replace(/^\*+|\*+$/g, '')
    .trim();
  if (!cleaned) {
    return { regNumber: null, hasExamIdPrefix: false };
  }

  const examIdMatch = /^EXAMID:\s*(.*)$/i.exec(cleaned);
  if (examIdMatch) {
    const reg = examIdMatch[1].trim().replace(/^\*+|\*+$/g, '').trim().toUpperCase();
    return {
      regNumber: reg || null,
      hasExamIdPrefix: true,
    };
  }

  return {
    regNumber: cleaned.toUpperCase(),
    hasExamIdPrefix: false,
  };
}

export function parseQrPayload(rawPayload: string): string | null {
  return parseExamIdRegNumber(rawPayload).regNumber;
}

export type CandidateLookupResult =
  | {
      status: 'INVALID_INPUT';
      regNumber: null;
      message: string;
      session: ExamSession;
    }
  | {
      status: 'UNREGISTERED';
      regNumber: string;
      message: string;
      alert: LiveAlert;
      session: ExamSession;
    }
  | {
      status: 'NOT_ENROLLED_IN_UNIT';
      regNumber: string;
      student: StudentRecord;
      message: string;
      alert: LiveAlert;
      session: ExamSession;
    }
  | {
      status: 'BARRED';
      regNumber: string;
      student: StudentRecord;
      message: string;
      alert: LiveAlert;
      session: ExamSession;
    }
  | {
      status: 'DUPLICATE_IMPERSONATION';
      regNumber: string;
      student: StudentRecord;
      existingDeskNumber: number;
      message: string;
      alert: LiveAlert;
      session: ExamSession;
    }
  | {
      status: 'HALL_FULL';
      regNumber: string;
      student: StudentRecord;
      message: string;
      session: ExamSession;
    }
  | {
      status: 'MATCHED';
      regNumber: string;
      hasExamIdPrefix: boolean;
      student: StudentRecord;
      matchedCourseUnit: string;
      suggestedDeskNumber: number;
      message: string;
      session: ExamSession;
    };

export function lookupCandidateForCheckIn(
  session: ExamSession,
  students: StudentRecord[],
  rawPayload: string,
  preferredDeskNumber?: number,
  now = new Date().toISOString()
): CandidateLookupResult {
  const { regNumber, hasExamIdPrefix } = parseExamIdRegNumber(rawPayload);
  if (!regNumber) {
    return {
      status: 'INVALID_INPUT',
      regNumber: null,
      message: 'QR payload is empty or unreadable.',
      session,
    };
  }

  const student = students.find((s) => s.regNumber.trim().toUpperCase() === regNumber);
  if (!student) {
    const alert: LiveAlert = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'UNREGISTERED_ID',
      title: 'Unregistered Candidate QR Detected',
      deskNumber: null,
      studentName: null,
      regNumber,
      scannedPayload: rawPayload.trim(),
      timestamp: now,
      confidence: 99,
      xaiReason: `QR identifier "${regNumber}" does not match any enrolled candidate in the Master University Database. Entry blocked pending manual verification.`,
      status: 'ACTIVE',
    };

    return {
      status: 'UNREGISTERED',
      regNumber,
      message: `Entry blocked: "${regNumber}" is not registered in the university candidate database.`,
      alert,
      session: {
        ...session,
        alerts: [alert, ...session.alerts],
      },
    };
  }

  const computedPct =
    typeof student.attendancePercentage === 'number'
      ? student.attendancePercentage
      : typeof student.hoursAttended === 'number' &&
        typeof student.totalHours === 'number' &&
        student.totalHours > 0
      ? Number(((student.hoursAttended / student.totalHours) * 100).toFixed(1))
      : undefined;

  const isBarred =
    typeof computedPct === 'number'
      ? computedPct <= MIN_ATTENDANCE_PERCENTAGE
      : student.eligible === false;

  if (isBarred) {
    const pct = computedPct ?? 0;
    const hoursInfo =
      typeof student.hoursAttended === 'number' && typeof student.totalHours === 'number'
        ? ` (${student.hoursAttended}/${student.totalHours} hrs)`
        : '';

    const alert: LiveAlert = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'ATTENDANCE_BARRED',
      title: 'Attendance Below 25% Minimum',
      deskNumber: null,
      studentName: student.fullName,
      regNumber: student.regNumber,
      scannedPayload: rawPayload.trim(),
      timestamp: now,
      confidence: 100,
      xaiReason: `Candidate ${student.fullName} (${student.regNumber}) is registered in the database, but attendance is ${pct}%${hoursInfo}, which is below the recommended 25% minimum.`,
      status: 'ACTIVE',
    };

    return {
      status: 'BARRED',
      regNumber: student.regNumber,
      student: { ...student, attendancePercentage: pct },
      message: `Database record found for ${student.fullName} (${student.regNumber}), but attendance is ${pct}%${hoursInfo}, which is below the recommended 25% minimum.`,
      alert,
      session: {
        ...session,
        alerts: [alert, ...session.alerts],
      },
    };
  }

  let matchedCourseUnit = session.courseUnit;
  const rosters = session.unitRosters ?? [];

  if (rosters.length > 0) {
    const matchedRoster = rosters.find((r) =>
      r.regNumbers.some((enrolledReg) => enrolledReg.trim().toUpperCase() === regNumber)
    );
    if (!matchedRoster) {
      const unitNames = rosters.map((r) => r.courseUnit).join(', ');
      const alert: LiveAlert = {
        id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'NOT_ENROLLED_IN_UNIT',
        title: 'Candidate Not on Combined Hall Roster',
        deskNumber: null,
        studentName: student.fullName,
        regNumber: student.regNumber,
        scannedPayload: rawPayload.trim(),
        timestamp: now,
        confidence: 99,
        xaiReason: `${student.fullName} (${student.regNumber}) is not listed on any active attendance roster in this hall (${unitNames}). Entry blocked.`,
        status: 'ACTIVE',
      };
      return {
        status: 'NOT_ENROLLED_IN_UNIT',
        regNumber: student.regNumber,
        student,
        message: `Entry blocked: ${student.fullName} (${student.regNumber}) is not enrolled in ${unitNames}.`,
        alert,
        session: { ...session, alerts: [alert, ...session.alerts] },
      };
    }
    matchedCourseUnit = matchedRoster.courseUnit;
  }

  const attendanceList = rosters.length > 0 ? [] : (session.unitAttendanceList ?? []);
  if (attendanceList.length > 0) {
    const isEnrolledInUnit = attendanceList.some(
      (enrolledReg) => enrolledReg.trim().toUpperCase() === regNumber
    );

    if (!isEnrolledInUnit) {
      const alert: LiveAlert = {
        id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: 'NOT_ENROLLED_IN_UNIT',
        title: 'Candidate Not on Unit Attendance List',
        deskNumber: null,
        studentName: student.fullName,
        regNumber: student.regNumber,
        scannedPayload: rawPayload.trim(),
        timestamp: now,
        confidence: 99,
        xaiReason: `${student.fullName} (${student.regNumber}) exists in the institution database, but is NOT listed on the attendance roster for ${session.courseUnit}. Entry blocked.`,
        status: 'ACTIVE',
      };

      return {
        status: 'NOT_ENROLLED_IN_UNIT',
        regNumber: student.regNumber,
        student,
        message: `Entry blocked: ${student.fullName} (${student.regNumber}) is not enrolled on the attendance list for ${session.courseUnit}.`,
        alert,
        session: {
          ...session,
          alerts: [alert, ...session.alerts],
        },
      };
    }
  }

  const existingDesk = session.desks.find(
    (d) => d.student && d.student.regNumber.trim().toUpperCase() === regNumber
  );

  if (existingDesk) {
    const deskLabel = String(existingDesk.deskNumber).padStart(2, '0');
    const warningMsg = `Warning: Student ${student.fullName} (${student.regNumber}) is already verified at Desk ${deskLabel}—possible impersonation attempt`;
    const alert: LiveAlert = {
      id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: 'PROXY_IMPERSONATION',
      title: 'Duplicate Scan · Proxy Impersonation Alert',
      deskNumber: existingDesk.deskNumber,
      studentName: student.fullName,
      regNumber: student.regNumber,
      scannedPayload: rawPayload.trim(),
      timestamp: now,
      confidence: 98,
      xaiReason: `Duplicate QR check-in attempted for ${student.fullName} (${student.regNumber}) while an active verified session already occupies Desk ${deskLabel} since ${new Date(existingDesk.checkedInAt || now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`,
      status: 'ACTIVE',
    };

    const updatedDesks = session.desks.map((d) =>
      d.deskNumber === existingDesk.deskNumber
        ? {
            ...d,
            status: 'ALERT' as const,
            activeAlertIds: [alert.id, ...d.activeAlertIds],
          }
        : d
    );

    return {
      status: 'DUPLICATE_IMPERSONATION',
      regNumber: student.regNumber,
      student,
      existingDeskNumber: existingDesk.deskNumber,
      message: warningMsg,
      alert,
      session: {
        ...session,
        desks: updatedDesks,
        alerts: [alert, ...session.alerts],
      },
    };
  }

  const targetDesk = pickAntiCollusionDesk(session.desks, matchedCourseUnit, session.columnsPerRow ?? DEFAULT_HALL_COLUMNS, preferredDeskNumber, rosters.length > 0);

  if (!targetDesk) {
    return {
      status: 'HALL_FULL',
      regNumber: student.regNumber,
      student,
      message: 'Examination hall is at full capacity. No empty desks remain.',
      session,
    };
  }

  return {
    status: 'MATCHED',
    regNumber: student.regNumber,
    hasExamIdPrefix,
    student,
    matchedCourseUnit,
    suggestedDeskNumber: targetDesk.deskNumber,
    message: `Verified ${student.fullName} (${student.regNumber}). Randomly assigned ${formatDeskLabel(targetDesk.deskNumber)}.`,
    session,
  };
}

export interface ScanResult {
  outcome:
    | 'ASSIGNED'
    | 'DUPLICATE_IMPERSONATION'
    | 'UNREGISTERED'
    | 'BARRED'
    | 'NOT_ENROLLED_IN_UNIT'
    | 'HALL_FULL'
    | 'INVALID_INPUT';
  message: string;
  assignedDeskNumber?: number;
  student?: StudentRecord;
  alert?: LiveAlert;
  session: ExamSession;
}

export function processQrScan(
  session: ExamSession,
  students: StudentRecord[],
  rawPayload: string,
  preferredDeskNumber?: number,
  now = new Date().toISOString()
): ScanResult {
  const lookup = lookupCandidateForCheckIn(
    session,
    students,
    rawPayload,
    preferredDeskNumber,
    now
  );

  if (lookup.status !== 'MATCHED') {
    return {
      outcome: lookup.status,
      message: lookup.message,
      student: 'student' in lookup ? lookup.student : undefined,
      alert: 'alert' in lookup ? lookup.alert : undefined,
      session: lookup.session,
    };
  }

  const updatedDesks = lookup.session.desks.map((d) =>
    d.deskNumber === lookup.suggestedDeskNumber
      ? {
          ...d,
          status: 'VERIFIED' as const,
          student: lookup.student,
          courseUnit: lookup.matchedCourseUnit,
          checkedInAt: now,
        }
      : d
  );

  return {
    outcome: 'ASSIGNED',
    message: lookup.message,
    assignedDeskNumber: lookup.suggestedDeskNumber,
    student: lookup.student,
    session: {
      ...lookup.session,
      desks: updatedDesks,
    },
  };
}

export type TelemetryTriggerType =
  | 'RF_BLUETOOTH_BURST'
  | 'SMARTWATCH_GAZE_ANOMALY'
  | 'UNVERIFIED_SEAT_OCCUPANCY';

export function triggerSensorTelemetryAlert(
  session: ExamSession,
  deskNumber: number,
  triggerType: TelemetryTriggerType,
  now = new Date().toISOString()
): { session: ExamSession; alert: LiveAlert | null; error?: string } {
  const desk = session.desks.find((d) => d.deskNumber === deskNumber);
  if (!desk) {
    return { session, alert: null, error: 'Selected desk does not exist in this hall.' };
  }

  if (triggerType !== 'UNVERIFIED_SEAT_OCCUPANCY' && !desk.student) {
    return {
      session,
      alert: null,
      error: `${formatDeskLabel(deskNumber)} is empty. Select an occupied desk for RF or Gaze telemetry.`,
    };
  }

  const deskLabel = formatDeskLabel(deskNumber);
  const studentName = desk.student ? desk.student.fullName : null;
  const regNumber = desk.student ? desk.student.regNumber : null;

  let title = '';
  let confidence = 92;
  let xaiReason = '';

  if (triggerType === 'RF_BLUETOOTH_BURST') {
    title = '2.4GHz RF / Bluetooth Signal Burst';
    confidence = 94;
    xaiReason = `Localized 2.402–2.480 GHz BLE advertising burst (-42 dBm) detected within 0.6m of ${deskLabel}, matching unauthorized smartphone or wireless earbud handshake patterns rather than background hall noise.`;
  } else if (triggerType === 'SMARTWATCH_GAZE_ANOMALY') {
    title = 'Smartwatch / Concealed Wrist-Device Gaze Anomaly';
    confidence = 89;
    xaiReason = `Edge pose-estimation node flagged 4 repeated downward left-wrist glances (>1.8s dwell) paired with localized micro-screen luminance reflection at ${deskLabel}. Verify visually before accusing.`;
  } else {
    title = 'Unverified Seat Occupancy';
    confidence = 91;
    xaiReason = desk.student
      ? `Secondary seat-occupancy sensor at ${deskLabel} registered anomalous dual-weight shifting after initial check-in without corresponding hall movement clearance.`
      : `Capacitive seat-load sensor at ${deskLabel} registered continuous human occupancy (>12s) with zero matching EXAMID QR check-in recorded for this seat.`;
  }

  const alert: LiveAlert = {
    id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: triggerType as AlertType,
    title,
    deskNumber,
    studentName,
    regNumber,
    timestamp: now,
    confidence,
    xaiReason,
    status: 'ACTIVE',
  };

  const updatedDesks = session.desks.map((d) =>
    d.deskNumber === deskNumber
      ? {
          ...d,
          status: 'ALERT' as const,
          activeAlertIds: [alert.id, ...d.activeAlertIds],
        }
      : d
  );

  return {
    session: {
      ...session,
      desks: updatedDesks,
      alerts: [alert, ...session.alerts],
    },
    alert,
  };
}

export interface IncidentEvidenceInput {
  confiscatedItem?: string;
  evidenceNotes?: string;
}

export function resolveLiveAlert(
  session: ExamSession,
  alertId: string,
  resolution: 'DISMISSED' | 'CONFIRMED',
  invigilator: UserAccount,
  now = new Date().toISOString(),
  evidence?: IncidentEvidenceInput
): { session: ExamSession; incident: DisciplinaryIncident | null } {
  const targetAlert = session.alerts.find((a) => a.id === alertId);
  if (!targetAlert || targetAlert.status !== 'ACTIVE') {
    return { session, incident: null };
  }

  const updatedAlerts = session.alerts.map((a) =>
    a.id === alertId ? { ...a, status: resolution } : a
  );

  const updatedDesks = session.desks.map((desk) => {
    if (targetAlert.deskNumber !== desk.deskNumber) {
      return desk;
    }
    const remainingIds = desk.activeAlertIds.filter((id) => id !== alertId);
    const nextStatus =
      remainingIds.length > 0 ? 'ALERT' : desk.student ? 'VERIFIED' : 'EMPTY';

    return {
      ...desk,
      activeAlertIds: remainingIds,
      status: nextStatus as DeskAssignment['status'],
      confirmedIncidentCount:
        resolution === 'CONFIRMED'
          ? desk.confirmedIncidentCount + 1
          : desk.confirmedIncidentCount,
    };
  });

  let incident: DisciplinaryIncident | null = null;
  if (resolution === 'CONFIRMED') {
    incident = {
      id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sessionId: session.id,
      courseUnit: session.courseUnit,
      deskNumber: targetAlert.deskNumber,
      studentName: targetAlert.studentName ?? 'Unidentified / Unregistered',
      regNumber: targetAlert.regNumber ?? targetAlert.scannedPayload ?? 'N/A',
      alertType: targetAlert.type,
      alertTitle: targetAlert.title,
      confidence: targetAlert.confidence,
      xaiReason: targetAlert.xaiReason,
      confiscatedItem: evidence?.confiscatedItem?.trim() || 'None recorded',
      evidenceNotes: evidence?.evidenceNotes?.trim() || '',
      detectedAt: targetAlert.timestamp,
      confirmedAt: now,
      confirmedByName: invigilator.fullName,
      confirmedByEmail: invigilator.email,
    };
  }

  return {
    session: {
      ...session,
      desks: updatedDesks,
      alerts: updatedAlerts,
    },
    incident,
  };
}

export function incidentsToCsv(incidents: DisciplinaryIncident[]): string {
  const headers = [
    'Incident ID',
    'Course Unit',
    'Desk',
    'Student Name',
    'Registration Number',
    'Violation Type',
    'AI Confidence (%)',
    'Confiscated Item',
    'Evidence Notes',
    'XAI Explanation',
    'Detected At',
    'Confirmed At',
    'Confirmed By',
  ];

  const escapeCell = (value: string | number): string => {
    const str = String(value ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = incidents.map((inc) =>
    [
      inc.id,
      inc.courseUnit,
      inc.deskNumber !== null ? formatDeskLabel(inc.deskNumber) : 'Gate / Unassigned',
      inc.studentName,
      inc.regNumber,
      inc.alertTitle,
      inc.confidence,
      inc.confiscatedItem ?? 'None recorded',
      inc.evidenceNotes ?? '',
      inc.xaiReason,
      inc.detectedAt,
      inc.confirmedAt,
      `${inc.confirmedByName} (${inc.confirmedByEmail})`,
    ]
      .map(escapeCell)
      .join(',')
  );

  return [headers.map(escapeCell).join(','), ...rows].join('\n');
}

export interface AttendanceSummary {
  totalDesks: number;
  assignedDesks: number;
  emptyDesks: number;
  assignedPercent: number;
  emptyPercent: number;
}

export function calculateAttendanceSummary(desks: DeskAssignment[]): AttendanceSummary {
  const totalDesks = desks.length;
  const assignedDesks = desks.filter((d) => d.student !== null).length;
  const emptyDesks = Math.max(0, totalDesks - assignedDesks);
  if (totalDesks === 0) {
    return {
      totalDesks: 0,
      assignedDesks: 0,
      emptyDesks: 0,
      assignedPercent: 0,
      emptyPercent: 0,
    };
  }
  const assignedPercent = Number(((assignedDesks / totalDesks) * 100).toFixed(1));
  const emptyPercent = Number((100 - assignedPercent).toFixed(1));
  return {
    totalDesks,
    assignedDesks,
    emptyDesks,
    assignedPercent,
    emptyPercent,
  };
}

export function recordOnlineExamViolation(
  session: ExamSession,
  student: StudentRecord,
  violationType: 'TAB_SWITCH_VIOLATION' | 'ONLINE_COPY_ATTEMPT',
  detail: string,
  strikeCount: number,
  now = new Date().toISOString()
): { session: ExamSession; alert: LiveAlert } {
  const assignedDesk = session.desks.find(
    (d) => d.student?.regNumber.trim().toUpperCase() === student.regNumber.trim().toUpperCase()
  );
  const deskNumber = assignedDesk?.deskNumber ?? null;

  const alert: LiveAlert = {
    id: `alt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: violationType,
    title:
      violationType === 'TAB_SWITCH_VIOLATION'
        ? `Mobile App / Tab Switch Detected (Strike ${strikeCount}/3)`
        : `Question Copy / Screenshot Attempt (Strike ${strikeCount}/3)`,
    deskNumber,
    studentName: student.fullName,
    regNumber: student.regNumber,
    timestamp: now,
    confidence: 99,
    xaiReason: `Online Exam Proctor flagged ${student.fullName} (${student.regNumber}): ${detail}`,
    status: 'ACTIVE',
  };

  const updatedDesks =
    deskNumber !== null
      ? session.desks.map((d) =>
          d.deskNumber === deskNumber
            ? {
                ...d,
                status: 'ALERT' as const,
                activeAlertIds: [alert.id, ...d.activeAlertIds],
              }
            : d
        )
      : session.desks;

  return {
    alert,
    session: {
      ...session,
      desks: updatedDesks,
      alerts: [alert, ...session.alerts],
    },
  };
}
