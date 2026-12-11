export type UserRole = 'ADMIN' | 'INVIGILATOR';

export interface UserAccount {
  id: string;
  fullName: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  isPrimaryAdmin: boolean;
  invigilatorActive: boolean;
  createdAt: string;
}

export interface StudentRecord {
  id: string;
  regNumber: string;
  fullName: string;
  programme: string;
  createdAt: string;
  hoursAttended?: number;
  totalHours?: number;
  attendancePercentage?: number;
  eligible?: boolean;
}

export interface ExamRoom {
  id: string;
  roomCode: string;
  building: string;
  createdAt: string;
}

export type DeskStatus = 'EMPTY' | 'VERIFIED' | 'ALERT';

export interface UnitRosterEntry {
  courseUnit: string;
  regNumbers: string[];
}

export interface DeskAssignment {
  deskNumber: number;
  status: DeskStatus;
  student: StudentRecord | null;
  courseUnit?: string | null;
  checkedInAt: string | null;
  activeAlertIds: string[];
  confirmedIncidentCount: number;
}

export type AlertType =
  | 'PROXY_IMPERSONATION'
  | 'UNREGISTERED_ID'
  | 'NOT_ENROLLED_IN_UNIT'
  | 'ATTENDANCE_BARRED'
  | 'RF_BLUETOOTH_BURST'
  | 'SMARTWATCH_GAZE_ANOMALY'
  | 'UNVERIFIED_SEAT_OCCUPANCY'
  | 'TAB_SWITCH_VIOLATION'
  | 'ONLINE_COPY_ATTEMPT';

export type AlertStatus = 'ACTIVE' | 'DISMISSED' | 'CONFIRMED';

export interface LiveAlert {
  id: string;
  type: AlertType;
  title: string;
  deskNumber: number | null;
  studentName: string | null;
  regNumber: string | null;
  scannedPayload?: string;
  timestamp: string;
  confidence: number;
  xaiReason: string;
  status: AlertStatus;
}

export interface ExamQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
}

export interface ExamSession {
  id: string;
  roomCode?: string;
  roomBuilding?: string;
  courseUnit: string;
  unitAttendanceList?: string[];
  unitRosters?: UnitRosterEntry[];
  onlineQuestions?: ExamQuestion[];
  onlineDurationMinutes?: number;
  columnsPerRow?: number;
  invigilatorEmail: string;
  invigilatorName: string;
  startedAt: string;
  hallCapacity: number;
  desks: DeskAssignment[];
  alerts: LiveAlert[];
}

export interface DisciplinaryIncident {
  id: string;
  sessionId: string;
  courseUnit: string;
  deskNumber: number | null;
  studentName: string;
  regNumber: string;
  alertType: AlertType;
  alertTitle: string;
  confidence: number;
  xaiReason: string;
  confiscatedItem?: string;
  evidenceNotes?: string;
  detectedAt: string;
  confirmedAt: string;
  confirmedByName: string;
  confirmedByEmail: string;
}

export interface HallSettings {
  capacity: number;
}
