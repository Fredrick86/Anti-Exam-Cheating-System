import { useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertOctagon,
  AlertTriangle,
  BookOpen,
  Cctv,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  Download,
  Eye,
  FileCheck,
  Grid2x2,
  Play,
  PowerOff,
  QrCode,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  DisciplinaryIncident,
  ExamQuestion,
  ExamRoom,
  ExamSession,
  HallSettings,
  StudentRecord,
  UnitRosterEntry,
  UserAccount,
} from '../types/eims';
import {
  calculateAttendanceSummary,
  formatDeskLabel,
  lookupCandidateForCheckIn,
  parseAttendanceList,
  PRESET_COURSE_UNITS,
  processQrScan,
  resolveLiveAlert,
  startEmptyExamSession,
  triggerSensorTelemetryAlert,
  type IncidentEvidenceInput,
  type TelemetryTriggerType,
} from '../utils/eimsEngine';
import { downloadAttendancePdf, downloadIncidentsPdf } from '../utils/pdfExport';
import { getShareableStudentUrl } from '../utils/wifiSync';
import { AppShell, type NavItem } from './AppShell';
import { CctvMonitorView } from './CctvMonitorView';
import { CheckInModal } from './CheckInModal';
import { QrBadgesModal } from './QrBadgesModal';
import { QrScannerPanel } from './QrScannerPanel';

type InvigTab = 'hall' | 'roster' | 'incidents' | 'questions';

interface InvigilatorConsoleProps {
  currentUser: UserAccount;
  students: StudentRecord[];
  rooms: ExamRoom[];
  hallSettings: HallSettings;
  activeSession: ExamSession | null;
  completedSessions: ExamSession[];
  incidents: DisciplinaryIncident[];
  onUpdateSession: (session: ExamSession | null) => void;
  onSaveCompletedSession: (session: ExamSession) => void;
  onAddIncident: (incident: DisciplinaryIncident) => void;
  onSignOut: () => void;
}

