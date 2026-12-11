import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  DoorOpen,
  Download,
  FileSpreadsheet,
  GraduationCap,
  QrCode,
  Shield,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  DisciplinaryIncident,
  ExamRoom,
  HallSettings,
  StudentRecord,
  UserAccount,
  UserRole,
} from '../types/eims';
import {
  createStaffAccount,
  formatDeskLabel,
  formatQrPayload,
  incidentsToCsv,
  registerExamRoom,
} from '../utils/eimsEngine';
import { AppShell, type NavItem } from './AppShell';
import { BarcodeImage } from './BarcodeImage';
import { QrCodeImage } from './QrCodeImage';
import { QrBadgesModal } from './QrBadgesModal';

type AdminTab = 'candidates' | 'rooms' | 'users' | 'capacity' | 'audit';

interface AdminConsoleProps {
  currentUser: UserAccount;
  users: UserAccount[];
  students: StudentRecord[];
  rooms: ExamRoom[];
  hallSettings: HallSettings;
  incidents: DisciplinaryIncident[];
  onUpdateUsers: (users: UserAccount[]) => void;
  onUpdateStudents: (students: StudentRecord[]) => void;
  onUpdateRooms: (rooms: ExamRoom[]) => void;
  onUpdateHallSettings: (settings: HallSettings) => void;
  onSignOut: () => void;
}

