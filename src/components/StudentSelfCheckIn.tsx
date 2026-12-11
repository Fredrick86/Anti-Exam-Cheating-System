import { useState } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  MapPin,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type { ExamSession, StudentRecord } from '../types/eims';
import {
  formatDeskLabel,
  MIN_ATTENDANCE_PERCENTAGE,
  processQrScan,
} from '../utils/eimsEngine';
import { QrBadgesModal } from './QrBadgesModal';
import { loadActiveSession, loadStudents } from '../utils/storage';
import { QrScannerPanel } from './QrScannerPanel';

interface StudentSelfCheckInProps {
  activeSession: ExamSession | null;
  students: StudentRecord[];
  onSelfCheckInSessionUpdate: (nextSession: ExamSession) => void;
  onExitStudentMode: () => void;
}

interface SelfScanBanner {
  ok: boolean;
  outcome: string;
  title: string;
  reason: string;
  studentName?: string;
  regNumber?: string;
  attendancePct?: number;
  deskLabel?: string;
  courseUnit?: string;
  timestamp: string;
}

export function StudentSelfCheckIn({
  activeSession,
  students,
  onSelfCheckInSessionUpdate,
  onExitStudentMode,
}: StudentSelfCheckInProps) {
  const [regInputValue, setRegInputValue] = useState('');
  const [lastResult, setLastResult] = useState<SelfScanBanner | null>(null);
  const [isBadgesOpen, setIsBadgesOpen] = useState(false);

  const handleStudentScan = (payload: string, preferredDeskNumber?: number) => {
    const latestSession = activeSession ?? loadActiveSession();
    const latestStudents = students.length > 0 ? students : loadStudents();
    if (!latestSession) {
      const msg =
        'No examination session is currently active in this hall. Please wait for the invigilator to open the session.';
      setLastResult({
        ok: false,
        outcome: 'NO_SESSION',
        title: 'Examination Hall Not Open Yet',
        reason: msg,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      });
      return { ok: false, outcome: 'NO_SESSION', message: msg };
    }

    const res = processQrScan(latestSession, latestStudents, payload, preferredDeskNumber);
    onSelfCheckInSessionUpdate(res.session);
    setRegInputValue('');

    const timeLabel = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    if (res.outcome === 'ASSIGNED' && res.student && res.assignedDeskNumber) {
      const assignedDesk = res.session.desks.find((d) => d.deskNumber === res.assignedDeskNumber);
      const deskLabel = formatDeskLabel(res.assignedDeskNumber);
      const inMasterDb = latestStudents.some(
        (s) => s.regNumber.trim().toUpperCase() === res.student!.regNumber.trim().toUpperCase()
      );
      const computedAttendance =
        typeof res.student.attendancePercentage === 'number'
          ? res.student.attendancePercentage
          : typeof res.student.hoursAttended === 'number' &&
            typeof res.student.totalHours === 'number' &&
            res.student.totalHours > 0
          ? Number(((res.student.hoursAttended / res.student.totalHours) * 100).toFixed(1))
          : undefined;

      const qualifiesForSuccessGreeting =
        inMasterDb &&
        typeof computedAttendance === 'number' &&
        computedAttendance > MIN_ATTENDANCE_PERCENTAGE;

      const successBannerTitle = qualifiesForSuccessGreeting
        ? `SUCCESS IN YOUR EXAMS, ${res.student.fullName.toUpperCase()} — Proceed to ${deskLabel}`
        : `Verified — Proceed Directly to ${deskLabel}`;

      setLastResult({
        ok: true,
        outcome: 'ASSIGNED',
        title: successBannerTitle,
        reason: qualifiesForSuccessGreeting
          ? `Master Database verified (${computedAttendance}% attendance > ${MIN_ATTENDANCE_PERCENTAGE}%). Proceed straight to ${deskLabel}; no door confirmation needed.`
          : `Proceed straight to ${deskLabel}; no door confirmation needed.`,
        studentName: res.student.fullName,
        regNumber: res.student.regNumber,
        attendancePct: computedAttendance,
        deskLabel,
        courseUnit: assignedDesk?.courseUnit ?? latestSession.courseUnit,
        timestamp: timeLabel,
      });
      return { ok: true, outcome: res.outcome, message: successBannerTitle };
    }

    let failureTitle = 'Entry Blocked — Invalid Check-In';
    if (res.outcome === 'UNREGISTERED') {
      failureTitle = 'Not Found in University Database';
    } else if (res.outcome === 'BARRED') {
      failureTitle = `Attendance Requirement Not Met (Must Be > ${MIN_ATTENDANCE_PERCENTAGE}%)`;
    } else if (res.outcome === 'NOT_ENROLLED_IN_UNIT') {
      failureTitle = 'Not Listed on Active Exam Unit Roster';
    } else if (res.outcome === 'DUPLICATE_IMPERSONATION') {
      failureTitle = 'Duplicate Scan — Already Checked In';
    } else if (res.outcome === 'HALL_FULL') {
      failureTitle = 'Examination Hall Full';
    } else if (res.outcome === 'INVALID_INPUT') {
      failureTitle = 'Unreadable QR / Barcode';
    }

    setLastResult({
      ok: false,
      outcome: res.outcome,
      title: failureTitle,
      reason: res.alert?.xaiReason ?? res.message,
      studentName: res.student?.fullName,
      regNumber: res.student?.regNumber ?? res.alert?.regNumber ?? undefined,
      attendancePct: res.student?.attendancePercentage,
      timestamp: timeLabel,
    });

    return { ok: false, outcome: res.outcome, message: res.message };
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800 bg-slate-900/90 px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <QrCode className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white sm:text-lg">
                Student Exam Self-Check-In Portal
              </h1>
              <p className="text-xs text-slate-400">
                Scan your Student ID QR card at the entrance to receive your seat immediately
              </p>
            </div>
          </div>


        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6 sm:px-6">
        {activeSession ? (
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Live Hall Open — Express Entry Active
                </span>
                <h2 className="mt-1.5 text-lg font-bold text-white">
                  {activeSession.courseUnit}
                </h2>
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2 text-xs text-slate-300">
                <MapPin className="h-4 w-4 text-emerald-400" />
                <span>
                  {activeSession.roomCode ?? 'Exam Hall'} ({activeSession.roomBuilding ?? 'Main Campus'})
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-950/25 p-5 text-sm text-amber-200">
            No examination session is currently active. Once the invigilator starts the exam session, you can scan your ID card here.
          </div>
        )}

        {lastResult && (
          <div
            role="status"
            className={`rounded-2xl border p-5 transition-all ${
              lastResult.ok
                ? 'border-emerald-500 bg-emerald-950/40 text-emerald-100'
                : 'border-rose-500 bg-rose-950/45 text-rose-100'
            }`}
          >
            <div className="flex items-start gap-3.5">
              {lastResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-400" />
              ) : (
                <AlertOctagon className="mt-0.5 h-7 w-7 shrink-0 text-rose-400" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-bold text-white sm:text-lg">
                    {lastResult.title}
                  </h3>
                  <span className="font-mono text-xs text-slate-300">{lastResult.timestamp}</span>
                </div>

                {(lastResult.studentName || lastResult.regNumber) && (
                  <p className="mt-1 font-mono text-xs font-semibold text-slate-200">
                    {lastResult.studentName ? `${lastResult.studentName} · ` : ''}
                    {lastResult.regNumber ?? ''}
                    {typeof lastResult.attendancePct === 'number'
                      ? ` · Attendance: ${lastResult.attendancePct}%`
                      : ''}
                  </p>
                )}

                {lastResult.ok && lastResult.deskLabel && (
                  <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/20 px-4 py-2">
                    <UserCheck className="h-5 w-5 text-emerald-300" />
                    <span className="font-mono text-lg font-extrabold text-white">
                      {lastResult.deskLabel}
                    </span>
                    {lastResult.courseUnit && (
                      <span className="rounded bg-slate-900/80 px-2 py-0.5 font-mono text-xs text-sky-300">
                        {lastResult.courseUnit.split(' - ')[0].trim()}
                      </span>
                    )}
                  </div>
                )}

                <p className="mt-2.5 text-sm leading-relaxed text-slate-100">
                  <span className="font-semibold">
                    {lastResult.ok ? 'Status: ' : 'Why this entry was rejected: '}
                  </span>
                  {lastResult.reason}
                </p>

                {!lastResult.ok && (
                  <p className="mt-2 text-xs font-medium text-rose-200">
                    This alert has been logged to the invigilator console for inspection. Please step aside from the entrance so other candidates can pass.
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <QrScannerPanel
          desks={activeSession?.desks ?? []}
          regInputValue={regInputValue}
          onRegInputChange={setRegInputValue}
          onScanPayload={handleStudentScan}
          onOpenBadgesModal={() => setIsBadgesOpen(true)}
        />
      </main>

      <QrBadgesModal
        isOpen={isBadgesOpen}
        students={students}
        onClose={() => setIsBadgesOpen(false)}
      />
    </div>
  );
}