export function InvigilatorConsole({
  currentUser,
  students,
  rooms,
  hallSettings,
  activeSession,
  completedSessions,
  incidents,
  onUpdateSession,
  onSaveCompletedSession,
  onAddIncident,
  onSignOut,
}: InvigilatorConsoleProps) {
  const [activeTab, setActiveTab] = useState<InvigTab>('hall');
  const [searchQuery, setSearchQuery] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);
  const [isCctvView, setIsCctvView] = useState(false);

  // Pre-session room & unit selection (default to TC 32 if present, else first room)
  const [selectedRoomId, setSelectedRoomId] = useState<string>(() => {
    const tc32 = rooms.find((r) => r.roomCode.trim().toUpperCase() === 'TC 32');
    return tc32?.id ?? rooms[0]?.id ?? '';
  });
  const [selectedPresetUnit, setSelectedPresetUnit] = useState(PRESET_COURSE_UNITS[0]);
  const [customUnit, setCustomUnit] = useState('');
  const [unitError, setUnitError] = useState<string | null>(null);
  const [attendanceListText, setAttendanceListText] = useState('');
  const [combinedRosters, setCombinedRosters] = useState<UnitRosterEntry[]>([]);
  const parsedAttendanceRegs = useMemo(() => parseAttendanceList(attendanceListText), [attendanceListText]);
  const handleAttendanceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; if (!f) return; const txt = await f.text(); setAttendanceListText(p => p.trim() ? `${p.trim()}\n${txt}` : txt); e.target.value = ''; };

  const handleAddCombinedUnit = () => {
    setUnitError(null);
    const unitName = selectedPresetUnit === '__CUSTOM__' ? customUnit.trim() : selectedPresetUnit;
    if (!unitName || unitName.length < 4) {
      setUnitError('Enter a valid course unit before adding to the combined hall.');
      return;
    }
    if (parsedAttendanceRegs.length === 0) {
      setUnitError('Combined hall mode requires at least 1 registration number on the unit roster so the engine knows which paper each candidate sits.');
      return;
    }
    if (combinedRosters.some((r) => r.courseUnit.toUpperCase() === unitName.toUpperCase())) {
      setUnitError(`"${unitName}" is already added to this combined hall.`);
      return;
    }
    setCombinedRosters((prev) => [...prev, { courseUnit: unitName, regNumbers: parsedAttendanceRegs }]);
    setAttendanceListText('');
    setCustomUnit('');
  };

  // Edge AI Telemetry Simulator state
  const [telemetryDesk, setTelemetryDesk] = useState<number>(1);
  const [hasExplicitDeskTarget, setHasExplicitDeskTarget] = useState(false);
  const [telemetryMsg, setTelemetryMsg] = useState<string | null>(null);
  const [showResolvedAlerts, setShowResolvedAlerts] = useState(false);
  const [confirmingAlertId, setConfirmingAlertId] = useState<string | null>(null);
  const [confiscatedItem, setConfiscatedItem] = useState('None recorded');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [copiedStudentLink, setCopiedStudentLink] = useState<string | null>(null);
  const [copiedOnlineLink, setCopiedOnlineLink] = useState<string | null>(null);
  const [questionPrompt, setQuestionPrompt] = useState('');
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);

  const handleAddExamQuestion = (e: FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    const cleanPrompt = questionPrompt.trim();
    const options = [optA.trim(), optB.trim(), optC.trim(), optD.trim()];
    if (!cleanPrompt || options.some((o) => !o)) return;

    const nextQ: ExamQuestion = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      prompt: cleanPrompt,
      options,
      correctIndex: correctIdx,
    };

    const existing = activeSession.onlineQuestions ?? [];
    onUpdateSession({
      ...activeSession,
      onlineQuestions: [...existing, nextQ],
    });
    setQuestionPrompt('');
    setOptA('');
    setOptB('');
    setOptC('');
    setOptD('');
    setCorrectIdx(0);
  };

  const handleRemoveExamQuestion = (qId: string) => {
    if (!activeSession) return;
    const nextList = (activeSession.onlineQuestions ?? []).filter((q) => q.id !== qId);
    onUpdateSession({
      ...activeSession,
      onlineQuestions: nextList,
    });
  };

  const handleUpdateExamDuration = (mins: number) => {
    if (!activeSession) return;
    const clamped = Math.max(1, Math.min(240, mins || 15));
    onUpdateSession({
      ...activeSession,
      onlineDurationMinutes: clamped,
    });
  };

  const handleCopyOnlineExamLink = async () => {
    const baseUrl = await getShareableStudentUrl();
    const onlineUrl = baseUrl.replace('/student?mode=student', '/online-exam?mode=online-exam');
    const ta = document.createElement('textarea');
    ta.value = onlineUrl;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    try {
      document.execCommand('copy');
    } catch {}
    document.body.removeChild(ta);
    setCopiedOnlineLink(onlineUrl);
    setTimeout(() => setCopiedOnlineLink(null), 5000);
  };

  const handleCopyStudentLink = async () => {
    const shareUrl = await getShareableStudentUrl();
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
      document.body.removeChild(ta);
    }
    setCopiedStudentLink(shareUrl);
    if (!copied) {
      window.prompt('Copy and share this Student Self-Scan Wi-Fi link:', shareUrl);
    }
    setTimeout(() => setCopiedStudentLink(null), 5000);
  };

  // Scan-to-Assign & Check-In Modal state
  const [regInputValue, setRegInputValue] = useState('');
  const [scanFeedback, setScanFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [pendingCheckIn, setPendingCheckIn] = useState<{
    student: StudentRecord;
    regNumber: string;
    suggestedDeskNumber: number;
  } | null>(null);

  const alertFeedRef = useRef<HTMLDivElement | null>(null);

  const activeAlerts = useMemo(
    () => activeSession?.alerts.filter((a) => a.status === 'ACTIVE') ?? [],
    [activeSession]
  );

  const displayedAlerts = useMemo(() => {
    if (!activeSession) return [];
    return showResolvedAlerts
      ? activeSession.alerts
      : activeSession.alerts.filter((a) => a.status === 'ACTIVE');
  }, [activeSession, showResolvedAlerts]);

  const checkedInDesks = useMemo(() => {
    if (!activeSession) return [];
    return activeSession.desks.filter((d) => d.student !== null);
  }, [activeSession]);

  const checkedInRegNumbers = useMemo(() => {
    return new Set(
      checkedInDesks
        .map((d) => d.student?.regNumber.toUpperCase())
        .filter((v): v is string => Boolean(v))
    );
  }, [checkedInDesks]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredDesks = useMemo(() => {
    if (!activeSession) return [];
    if (!normalizedQuery) return activeSession.desks;
    return activeSession.desks.filter((d) => {
      const label = formatDeskLabel(d.deskNumber).toLowerCase();
      if (label.includes(normalizedQuery)) return true;
      if (d.student) {
        return (
          d.student.fullName.toLowerCase().includes(normalizedQuery) ||
          d.student.regNumber.toLowerCase().includes(normalizedQuery)
        );
      }
      return 'empty'.includes(normalizedQuery);
    });
  }, [activeSession, normalizedQuery]);

  const filteredRoster = useMemo(() => {
    if (!normalizedQuery) return checkedInDesks;
    return checkedInDesks.filter(
      (d) =>
        d.student &&
        (d.student.fullName.toLowerCase().includes(normalizedQuery) ||
          d.student.regNumber.toLowerCase().includes(normalizedQuery) ||
          formatDeskLabel(d.deskNumber).toLowerCase().includes(normalizedQuery))
    );
  }, [checkedInDesks, normalizedQuery]);

  const navItems: NavItem[] = [
    {
      id: 'hall',
      label: 'Live Examination Hall',
      icon: Grid2x2,
      badgeCount: activeAlerts.length,
    },
    {
      id: 'roster',
      label: 'Checked-In Roster',
      icon: Users,
      badgeCount: checkedInDesks.length,
    },
    {
      id: 'incidents',
      label: 'Confirmed Incidents',
      icon: ClipboardCheck,
      badgeCount: incidents.length,
    },
    {
      id: 'questions',
      label: 'Online Exam Paper',
      icon: BookOpen,
      badgeCount: activeSession?.onlineQuestions?.length ?? 5,
    },
  ];

  const selectedRoom =
    rooms.find((r) => r.id === selectedRoomId) ?? rooms[0] ?? null;

  const handleStartSession = (e: FormEvent) => {
    e.preventDefault();
    setUnitError(null);
    if (!selectedRoom) {
      setUnitError('No examination rooms are registered. Ask an Administrator to register a room.');
      return;
    }

    const activeUnitInput =
      selectedPresetUnit === '__CUSTOM__' ? customUnit.trim() : selectedPresetUnit;

    let finalRosters: UnitRosterEntry[] = [...combinedRosters];
    if (finalRosters.length > 0 && parsedAttendanceRegs.length > 0 && activeUnitInput.length >= 4) {
      if (!finalRosters.some((r) => r.courseUnit.toUpperCase() === activeUnitInput.toUpperCase())) {
        finalRosters.push({ courseUnit: activeUnitInput, regNumbers: parsedAttendanceRegs });
      }
    }

    const sessionLabel =
      finalRosters.length > 0
        ? finalRosters.map((r) => r.courseUnit.split(' - ')[0].trim()).join(' + ')
        : activeUnitInput;

    if (!sessionLabel || sessionLabel.length < 4) {
      setUnitError('Please select a Course Unit or enter a valid custom unit code and title.');
      return;
    }

    const newSession = startEmptyExamSession(
      sessionLabel,
      currentUser,
      hallSettings.capacity,
      { roomCode: selectedRoom.roomCode, building: selectedRoom.building },
      new Date().toISOString(),
      finalRosters.length > 0 ? [] : parsedAttendanceRegs,
      finalRosters
    );
    onUpdateSession(newSession);
    setActiveTab('hall');
    setIsCctvView(false);
    setTelemetryDesk(1);
    setHasExplicitDeskTarget(false);
    setTelemetryMsg(null);
    setRegInputValue('');
    setScanFeedback(null);
    setPendingCheckIn(null);
  };

  const handleScanPayload = (payload: string, preferredDeskNumber?: number) => {
    if (!activeSession) {
      const msg = 'Start an examination session before scanning candidate QR codes.';
      setScanFeedback({ ok: false, message: msg });
      return {
        ok: false,
        outcome: 'NO_SESSION',
        message: msg,
      };
    }

    const res = processQrScan(
      activeSession,
      students,
      payload,
      preferredDeskNumber
    );

    if (res.student?.regNumber) {
      setRegInputValue(res.student.regNumber);
    }

    if (res.session !== activeSession) {
      onUpdateSession(res.session);
    }

    if (res.outcome === 'ASSIGNED' && res.assignedDeskNumber) {
      setTelemetryDesk(res.assignedDeskNumber);
      setHasExplicitDeskTarget(true);
      setPendingCheckIn(null);
      setScanFeedback({ ok: true, message: res.message });
      return {
        ok: true,
        outcome: res.outcome,
        message: res.message,
      };
    }

    setScanFeedback({ ok: false, message: res.message });
    return {
      ok: false,
      outcome: res.outcome,
      message: res.message,
    };
  };

  const handleConfirmCheckIn = (selectedDeskNumber: number) => {
    if (!activeSession || !pendingCheckIn) return;

    const res = processQrScan(
      activeSession,
      students,
      pendingCheckIn.regNumber,
      selectedDeskNumber
    );
    onUpdateSession(res.session);

    if (res.outcome === 'ASSIGNED' && res.assignedDeskNumber) {
      setTelemetryDesk(res.assignedDeskNumber);
      setHasExplicitDeskTarget(true);
    }

    setRegInputValue(pendingCheckIn.regNumber);
    setScanFeedback({
      ok: res.outcome === 'ASSIGNED',
      message: res.message,
    });
    setPendingCheckIn(null);
  };

  const handleCancelCheckIn = () => {
    if (!pendingCheckIn) return;
    setScanFeedback({
      ok: false,
      message: `Check-in cancelled for ${pendingCheckIn.student.fullName} (${pendingCheckIn.regNumber}).`,
    });
    setPendingCheckIn(null);
  };

  const handleTriggerTelemetry = (triggerType: TelemetryTriggerType) => {
    if (!activeSession) return;
    setTelemetryMsg(null);
    const result = triggerSensorTelemetryAlert(activeSession, telemetryDesk, triggerType);
    if (result.error) {
      setTelemetryMsg(result.error);
      return;
    }
    onUpdateSession(result.session);
  };

  const handleResolveAlert = (
    alertId: string,
    resolution: 'DISMISSED' | 'CONFIRMED',
    evidence?: IncidentEvidenceInput
  ) => {
    if (!activeSession) return;
    const result = resolveLiveAlert(
      activeSession,
      alertId,
      resolution,
      currentUser,
      new Date().toISOString(),
      evidence
    );
    onUpdateSession(result.session);
    if (result.incident) {
      onAddIncident(result.incident);
    }
    setConfirmingAlertId(null);
    setConfiscatedItem('None recorded');
    setEvidenceNotes('');
  };

  const handleEndSession = () => {
    if (activeSession) {
      onSaveCompletedSession(activeSession);
    }
    onUpdateSession(null);
    setIsCctvView(false);
    setTelemetryMsg(null);
    setRegInputValue('');
    setScanFeedback(null);
    setPendingCheckIn(null);
  };

  const scrollToAlerts = () => {
    setActiveTab('hall');
    setTimeout(() => {
      alertFeedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  // PRE-SESSION SCREEN: Invigilator selects Course Unit & Starts Empty Hall Session
  if (!activeSession) {
    return (
      <AppShell
        currentUser={currentUser}
        navItems={navItems}
        activeNavId={activeTab}
        onSelectNav={(id) => setActiveTab(id as InvigTab)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search registered badges or incidents..."
        pageTitle="Invigilator Operations · Initialize Examination Session"
        pageSubtitle="Select the assigned course unit to open a 100% empty examination hall ready for live QR desk verification."
        onSignOut={onSignOut}
        headerActions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyStudentLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/25 whitespace-nowrap"
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span>{copiedStudentLink ? `Copied: ${copiedStudentLink}` : 'Copy Student Self-Scan Link'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyOnlineExamLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/25 whitespace-nowrap"
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{copiedOnlineLink ? `Copied: ${copiedOnlineLink}` : 'Copy Online Exam Link'}</span>
          </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:border-emerald-500/40 hover:bg-slate-800 whitespace-nowrap"
            >
              <QrCode className="h-4 w-4 shrink-0" />
              <span>View QR Badges ({students.length})</span>
            </button>
          </div>
        }
      >
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Panel: Session Setup Form */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 lg:col-span-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                <BookOpen className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">Select Examination Room &amp; Course Unit</h2>
                <p className="text-xs text-slate-400">
                  {rooms.length} registered rooms · Configured capacity: {hallSettings.capacity} empty desks
                </p>
              </div>
            </div>

            {unitError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-200"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{unitError}</span>
              </div>
            )}

            <form onSubmit={handleStartSession} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="exam-room-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Examination Room
                </label>
                <select
                  id="exam-room-select"
                  value={selectedRoom?.id ?? ''}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  disabled={rooms.length === 0}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none disabled:opacity-50"
                >
                  {rooms.length === 0 ? (
                    <option value="">No rooms registered</option>
                  ) : (
                    rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.roomCode} — {room.building} (1 Room Camera)
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="course-unit-select"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Select Active Course Unit
                </label>
                <select
                  id="course-unit-select"
                  value={selectedPresetUnit}
                  onChange={(e) => setSelectedPresetUnit(e.target.value)}
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
                >
                  {PRESET_COURSE_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                  <option value="__CUSTOM__">Custom Course Unit Entry...</option>
                </select>
              </div>

              {selectedPresetUnit === '__CUSTOM__' && (
                <div>
                  <label
                    htmlFor="custom-unit-input"
                    className="mb-1.5 block text-xs font-semibold text-slate-300"
                  >
                    Custom Course Code &amp; Title
                  </label>
                  <input
                    id="custom-unit-input"
                    type="text"
                    value={customUnit}
                    onChange={(e) => setCustomUnit(e.target.value)}
                    placeholder="e.g. COMP 402 - Distributed Systems"
                    className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="unit-attendance-list" className="block text-xs font-semibold text-slate-300">
                    Unit Attendance List (Enrolled Reg. Numbers)
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:border-emerald-500/40 hover:bg-slate-800">
                    <Upload className="h-3 w-3" />
                    <span>Upload CSV / TXT</span>
                    <input type="file" accept=".csv,.txt" onChange={handleAttendanceFileUpload} className="hidden" />
                  </label>
                </div>
                <textarea
                  id="unit-attendance-list"
                  rows={3}
                  value={attendanceListText}
                  onChange={(e) => setAttendanceListText(e.target.value)}
                  placeholder="Paste enrolled registration numbers (one per line or CSV)..."
                  className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 font-mono text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                />
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <p className="text-[11px] text-slate-400">
                    {parsedAttendanceRegs.length > 0
                      ? `${parsedAttendanceRegs.length} student(s) ready.`
                      : 'Leave blank for single-unit open hall, or load roster.'}
                  </p>
                  <button
                    type="button"
                    onClick={handleAddCombinedUnit}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                  >
                    + Add Unit to Combined Hall
                  </button>
                </div>

                {combinedRosters.length > 0 && (
                  <div className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3">
                    <p className="text-[11px] font-semibold text-emerald-300">
                      Combined Hall Anti-Collusion Active ({combinedRosters.length} unit{combinedRosters.length > 1 ? 's' : ''})
                    </p>
                    <ul className="mt-1.5 space-y-1">
                      {combinedRosters.map((r) => (
                        <li key={r.courseUnit} className="flex items-center justify-between text-xs text-slate-200">
                          <span className="truncate pr-2">{r.courseUnit} ({r.regNumbers.length})</span>
                          <button
                            type="button"
                            onClick={() => setCombinedRosters((prev) => prev.filter((item) => item.courseUnit !== r.courseUnit))}
                            className="text-[11px] text-rose-400 hover:text-rose-300"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <button
                type="submit"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-emerald-500"
              >
                <Play className="h-4 w-4 shrink-0" />
                <span>Start Examination Session</span>
              </button>
            </form>
          </section>

          {/* Right Panel: Empty Hall Readiness Summary */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 lg:col-span-7">
            <h2 className="text-base font-bold text-white">Pre-Session Hall Protocol</h2>
            <p className="mt-1 text-sm text-slate-400">
              Upon starting the session, the examination hall seating grid initializes strictly
              empty with zero pre-assigned students.
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <p className="text-xs text-slate-400">Configured Desks</p>
                <p className="mt-1 font-mono text-2xl font-bold text-white tabular-nums">
                  {hallSettings.capacity}
                </p>
                <p className="mt-1 text-xs text-slate-500">All start Unoccupied</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <p className="text-xs text-slate-400">Master Registry</p>
                <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  {students.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">Registered QR candidates</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                <p className="text-xs text-slate-400">Logged Violations</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-200 tabular-nums">
                  {incidents.length}
                </p>
                <p className="mt-1 text-xs text-slate-500">Historical audit records</p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs leading-relaxed text-slate-300">
              <p className="font-semibold text-white">Scan-to-Assign Workflow</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-slate-400">
                <li>
                  Valid candidate QR codes (<span className="font-mono text-slate-200">EXAMID:&lt;reg&gt;</span>)
                  turn the assigned desk Green and reveal check-in details.
                </li>
                <li>
                  Duplicate scans trigger an immediate Red Proxy Impersonation Alert at the occupied
                  desk.
                </li>
                <li>
                  Every Edge AI anomaly includes a plain-English Explainable AI reason requiring your
                  Dismiss or Confirm decision.
                </li>
              </ul>
            </div>

            {completedSessions.length > 0 && (
              <div className="mt-5 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-white">
                      Completed Session Attendance Registers ({completedSessions.length})
                    </p>
                    <p className="text-xs text-slate-400">
                      Download a PDF attendance list of candidates who sat previous sessions.
                    </p>
                  </div>
                </div>

                <div className="mt-3 space-y-2">
                  {completedSessions.slice(0, 5).map((sess) => {
                    const sessSummary = calculateAttendanceSummary(sess.desks);
                    return (
                      <div
                        key={sess.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/90 px-3.5 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">
                            {sess.courseUnit}
                          </p>
                          <p className="font-mono text-[11px] text-slate-400 tabular-nums">
                            {sess.roomCode ?? 'TC 1'} · {sessSummary.assignedDesks}/
                            {sessSummary.totalDesks} attended ·{' '}
                            {new Date(sess.startedAt).toLocaleString([], {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => downloadAttendancePdf(sess)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/60 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span>Download PDF</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>

        <QrBadgesModal
          isOpen={showQrModal}
          onClose={() => setShowQrModal(false)}
          students={students}
        />
      </AppShell>
    );
  }

  const attendance = calculateAttendanceSummary(activeSession.desks);
  const occupiedCount = attendance.assignedDesks;
  const emptyCount = attendance.emptyDesks;
  const roomLabel = `${activeSession.roomCode ?? 'TC 1'} (${
    activeSession.roomBuilding ?? 'TC Building'
  })`;

  if (isCctvView) {
    return (
      <CctvMonitorView
        session={activeSession}
        onExit={() => setIsCctvView(false)}
        onResolveAlert={handleResolveAlert}
      />
    );
  }

  // ACTIVE SESSION DASHBOARD
  return (
    <AppShell
      currentUser={currentUser}
      navItems={navItems}
      activeNavId={activeTab}
      onSelectNav={(id) => setActiveTab(id as InvigTab)}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Filter desks, students, or registration numbers..."
      activeAlertCount={activeAlerts.length}
      onAlertBellClick={scrollToAlerts}
      pageTitle={activeSession.courseUnit}
      pageSubtitle={`Room ${roomLabel} · Active Invigilation Session · Started ${new Date(
        activeSession.startedAt
      ).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${
        occupiedCount
      } of ${activeSession.desks.length} desks verified`}
      onSignOut={onSignOut}
      headerActions={
        <button
          type="button"
          onClick={() => setShowQrModal(true)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-emerald-300 transition-colors hover:border-emerald-500/40 hover:bg-slate-800 whitespace-nowrap"
        >
          <QrCode className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">Print / View QR Badges</span>
          <span className="sm:hidden">Badges</span>
        </button>
      }
      pageActions={
        <div className="flex flex-wrap items-center gap-2">
          {/* Template-inspired segmented workspace tabs */}
          <div
            role="tablist"
            aria-label="Session view"
            className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hall'}
              onClick={() => setActiveTab('hall')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'hall'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Seating Grid
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'roster'}
              onClick={() => setActiveTab('roster')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'roster'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Roster ({occupiedCount})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'incidents'}
              onClick={() => setActiveTab('incidents')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'incidents'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Incidents ({incidents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'questions'}
              onClick={() => setActiveTab('questions')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'questions'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Exam Paper ({activeSession.onlineQuestions?.length ?? '5 Default'})
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyStudentLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 text-xs font-semibold text-sky-300 transition-colors hover:bg-sky-500/25 whitespace-nowrap"
          >
            <QrCode className="h-3.5 w-3.5 shrink-0" />
            <span>{copiedStudentLink ? `Copied: ${copiedStudentLink}` : 'Copy Student Self-Scan Link'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopyOnlineExamLink}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/25 whitespace-nowrap"
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
            <span>{copiedOnlineLink ? `Copied: ${copiedOnlineLink}` : 'Copy Online Exam Link'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsCctvView(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-900/60 whitespace-nowrap"
          >
            <Cctv className="h-3.5 w-3.5 shrink-0" />
            <span>Camera View</span>
          </button>

          <button
            type="button"
            data-testid="download-attendance-pdf-btn"
            onClick={() => downloadAttendancePdf(activeSession)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-semibold text-slate-100 transition-colors hover:border-emerald-500/50 hover:text-emerald-300 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5 shrink-0" />
            <span>Download Attendance PDF</span>
          </button>

          <button
            type="button"
            onClick={handleEndSession}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-3.5 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-900/50 whitespace-nowrap"
          >
            <PowerOff className="h-3.5 w-3.5 shrink-0" />
            <span>End Session</span>
          </button>
        </div>
      }
    >
      {/* TWO-COLUMN TEMPLATE LAYOUT: Left Operational Controls + Right Hall Grid / Roster */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Scanner + Edge AI Telemetry + Live Alert Feed */}
        <div className="space-y-6 lg:col-span-5 xl:col-span-4">
          <QrScannerPanel
            desks={activeSession.desks}
            regInputValue={regInputValue}
            onRegInputChange={(val) => {
              setRegInputValue(val);
              if (scanFeedback) {
                setScanFeedback(null);
              }
            }}
            externalFeedback={scanFeedback}
            pauseLiveDecode={pendingCheckIn !== null}
            onScanPayload={handleScanPayload}
            onOpenBadgesModal={() => setShowQrModal(true)}
          />

          {/* AI Sensor Edge Telemetry Panel */}
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex items-center gap-2.5">
              <Cpu className="h-4 w-4 text-amber-400" />
              <h2 className="text-base font-bold text-white">AI Sensor Edge Telemetry</h2>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Simulate live hardware edge triggers on any desk to test Explainable AI triage.
            </p>

            <div className="mt-4">
              <label
                htmlFor="telemetry-desk-select"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Target Desk Node
              </label>
              <select
                id="telemetry-desk-select"
                value={telemetryDesk}
                onChange={(e) => {
                  setTelemetryDesk(Number.parseInt(e.target.value, 10));
                  setHasExplicitDeskTarget(true);
                  setTelemetryMsg(null);
                }}
                className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2 text-xs font-medium text-slate-100 focus:border-amber-500 focus:outline-none"
              >
                {activeSession.desks.map((d) => (
                  <option key={d.deskNumber} value={d.deskNumber}>
                    {formatDeskLabel(d.deskNumber)} —{' '}
                    {d.student
                      ? `${d.student.fullName} (${d.student.regNumber})`
                      : 'Empty / Unoccupied'}
                  </option>
                ))}
              </select>
            </div>

            {telemetryMsg && (
              <p
                role="alert"
                className="mt-3 rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200"
              >
                {telemetryMsg}
              </p>
            )}

            <div className="mt-3.5 space-y-2">
              <button
                type="button"
                onClick={() => handleTriggerTelemetry('RF_BLUETOOTH_BURST')}
                className="flex w-full items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/50 hover:bg-slate-800"
              >
                <Radio className="h-4 w-4 shrink-0 text-amber-400" />
                <span>2.4GHz RF / Bluetooth Signal Burst</span>
              </button>

              <button
                type="button"
                onClick={() => handleTriggerTelemetry('SMARTWATCH_GAZE_ANOMALY')}
                className="flex w-full items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:border-amber-500/50 hover:bg-slate-800"
              >
                <Eye className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Smartwatch / Concealed Wrist-Device Gaze Anomaly</span>
              </button>

              <button
                type="button"
                onClick={() => handleTriggerTelemetry('UNVERIFIED_SEAT_OCCUPANCY')}
                className="flex w-full items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-left text-xs font-medium text-slate-200 transition-colors hover:border-rose-500/50 hover:bg-slate-800"
              >
                <Activity className="h-4 w-4 shrink-0 text-rose-400" />
                <span>Unverified Seat Occupancy</span>
              </button>
            </div>
          </section>

          {/* Discrete Live Alert Feed with XAI */}
          <section
            ref={alertFeedRef}
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert
                  className={`h-4 w-4 ${
                    activeAlerts.length > 0 ? 'text-rose-400' : 'text-emerald-400'
                  }`}
                />
                <h2 className="text-base font-bold text-white">
                  Live Alert Feed ({activeAlerts.length})
                </h2>
              </div>

              {activeSession.alerts.length > activeAlerts.length && (
                <button
                  type="button"
                  onClick={() => setShowResolvedAlerts((p) => !p)}
                  className="text-xs font-medium text-slate-400 hover:text-white"
                >
                  {showResolvedAlerts ? 'Active Only' : `Show All (${activeSession.alerts.length})`}
                </button>
              )}
            </div>

            {displayedAlerts.length === 0 ? (
              <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-center text-xs text-slate-400">
                No active integrity anomalies detected. All verified desks remain nominal.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {displayedAlerts.map((alert) => (
                  <article
                    key={alert.id}
                    className={`rounded-xl border p-4 ${
                      alert.status === 'ACTIVE'
                        ? 'border-rose-500/50 bg-rose-950/30'
                        : 'border-slate-800 bg-slate-950/60 opacity-75'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-rose-300">{alert.title}</p>
                        <p className="mt-0.5 text-xs text-slate-300">
                          <span className="font-mono font-semibold text-white">
                            {alert.deskNumber !== null
                              ? formatDeskLabel(alert.deskNumber)
                              : 'Entrance Scan'}
                          </span>
                          {' · '}
                          <span>
                            {alert.studentName
                              ? `${alert.studentName} (${alert.regNumber})`
                              : alert.regNumber || 'Unregistered ID'}
                          </span>
                        </p>
                      </div>

                      <div className="shrink-0 text-right">
                        <span className="block font-mono text-xs font-bold text-amber-300 tabular-nums">
                          {alert.confidence}% AI
                        </span>
                        <span className="block font-mono text-[11px] text-slate-400 tabular-nums">
                          {new Date(alert.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2.5 rounded-lg border border-slate-800/80 bg-slate-950/80 p-2.5 text-xs leading-relaxed text-slate-200">
                      <span className="font-semibold text-slate-100">XAI Reason: </span>
                      {alert.xaiReason}
                    </div>

                    {alert.status === 'ACTIVE' ? (
                      confirmingAlertId === alert.id ? (
                        <div className="mt-3 space-y-2.5 rounded-xl border border-rose-500/40 bg-rose-950/30 p-3">
                          <p className="text-xs font-bold text-rose-200">
                            Record Disciplinary Evidence Before Logging
                          </p>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                              Confiscated Item / Exhibit
                            </label>
                            <select
                              value={confiscatedItem}
                              onChange={(e) => setConfiscatedItem(e.target.value)}
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white focus:border-rose-500 focus:outline-none"
                            >
                              <option value="None recorded">None recorded</option>
                              <option value="Smartphone / Mobile Device">Smartphone / Mobile Device</option>
                              <option value="Smartwatch / Concealed Earbuds">Smartwatch / Concealed Earbuds</option>
                              <option value="Unauthorized Notes (Mwakenya)">Unauthorized Notes (Mwakenya)</option>
                              <option value="Forged / Another Student ID Card">Forged / Another Student ID Card</option>
                              <option value="Programmable Calculator / Other">Programmable Calculator / Other</option>
                            </select>
                          </div>
                          <div>
                            <label className="mb-1 block text-[11px] font-semibold text-slate-300">
                              Invigilator Witness Notes
                            </label>
                            <textarea
                              rows={2}
                              value={evidenceNotes}
                              onChange={(e) => setEvidenceNotes(e.target.value)}
                              placeholder="Describe physical item found, seat observation, or candidate statement..."
                              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:border-rose-500 focus:outline-none"
                            />
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmingAlertId(null)}
                              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleResolveAlert(alert.id, 'CONFIRMED', {
                                  confiscatedItem,
                                  evidenceNotes,
                                })
                              }
                              className="flex-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                            >
                              Save &amp; Confirm Incident
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => handleResolveAlert(alert.id, 'DISMISSED')}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-emerald-500/50 hover:text-emerald-200 whitespace-nowrap"
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Dismiss (False Positive)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmingAlertId(alert.id);
                              setConfiscatedItem('None recorded');
                              setEvidenceNotes('');
                            }}
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 whitespace-nowrap"
                          >
                            <AlertOctagon className="h-3.5 w-3.5" />
                            <span>Confirm Violation &amp; Log</span>
                          </button>
                        </div>
                      )
                    ) : (
                      <p className="mt-2.5 font-mono text-[11px] font-semibold text-slate-400">
                        Resolution: {alert.status === 'DISMISSED' ? 'Dismissed (False Positive)' : 'Confirmed & Logged'}
                      </p>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Main Hall Seating Grid / Checked-In Roster / Confirmed Incidents */}
        <div className="space-y-6 lg:col-span-7 xl:col-span-8">
          {/* Compact Operational Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-xs text-slate-400">Verified Desks</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                {occupiedCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-xs text-slate-400">Empty Desks</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-200 tabular-nums">
                {emptyCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-xs text-slate-400">Active Alerts</p>
              <p
                className={`mt-1 font-mono text-2xl font-bold tabular-nums ${
                  activeAlerts.length > 0 ? 'text-rose-400' : 'text-slate-200'
                }`}
              >
                {activeAlerts.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-xs text-slate-400">Logged Violations</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-300 tabular-nums">
                {incidents.length}
              </p>
            </div>
          </div>

          {/* Real-Time Attendance Summary Panel */}
          <section
            data-testid="attendance-summary"
            className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white">Attendance Summary</h2>
                <p className="text-xs text-slate-400">
                  Real-time breakdown of assigned desks versus empty desks in {roomLabel}.
                </p>
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums">
                <span className="text-emerald-400">{attendance.assignedPercent}% Assigned</span>
                <span className="mx-2 text-slate-600">/</span>
                <span className="text-slate-300">{attendance.emptyPercent}% Empty</span>
              </div>
            </div>

            <div
              role="progressbar"
              aria-label="Assigned desks percentage"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={attendance.assignedPercent}
              className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-800"
            >
              <div
                className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                style={{ width: `${attendance.assignedPercent}%` }}
              />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-4 py-3">
                <div>
                  <p className="text-xs font-medium text-emerald-200">Assigned Desks</p>
                  <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                    {attendance.assignedDesks} of {attendance.totalDesks} desks occupied
                  </p>
                </div>
                <p className="font-mono text-xl font-bold text-emerald-400 tabular-nums">
                  {attendance.assignedPercent}%
                </p>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3">
                <div>
                  <p className="text-xs font-medium text-slate-200">Empty Desks</p>
                  <p className="mt-0.5 font-mono text-xs text-slate-400 tabular-nums">
                    {attendance.emptyDesks} of {attendance.totalDesks} desks unoccupied
                  </p>
                </div>
                <p className="font-mono text-xl font-bold text-slate-200 tabular-nums">
                  {attendance.emptyPercent}%
                </p>
              </div>
            </div>
          </section>

          {activeTab === 'hall' && (
            <section
              data-testid="seating-grid-section"
              className="rounded-2xl border border-slate-800 bg-slate-900 p-5"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Examination Hall Seating Grid
                  </h2>
                  <p className="text-xs text-slate-400">
                    Desks stay empty until verified via QR check-in. Click an occupied desk to
                    target it in Edge Telemetry.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                    Empty
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    Verified
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-300">
                    <AlertOctagon className="h-3.5 w-3.5 text-rose-400" />
                    Alert
                  </span>
                  <button
                    type="button"
                    data-testid="grid-camera-view-btn"
                    onClick={() => setIsCctvView(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap shrink-0"
                  >
                    <Cctv className="h-3.5 w-3.5 shrink-0" />
                    <span>Camera View</span>
                  </button>
                </div>
              </div>

              <div
                data-testid="desk-grid"
                className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
              >
                {filteredDesks.map((desk) => {
                  const isEmpty = desk.status === 'EMPTY';
                  const isAlert = desk.status === 'ALERT';
                  const isVerified = desk.status === 'VERIFIED';

                  return (
                    <button
                      key={desk.deskNumber}
                      type="button"
                      onClick={() => {
                        setTelemetryDesk(desk.deskNumber);
                        setHasExplicitDeskTarget(true);
                      }}
                      data-desk-status={desk.status}
                      className={`flex min-h-[116px] flex-col justify-between rounded-xl border p-3.5 text-left transition-colors ${
                        isAlert
                          ? 'border-rose-500 bg-rose-950/45 hover:bg-rose-950/60'
                          : isVerified
                          ? 'border-emerald-500/60 bg-emerald-950/35 hover:bg-emerald-950/50'
                          : 'border-slate-800 bg-slate-950/70 hover:border-slate-700'
                      } ${
                        telemetryDesk === desk.deskNumber &&
                        (hasExplicitDeskTarget || desk.student !== null)
                          ? 'ring-2 ring-amber-400/60 ring-offset-1 ring-offset-slate-900'
                          : ''
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-200 tabular-nums">
                          {formatDeskLabel(desk.deskNumber)}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            isAlert
                              ? 'text-rose-300'
                              : isVerified
                              ? 'text-emerald-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {isAlert ? 'ALERT' : isVerified ? 'Verified' : 'Empty'}
                        </span>
                      </div>

                      {desk.student ? (
                        <div className="mt-3">
                          <div className="flex items-center justify-between gap-1.5">
                            <p className="truncate text-sm font-bold text-white">
                              {desk.student.fullName}
                            </p>
                            {desk.courseUnit && (
                              <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-300 border border-sky-500/30">
                                {desk.courseUnit.split(' - ')[0].trim()}
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 font-mono text-xs text-emerald-300 tabular-nums">
                            {desk.student.regNumber}
                          </p>
                          <p className="mt-2 font-mono text-[11px] text-slate-400 tabular-nums">
                            In:{' '}
                            {desk.checkedInAt
                              ? new Date(desk.checkedInAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : '--'}
                            {desk.confirmedIncidentCount > 0 && (
                              <span className="ml-2 text-amber-300">
                                · {desk.confirmedIncidentCount} logged
                              </span>
                            )}
                          </p>
                        </div>
                      ) : (
                        <div className="mt-4">
                          <p className="text-xs font-medium text-slate-400">
                            {isEmpty ? 'Unoccupied' : 'Occupied Anomaly'}
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {isEmpty ? 'Awaiting QR Scan' : 'Unverified Seat Load'}
                          </p>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {activeTab === 'roster' && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Live Checked-In Candidate Roster ({filteredRoster.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Contains only candidates verified by QR badge during this session.
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="roster-download-pdf-btn"
                  onClick={() => downloadAttendancePdf(activeSession)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>Download Attendance PDF</span>
                </button>
              </div>

              {filteredRoster.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  No candidates have checked in yet. Scan a student QR badge to populate the
                  attendance roster.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-800 bg-slate-950/60 text-xs font-semibold text-slate-400">
                      <tr>
                        <th className="px-5 py-3">Desk</th>
                        <th className="px-5 py-3">Registration No.</th>
                        <th className="px-5 py-3">Candidate Name</th>
                        <th className="px-5 py-3">Check-In Time</th>
                        <th className="px-5 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredRoster.map((desk) => (
                        <tr key={desk.deskNumber} className="hover:bg-slate-800/30">
                          <td className="px-5 py-3 font-mono text-xs font-bold text-white tabular-nums">
                            {formatDeskLabel(desk.deskNumber)}
                          </td>
                          <td className="px-5 py-3 font-mono text-xs text-emerald-400 tabular-nums">
                            {desk.student?.regNumber}
                          </td>
                          <td className="px-5 py-3 font-medium text-white">
                            {desk.student?.fullName}
                          </td>
                          <td className="px-5 py-3 font-mono text-xs text-slate-300 tabular-nums">
                            {desk.checkedInAt
                              ? new Date(desk.checkedInAt).toLocaleTimeString()
                              : '--'}
                          </td>
                          <td className="px-5 py-3 text-xs font-semibold">
                            {desk.status === 'ALERT' ? (
                              <span className="text-rose-400">Alert Flagged</span>
                            ) : (
                              <span className="text-emerald-400">Verified</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {activeTab === 'incidents' && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Confirmed Disciplinary Log ({incidents.length})
                  </h2>
                  <p className="text-xs text-slate-400">
                    Permanently saved incidents synced to Administrator Audit Logs.
                  </p>
                </div>
                {incidents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => downloadIncidentsPdf(incidents)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5 shrink-0" />
                    <span>Download Incidents PDF</span>
                  </button>
                )}
              </div>

              {incidents.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-400">
                  No violations have been confirmed yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-800">
                  {incidents.map((inc) => (
                    <div key={inc.id} className="p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <FileCheck className="h-4 w-4 text-rose-400" />
                            <h3 className="text-sm font-bold text-rose-300">{inc.alertTitle}</h3>
                          </div>
                          <p className="mt-1 text-xs text-slate-300">
                            {inc.courseUnit} ·{' '}
                            <span className="font-mono font-semibold text-white">
                              {inc.deskNumber !== null
                                ? formatDeskLabel(inc.deskNumber)
                                : 'Gate Scan'}
                            </span>{' '}
                            · {inc.studentName} ({inc.regNumber})
                          </p>
                        </div>
                        <span className="font-mono text-xs text-amber-300 tabular-nums">
                          {inc.confidence}% AI · {new Date(inc.confirmedAt).toLocaleString()}
                        </span>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-300">
                          Confiscated Item: {inc.confiscatedItem || 'None recorded'}
                        </span>
                        {inc.evidenceNotes && (
                          <span className="text-slate-200">
                            <strong className="text-slate-300">Witness Notes:</strong> {inc.evidenceNotes}
                          </span>
                        )}
                      </div>
                      <p className="mt-2 text-xs leading-relaxed text-slate-400">{inc.xaiReason}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {activeTab === 'questions' && (
            <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6 space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Lecturer Online Exam Question Builder
                  </h2>
                  <p className="text-xs text-slate-400">
                    Questions added here sync immediately over Wi-Fi to every student opening /online-exam.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-xs font-semibold text-slate-300">Duration (mins):</label>
                  <input
                    type="number"
                    min={1}
                    max={240}
                    value={activeSession.onlineDurationMinutes ?? 15}
                    onChange={(e) => handleUpdateExamDuration(Number(e.target.value))}
                    className="w-20 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 font-mono text-xs text-white focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <form onSubmit={handleAddExamQuestion} className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Question Prompt
                  </label>
                  <textarea
                    rows={2}
                    value={questionPrompt}
                    onChange={(e) => setQuestionPrompt(e.target.value)}
                    placeholder="Type the exam question..."
                    className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                    required
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    { label: 'Option A', val: optA, set: setOptA, idx: 0 },
                    { label: 'Option B', val: optB, set: setOptB, idx: 1 },
                    { label: 'Option C', val: optC, set: setOptC, idx: 2 },
                    { label: 'Option D', val: optD, set: setOptD, idx: 3 },
                  ].map((item) => (
                    <div key={item.label} className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-[11px] font-semibold text-slate-400">{item.label}</label>
                        <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-emerald-400">
                          <input
                            type="radio"
                            name="correctOption"
                            checked={correctIdx === item.idx}
                            onChange={() => setCorrectIdx(item.idx)}
                            className="accent-emerald-500"
                          />
                          <span>Correct Answer</span>
                        </label>
                      </div>
                      <input
                        type="text"
                        value={item.val}
                        onChange={(e) => item.set(e.target.value)}
                        placeholder={`Enter ${item.label}`}
                        className="w-full rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
                        required
                      />
                    </div>
                  ))}
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <span>+ Add Question to Live Online Exam</span>
                </button>
              </form>

              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Active Online Paper ({activeSession.onlineQuestions?.length ?? 0} Custom Question(s)
                  {(!activeSession.onlineQuestions || activeSession.onlineQuestions.length === 0) &&
                    ' — Using 5 Built-in CS Questions'}
                  )
                </h3>

                {(activeSession.onlineQuestions ?? []).map((q, i) => (
                  <div key={q.id} className="rounded-xl border border-slate-800 bg-slate-950 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-white">
                        {i + 1}. {q.prompt}
                      </p>
                      <button
                        type="button"
                        onClick={() => handleRemoveExamQuestion(q.id)}
                        className="shrink-0 text-xs font-semibold text-rose-400 hover:text-rose-300"
                      >
                        Remove
                      </button>
                    </div>
                    <ul className="mt-2 grid gap-1.5 sm:grid-cols-2 text-xs">
                      {q.options.map((opt, idx) => (
                        <li
                          key={idx}
                          className={
                            idx === q.correctIndex
                              ? 'font-semibold text-emerald-400'
                              : 'text-slate-400'
                          }
                        >
                          {String.fromCharCode(65 + idx)}. {opt}
                          {idx === q.correctIndex ? ' ✓' : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>

      <QrBadgesModal
        isOpen={showQrModal}
        onClose={() => setShowQrModal(false)}
        students={students}
        onSimulateScan={(payload) => {
          handleScanPayload(payload);
        }}
        checkedInRegNumbers={checkedInRegNumbers}
      />

      <CheckInModal
        isOpen={pendingCheckIn !== null}
        student={pendingCheckIn?.student ?? null}
        regNumber={pendingCheckIn?.regNumber ?? ''}
        courseUnit={activeSession.courseUnit}
        emptyDesks={activeSession.desks.filter((d) => d.status === 'EMPTY' && !d.student)}
        suggestedDeskNumber={pendingCheckIn?.suggestedDeskNumber ?? 1}
        onConfirm={handleConfirmCheckIn}
        onCancel={handleCancelCheckIn}
      />
    </AppShell>
  );
}