export function AdminConsole({
  currentUser,
  users,
  students,
  rooms,
  hallSettings,
  incidents,
  onUpdateUsers,
  onUpdateStudents,
  onUpdateRooms,
  onUpdateHallSettings,
  onSignOut,
}: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('candidates');
  const [searchQuery, setSearchQuery] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);

  // Candidate Registration Form State
  const [regNumber, setRegNumber] = useState('');
  const [studentName, setStudentName] = useState('');
  const [programme, setProgramme] = useState('B.Sc. Computer Science');
  const [candidateMsg, setCandidateMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [selectedBadgeStudentId, setSelectedBadgeStudentId] = useState<string | null>(
    students[0]?.id ?? null
  );

  // User Creation Form State
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('INVIGILATOR');
  const [userMsg, setUserMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Room Registration Form State
  const [newRoomCode, setNewRoomCode] = useState('');
  const [newRoomBuilding, setNewRoomBuilding] = useState('TC Building');
  const [roomMsg, setRoomMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Hall Capacity State
  const [capacityInput, setCapacityInput] = useState<string>(String(hallSettings.capacity));
  const [capacityMsg, setCapacityMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const navItems: NavItem[] = [
    { id: 'candidates', label: 'Candidate Registry', icon: GraduationCap, badgeCount: students.length },
    { id: 'rooms', label: 'Examination Rooms', icon: DoorOpen, badgeCount: rooms.length },
    { id: 'users', label: 'Users & Invigilators', icon: Users, badgeCount: users.length },
    { id: 'capacity', label: 'Hall Capacity', icon: Building2 },
    {
      id: 'audit',
      label: 'Disciplinary Audit Logs',
      icon: FileSpreadsheet,
      badgeCount: incidents.length,
    },
  ];

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredStudents = useMemo(() => {
    if (!normalizedQuery) return students;
    return students.filter(
      (s) =>
        s.regNumber.toLowerCase().includes(normalizedQuery) ||
        s.fullName.toLowerCase().includes(normalizedQuery) ||
        s.programme.toLowerCase().includes(normalizedQuery)
    );
  }, [students, normalizedQuery]);

  const filteredRooms = useMemo(() => {
    if (!normalizedQuery) return rooms;
    return rooms.filter(
      (r) =>
        r.roomCode.toLowerCase().includes(normalizedQuery) ||
        r.building.toLowerCase().includes(normalizedQuery)
    );
  }, [rooms, normalizedQuery]);

  const filteredUsers = useMemo(() => {
    if (!normalizedQuery) return users;
    return users.filter(
      (u) =>
        u.fullName.toLowerCase().includes(normalizedQuery) ||
        u.email.toLowerCase().includes(normalizedQuery) ||
        u.role.toLowerCase().includes(normalizedQuery)
    );
  }, [users, normalizedQuery]);

  const filteredIncidents = useMemo(() => {
    if (!normalizedQuery) return incidents;
    return incidents.filter(
      (inc) =>
        inc.studentName.toLowerCase().includes(normalizedQuery) ||
        inc.regNumber.toLowerCase().includes(normalizedQuery) ||
        inc.courseUnit.toLowerCase().includes(normalizedQuery) ||
        inc.alertTitle.toLowerCase().includes(normalizedQuery)
    );
  }, [incidents, normalizedQuery]);

  const selectedBadgeStudent =
    students.find((s) => s.id === selectedBadgeStudentId) ?? students[0] ?? null;

  const handleRegisterStudent = (e: FormEvent) => {
    e.preventDefault();
    setCandidateMsg(null);
    const cleanReg = regNumber.trim().toUpperCase();
    const cleanName = studentName.trim();
    const cleanProg = programme.trim();

    if (!cleanReg || cleanReg.length < 3) {
      setCandidateMsg({ type: 'err', text: 'Enter a valid university Registration Number.' });
      return;
    }
    if (cleanName.length < 2) {
      setCandidateMsg({ type: 'err', text: 'Enter the candidate full name.' });
      return;
    }
    if (!cleanProg) {
      setCandidateMsg({ type: 'err', text: 'Enter the candidate academic programme.' });
      return;
    }
    if (students.some((s) => s.regNumber.toUpperCase() === cleanReg)) {
      setCandidateMsg({
        type: 'err',
        text: `Registration number ${cleanReg} is already in the master database.`,
      });
      return;
    }

    const newStudent: StudentRecord = {
      id: `stu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      regNumber: cleanReg,
      fullName: cleanName,
      programme: cleanProg,
      createdAt: new Date().toISOString(),
    };

    const next = [newStudent, ...students];
    onUpdateStudents(next);
    setSelectedBadgeStudentId(newStudent.id);
    setRegNumber('');
    setStudentName('');
    setCandidateMsg({
      type: 'ok',
      text: `${cleanName} (${cleanReg}) added to Master Candidate Database. Hall remains empty until scanned.`,
    });
  };

  const handleDeleteStudent = (studentId: string) => {
    const next = students.filter((s) => s.id !== studentId);
    onUpdateStudents(next);
  };

  const handleRegisterRoom = (e: FormEvent) => {
    e.preventDefault();
    setRoomMsg(null);
    const result = registerExamRoom(rooms, newRoomCode, newRoomBuilding);
    if (!result.ok || !result.room || !result.rooms) {
      setRoomMsg({ type: 'err', text: result.error ?? 'Unable to register room.' });
      return;
    }

    onUpdateRooms(result.rooms);
    setNewRoomCode('');
    setRoomMsg({
      type: 'ok',
      text: `${result.room.roomCode} (${result.room.building}) registered and available to Invigilators.`,
    });
  };

  const handleDeleteRoom = (roomId: string) => {
    onUpdateRooms(rooms.filter((r) => r.id !== roomId));
  };

  const handleCreateUser = (e: FormEvent) => {
    e.preventDefault();
    setUserMsg(null);

    const result = createStaffAccount(
      users,
      newUserName,
      newUserEmail,
      newUserPassword,
      newUserRole
    );

    if (!result.ok || !result.user || !result.users) {
      setUserMsg({ type: 'err', text: result.error ?? 'Unable to create account.' });
      return;
    }

    onUpdateUsers(result.users);
    setNewUserName('');
    setNewUserEmail('');
    setNewUserPassword('');
    setNewUserRole('INVIGILATOR');
    setUserMsg({
      type: 'ok',
      text: `Account created for ${result.user.fullName} with role ${result.user.role}.`,
    });
  };

  const handleTogglePromoteAdmin = (userId: string) => {
    const next = users.map((u) => {
      if (u.id !== userId || u.isPrimaryAdmin) return u;
      return {
        ...u,
        role: u.role === 'ADMIN' ? ('INVIGILATOR' as const) : ('ADMIN' as const),
      };
    });
    onUpdateUsers(next);
  };

  const handleToggleInvigilatorStatus = (userId: string) => {
    const next = users.map((u) => {
      if (u.id !== userId || u.isPrimaryAdmin) return u;
      return {
        ...u,
        invigilatorActive: !u.invigilatorActive,
      };
    });
    onUpdateUsers(next);
  };

  const handleSaveCapacity = (e: FormEvent) => {
    e.preventDefault();
    setCapacityMsg(null);
    const parsed = Number.parseInt(capacityInput, 10);
    if (Number.isNaN(parsed) || parsed < 4 || parsed > 80) {
      setCapacityMsg({
        type: 'err',
        text: 'Hall capacity must be a whole number between 4 and 80 desks.',
      });
      return;
    }
    onUpdateHallSettings({ capacity: parsed });
    setCapacityMsg({
      type: 'ok',
      text: `Examination hall capacity updated to ${parsed} desks (Desk 01 to ${formatDeskLabel(parsed)}).`,
    });
  };

  const handleExportCsv = () => {
    const csv = incidentsToCsv(incidents);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `eims-disciplinary-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const tabMeta: Record<AdminTab, { title: string; subtitle: string }> = {
    candidates: {
      title: 'Master Candidate Database & QR Badges',
      subtitle:
        'Register university candidates and generate printable EXAMID QR badges. Registration does not occupy exam hall desks.',
    },
    rooms: {
      title: 'Examination Rooms & Camera Venues',
      subtitle:
        'Register university examination rooms (including TC Building rooms 1–54). Every room maps one CCTV camera feed to Invigilator sessions.',
    },
    users: {
      title: 'User Accounts & Invigilator Governance',
      subtitle:
        'Manage staff accounts, promote or demote Administrator privileges, and authorize or revoke Invigilator access.',
    },
    capacity: {
      title: 'Examination Hall Capacity Configuration',
      subtitle:
        'Configure physical desk allocation (Desk 01 to Desk N). All desks initialize strictly empty when an Invigilator opens a session.',
    },
    audit: {
      title: 'Confirmed Disciplinary Audit Logs',
      subtitle:
        'Official immutable log of human-verified malpractice incidents across examination units, ready for university board CSV export.',
    },
  };

  return (
    <AppShell
      currentUser={currentUser}
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as AdminTab)}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search candidates, rooms, users, or audit logs..."
      pageTitle={tabMeta[activeTab].title}
      pageSubtitle={tabMeta[activeTab].subtitle}
      onSignOut={onSignOut}
      pageActions={
        <>
          {activeTab === 'candidates' && (
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span>View &amp; Print All QR Badges</span>
            </button>
          )}
          {activeTab === 'audit' && (
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={incidents.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Export Audit CSV</span>
            </button>
          )}
        </>
      }
    >
      {/* CANDIDATES TAB */}
      {activeTab === 'candidates' && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Panel: Register Student + Selected QR Badge Preview */}
          <div className="space-y-6 lg:col-span-4">
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
              <h2 className="text-base font-bold text-white">Register Candidate</h2>
              <p className="mt-1 text-xs text-slate-400">
                Adds student to the master registry and generates an EXAMID QR token.
              </p>

              {candidateMsg && (
                <div
                  role="status"
                  className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    candidateMsg.type === 'ok'
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                      : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                  }`}
                >
                  {candidateMsg.type === 'ok' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                  )}
                  <span>{candidateMsg.text}</span>
                </div>
              )}

              <form onSubmit={handleRegisterStudent} className="mt-4 space-y-3.5">
                <div>
                  <label
                    htmlFor="cand-reg"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Registration Number
                  </label>
                  <input
                    id="cand-reg"
                    type="text"
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value)}
                    placeholder="IN13/00250/25"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="cand-name"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Full Name
                  </label>
                  <input
                    id="cand-name"
                    type="text"
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Grace Wambui"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label
                    htmlFor="cand-prog"
                    className="mb-1 block text-xs font-semibold text-slate-300"
                  >
                    Programme
                  </label>
                  <input
                    id="cand-prog"
                    type="text"
                    value={programme}
                    onChange={(e) => setProgramme(e.target.value)}
                    placeholder="B.Sc. Software Engineering"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>

                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
                >
                  <GraduationCap className="h-4 w-4 shrink-0" />
                  <span>Register &amp; Generate QR ID</span>
                </button>
              </form>
            </section>

            {selectedBadgeStudent && (
              <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white">Selected ID &amp; QR Badge Preview</h2>
                  <span className="font-mono text-xs text-emerald-400">
                    {selectedBadgeStudent.regNumber}
                  </span>
                </div>
                <div className="mt-4 flex flex-col items-center gap-3 rounded-xl border border-slate-800 bg-slate-950 p-4 text-center">
                  <div className="w-full rounded-xl bg-white p-2.5 flex justify-center">
                    <BarcodeImage
                      value={selectedBadgeStudent.regNumber.toUpperCase()}
                      height={48}
                      label={selectedBadgeStudent.fullName}
                    />
                  </div>
                  <div className="rounded-xl bg-white p-2.5">
                    <QrCodeImage
                      value={formatQrPayload(selectedBadgeStudent.regNumber)}
                      size={120}
                      label={selectedBadgeStudent.fullName}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-white">
                      {selectedBadgeStudent.fullName}
                    </p>
                    <p className="font-mono text-xs text-slate-300">
                      {selectedBadgeStudent.regNumber} · {selectedBadgeStudent.programme}
                    </p>
                  </div>
                </div>
              </section>
            )}
          </div>

          {/* Right Panel: Candidate Registry Table */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-white">
                  Registered Candidates ({filteredStudents.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Click any row to preview its printable EXAMID QR badge.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                Hall desks unaffected until live scan
              </span>
            </div>

            {filteredStudents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No matching candidates found in the master registry.
              </div>
            ) : (
              <div className="max-h-[580px] overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 border-b border-slate-800 bg-slate-950 text-xs font-semibold text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Registration No.</th>
                      <th className="px-5 py-3">Candidate Name</th>
                      <th className="px-5 py-3">Programme</th>
                      <th className="px-5 py-3">QR Payload</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredStudents.map((student) => {
                      const isSelected = selectedBadgeStudent?.id === student.id;
                      return (
                        <tr
                          key={student.id}
                          onClick={() => setSelectedBadgeStudentId(student.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-emerald-950/25' : 'hover:bg-slate-800/40'
                          }`}
                        >
                          <td className="px-5 py-3 font-mono text-xs font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                            {student.regNumber}
                          </td>
                          <td className="px-5 py-3 font-medium text-white">{student.fullName}</td>
                          <td className="px-5 py-3 text-slate-300">{student.programme}</td>
                          <td className="px-5 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                            {formatQrPayload(student.regNumber)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              aria-label={`Remove ${student.fullName}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteStudent(student.id);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Remove</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* EXAMINATION ROOMS TAB */}
      {activeTab === 'rooms' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-4">
            <h2 className="text-base font-bold text-white">Register Examination Room</h2>
            <p className="mt-1 text-xs text-slate-400">
              Add a new room so Invigilators can select it before starting an examination session.
              Each room includes 1 CCTV camera feed.
            </p>

            {roomMsg && (
              <div
                role="status"
                className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  roomMsg.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {roomMsg.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span>{roomMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleRegisterRoom} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="room-code-input"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Room Code / Number
                </label>
                <input
                  id="room-code-input"
                  type="text"
                  value={newRoomCode}
                  onChange={(e) => setNewRoomCode(e.target.value)}
                  placeholder="TC 55 or LH 12"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="room-building-input"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Building / Wing
                </label>
                <input
                  id="room-building-input"
                  type="text"
                  value={newRoomBuilding}
                  onChange={(e) => setNewRoomBuilding(e.target.value)}
                  placeholder="TC Building"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <DoorOpen className="h-4 w-4 shrink-0" />
                <span>Register Room</span>
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div>
                <h2 className="text-base font-bold text-white">
                  Registered Examination Rooms ({filteredRooms.length})
                </h2>
                <p className="text-xs text-slate-400">
                  Available immediately in the Invigilator room selector (TC Building 1–54 preloaded).
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                1 CCTV Camera / Room
              </span>
            </div>

            {filteredRooms.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">
                No matching rooms registered.
              </div>
            ) : (
              <div className="max-h-[540px] overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 border-b border-slate-800 bg-slate-950 text-xs font-semibold text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Room Code</th>
                      <th className="px-5 py-3">Building</th>
                      <th className="px-5 py-3">Surveillance Setup</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredRooms.map((room) => (
                      <tr key={room.id} className="hover:bg-slate-800/30">
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-emerald-400 tabular-nums whitespace-nowrap">
                          {room.roomCode}
                        </td>
                        <td className="px-5 py-3 text-slate-200">{room.building}</td>
                        <td className="px-5 py-3 font-mono text-xs text-slate-400 whitespace-nowrap">
                          1 Room Camera
                        </td>
                        <td className="px-5 py-3 text-right">
                          <button
                            type="button"
                            aria-label={`Remove ${room.roomCode}`}
                            onClick={() => handleDeleteRoom(room.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-400 transition-colors hover:border-rose-500/40 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* USERS & INVIGILATORS TAB */}
      {activeTab === 'users' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-4">
            <h2 className="text-base font-bold text-white">Create User Account</h2>
            <p className="mt-1 text-xs text-slate-400">
              Provision new Invigilator or promoted Administrator accounts.
            </p>

            {userMsg && (
              <div
                role="status"
                className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  userMsg.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {userMsg.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span>{userMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleCreateUser} className="mt-4 space-y-3.5">
              <div>
                <label
                  htmlFor="admin-create-name"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Full Name
                </label>
                <input
                  id="admin-create-name"
                  type="text"
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Prof. Peter Otieno"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="admin-create-email"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  University Email
                </label>
                <input
                  id="admin-create-email"
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="peter.otieno@uni.edu"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="admin-create-pass"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Temporary Password
                </label>
                <input
                  id="admin-create-pass"
                  type="password"
                  value={newUserPassword}
                  onChange={(e) => setNewUserPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label
                  htmlFor="admin-create-role"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Assigned Role
                </label>
                <select
                  id="admin-create-role"
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  <option value="INVIGILATOR">INVIGILATOR</option>
                  <option value="ADMIN">ADMIN (Promoted)</option>
                </select>
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <UserPlus className="h-4 w-4 shrink-0" />
                <span>Create Staff Account</span>
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 lg:col-span-8">
            <div className="border-b border-slate-800 px-5 py-4">
              <h2 className="text-base font-bold text-white">
                Registered System Accounts ({filteredUsers.length})
              </h2>
              <p className="text-xs text-slate-400">
                Primary Administrator cannot be demoted. Promote or revoke Invigilator access below.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-800 bg-slate-950/60 text-xs font-semibold text-slate-400">
                  <tr>
                    <th className="px-5 py-3">Staff Member</th>
                    <th className="px-5 py-3">Role</th>
                    <th className="px-5 py-3">Invigilation Status</th>
                    <th className="px-5 py-3 text-right">Governance Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-800/30">
                      <td className="px-5 py-3">
                        <p className="font-semibold text-white">{user.fullName}</p>
                        <p className="font-mono text-xs text-slate-400">{user.email}</p>
                      </td>
                      <td className="px-5 py-3 font-mono text-xs font-semibold">
                        <span
                          className={
                            user.role === 'ADMIN' ? 'text-amber-300' : 'text-emerald-400'
                          }
                        >
                          {user.role}
                        </span>
                        {user.isPrimaryAdmin && (
                          <span className="ml-2 text-slate-400">· Primary</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-xs font-medium">
                        {user.role === 'ADMIN' ? (
                          <span className="text-slate-400">Admin Console Only</span>
                        ) : user.invigilatorActive ? (
                          <span className="text-emerald-400">Authorized</span>
                        ) : (
                          <span className="text-rose-400">Revoked</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right">
                        {user.isPrimaryAdmin ? (
                          <span className="text-xs text-slate-500">Protected Root Account</span>
                        ) : (
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleInvigilatorStatus(user.id)}
                              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                                user.invigilatorActive
                                  ? 'border-rose-500/40 bg-rose-950/30 text-rose-200 hover:bg-rose-950/60'
                                  : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-950/60'
                              }`}
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>
                                {user.invigilatorActive
                                  ? 'Revoke Invigilator'
                                  : 'Restore Invigilator'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleTogglePromoteAdmin(user.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:border-amber-500/40 hover:text-amber-200 whitespace-nowrap"
                            >
                              <Shield className="h-3.5 w-3.5" />
                              <span>
                                {user.role === 'ADMIN' ? 'Demote to Invigilator' : 'Promote to Admin'}
                              </span>
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* HALL CAPACITY TAB */}
      {activeTab === 'capacity' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-4">
            <h2 className="text-base font-bold text-white">Physical Hall Desk Capacity</h2>
            <p className="mt-1 text-xs text-slate-400">
              Set the total physical desks available when an Invigilator initializes a new
              examination session. Default is 80 desks.
            </p>

            {capacityMsg && (
              <div
                role="status"
                className={`mt-4 flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                  capacityMsg.type === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/40 text-rose-200'
                }`}
              >
                {capacityMsg.type === 'ok' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <span>{capacityMsg.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveCapacity} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="hall-capacity-input"
                  className="mb-1 block text-xs font-semibold text-slate-300"
                >
                  Number of Desks (4 – 80)
                </label>
                <input
                  id="hall-capacity-input"
                  type="number"
                  min={4}
                  max={2500}
                  value={capacityInput}
                  onChange={(e) => setCapacityInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-sm text-white tabular-nums focus:border-emerald-500 focus:outline-none"
                  required
                />
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <Building2 className="h-4 w-4 shrink-0" />
                <span>Save Hall Capacity</span>
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5 lg:col-span-8">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">
                  Physical Desk Topology Preview ({hallSettings.capacity} Desks)
                </h2>
                <p className="text-xs text-slate-400">
                  Structural preview only. Administrators cannot start or monitor live exam sessions.
                </p>
              </div>
              <span className="font-mono text-xs text-slate-400 tabular-nums">
                Desk 01 – {formatDeskLabel(hallSettings.capacity)}
              </span>
            </div>

            <div className="grid max-h-[540px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-4">
              {Array.from({ length: hallSettings.capacity }, (_, i) => i + 1).map((num) => (
                <div
                  key={num}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 text-center"
                >
                  <p className="font-mono text-xs font-bold text-slate-200 tabular-nums">
                    {formatDeskLabel(num)}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">Empty · Ready for Session</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* DISCIPLINARY AUDIT LOGS TAB */}
      {activeTab === 'audit' && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Confirmed Disciplinary Incidents ({filteredIncidents.length})
              </h2>
              <p className="text-xs text-slate-400">
                Only alerts explicitly confirmed by an Invigilator are recorded here.
              </p>
            </div>
            <span className="font-mono text-xs text-slate-400 tabular-nums">
              Total Logged: {incidents.length}
            </span>
          </div>

          {filteredIncidents.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-400">
              No confirmed disciplinary violations have been logged yet.
            </div>
          ) : (
            <>
              <div className="divide-y divide-slate-800 md:hidden">
                {filteredIncidents.map((inc) => (
                  <article key={inc.id} className="space-y-2.5 p-4 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-rose-300">{inc.alertTitle}</p>
                        <p className="mt-0.5 text-slate-300">{inc.courseUnit}</p>
                      </div>
                      <span className="shrink-0 font-mono font-bold text-amber-300 tabular-nums">
                        {inc.confidence}% AI
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-slate-300">
                      <span className="font-mono font-semibold text-white">
                        {inc.deskNumber !== null ? formatDeskLabel(inc.deskNumber) : 'Gate Scan'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-semibold text-white">{inc.studentName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-slate-400 tabular-nums">{inc.regNumber}</span>
                    </div>
                    <p className="leading-relaxed text-slate-300">{inc.xaiReason}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-[11px] text-slate-400">
                      <span>Confirmed by {inc.confirmedByName}</span>
                      <span className="font-mono tabular-nums">
                        {new Date(inc.confirmedAt).toLocaleString()}
                      </span>
                    </div>
                  </article>
                ))}
              </div>

              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[780px] text-left text-sm">
                  <thead className="border-b border-slate-800 bg-slate-950/60 text-xs font-semibold text-slate-400">
                    <tr>
                      <th className="px-5 py-3">Course Unit</th>
                      <th className="px-5 py-3">Desk &amp; Candidate</th>
                      <th className="px-5 py-3">Violation &amp; XAI Explanation</th>
                      <th className="px-5 py-3">Confidence</th>
                      <th className="px-5 py-3">Confirmed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredIncidents.map((inc) => (
                      <tr key={inc.id} className="align-top hover:bg-slate-800/30">
                        <td className="px-5 py-3.5 text-xs font-medium text-slate-200">
                          <p>{inc.courseUnit}</p>
                          <p className="mt-1 font-mono text-[11px] text-slate-400 tabular-nums">
                            {new Date(inc.confirmedAt).toLocaleString()}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs">
                          <p className="font-mono font-semibold text-rose-300">
                            {inc.deskNumber !== null ? formatDeskLabel(inc.deskNumber) : 'Gate Scan'}
                          </p>
                          <p className="mt-0.5 font-semibold text-white">{inc.studentName}</p>
                          <p className="font-mono text-slate-400 tabular-nums">{inc.regNumber}</p>
                        </td>
                        <td className="max-w-md px-5 py-3.5 text-xs">
                          <p className="font-semibold text-rose-300">{inc.alertTitle}</p>
                          <p className="mt-1 leading-relaxed text-slate-300">{inc.xaiReason}</p>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs font-bold text-amber-300 tabular-nums">
                          {inc.confidence}%
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-300">
                          <p className="font-medium text-white">{inc.confirmedByName}</p>
                          <p className="font-mono text-slate-400">{inc.confirmedByEmail}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      <QrBadgesModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        students={students}
      />
    </AppShell>
  );
}
