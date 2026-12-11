import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertOctagon,
  CheckCircle2,
  Lock,
  Maximize2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { ExamQuestion, ExamSession, StudentRecord } from '../types/eims';
import {
  MIN_ATTENDANCE_PERCENTAGE,
  parseQrPayload,
  recordOnlineExamViolation,
} from '../utils/eimsEngine';

interface OnlineExamPortalProps {
  activeSession: ExamSession | null;
  students: StudentRecord[];
  onSessionUpdate: (nextSession: ExamSession) => void;
}

const SAMPLE_CS_QUESTIONS: ExamQuestion[] = [
  {
    id: 'q1',
    prompt: 'Which scheduling algorithm can cause indefinite blocking (starvation) of low-priority processes?',
    options: [
      'Round Robin (RR)',
      'First-Come, First-Served (FCFS)',
      'Priority Scheduling without aging',
      'Shortest Remaining Time with aging',
    ],
    correctIndex: 2,
  },
  {
    id: 'q2',
    prompt: 'In relational database normalization, a table is in Third Normal Form (3NF) if it is in 2NF and has no:',
    options: [
      'Composite primary keys',
      'Transitive functional dependencies on non-prime attributes',
      'Foreign key constraints',
      'Multivalued attributes',
    ],
    correctIndex: 1,
  },
  {
    id: 'q3',
    prompt: 'Which cryptographic property ensures that a received exam payload was not altered in transit?',
    options: ['Confidentiality', 'Data Integrity', 'Availability', 'Non-repudiation'],
    correctIndex: 1,
  },
  {
    id: 'q4',
    prompt: 'What is the worst-case time complexity of searching for a key in a balanced Binary Search Tree (AVL)?',
    options: ['O(1)', 'O(log n)', 'O(n)', 'O(n log n)'],
    correctIndex: 1,
  },
  {
    id: 'q5',
    prompt: 'In TCP/IP networking, which transport protocol guarantees ordered, reliable byte-stream delivery?',
    options: ['UDP', 'ICMP', 'TCP', 'ARP'],
    correctIndex: 2,
  },
];

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function OnlineExamPortal({
  activeSession,
  students,
  onSessionUpdate,
}: OnlineExamPortalProps) {
  const [regInput, setRegInput] = useState('');
  const [gateError, setGateError] = useState<string | null>(null);
  const [candidate, setCandidate] = useState<StudentRecord | null>(null);
  const [strikes, setStrikes] = useState(0);
  const [lastWarning, setLastWarning] = useState<string | null>(null);
  const [isLockedOut, setIsLockedOut] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const configuredDurationSec = ((activeSession?.onlineDurationMinutes ?? 15) * 60);
  const [secondsLeft, setSecondsLeft] = useState(configuredDurationSec);
  const lastStrikeAtRef = useRef(0);

  const activeQuestionBank =
    activeSession?.onlineQuestions && activeSession.onlineQuestions.length > 0
      ? activeSession.onlineQuestions
      : SAMPLE_CS_QUESTIONS;

  const randomizedQuestions = useMemo(() => {
    if (!candidate) return activeQuestionBank;
    return seededShuffle(activeQuestionBank, candidate.regNumber);
  }, [candidate, activeQuestionBank]);

  const registerViolation = (
    type: 'TAB_SWITCH_VIOLATION' | 'ONLINE_COPY_ATTEMPT',
    detail: string
  ) => {
    if (!candidate || isLockedOut || isSubmitted) return;
    const nowMs = Date.now();
    if (nowMs - lastStrikeAtRef.current < 800) return;
    lastStrikeAtRef.current = nowMs;

    setStrikes((prev) => {
      const next = prev + 1;
      const isTabExit = type === 'TAB_SWITCH_VIOLATION';

      if (isTabExit || next >= 3) {
        setIsSubmitted(true);
        setIsLockedOut(true);
        setLastWarning(
          `AUTO-SUBMITTED & LOCKED: ${detail}. Your current answers were submitted immediately and reported to the invigilator.`
        );
      } else {
        setLastWarning(
          `Warning ${next}/3: ${detail}. Leaving this tab will immediately auto-submit your exam.`
        );
      }

      if (activeSession) {
        const res = recordOnlineExamViolation(
          activeSession,
          candidate,
          type,
          isTabExit ? `${detail} — Exam auto-submitted & locked` : detail,
          next
        );
        onSessionUpdate(res.session);
      }
      return next;
    });
  };

  useEffect(() => {
    if (!candidate || isLockedOut || isSubmitted) return;

    const handleVisibility = () => {
      if (document.hidden) {
        registerViolation('TAB_SWITCH_VIOLATION', 'Candidate switched apps or minimized browser tab');
      }
    };
    const handleBlur = () => {
      registerViolation('TAB_SWITCH_VIOLATION', 'Exam window lost focus (floating app / notification)');
    };
    const handleCopyOrCut = (e: ClipboardEvent) => {
      e.preventDefault();
      registerViolation('ONLINE_COPY_ATTEMPT', 'Attempted to copy exam question text');
    };
    const handleContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || (e.metaKey && e.shiftKey)) {
        e.preventDefault();
        registerViolation('ONLINE_COPY_ATTEMPT', 'Screenshot shortcut detected');
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('copy', handleCopyOrCut);
    document.addEventListener('cut', handleCopyOrCut);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);

    const timer = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setIsSubmitted(true);
          return 0;
        }
        return s - 1;
      });
    }, 1000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('copy', handleCopyOrCut);
      document.removeEventListener('cut', handleCopyOrCut);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.clearInterval(timer);
    };
  }, [candidate, isLockedOut, isSubmitted, activeSession]);

  const attemptAutoOrManualEnter = (rawValue: string, isExplicitSubmit: boolean) => {
    setGateError(null);
    const reg = parseQrPayload(rawValue);
    if (!reg) {
      if (isExplicitSubmit) setGateError('Enter a valid registration number.');
      return;
    }
    const found = students.find((s) => s.regNumber.trim().toUpperCase() === reg);
    if (!found) {
      if (isExplicitSubmit) {
        setGateError(`"${reg}" was not found in the Master University Database.`);
      }
      return;
    }

    const pct =
      typeof found.attendancePercentage === 'number'
        ? found.attendancePercentage
        : typeof found.hoursAttended === 'number' &&
          typeof found.totalHours === 'number' &&
          found.totalHours > 0
        ? Number(((found.hoursAttended / found.totalHours) * 100).toFixed(1))
        : 100;

    if (pct <= MIN_ATTENDANCE_PERCENTAGE) {
      setGateError(
        `Entry denied: ${found.fullName} (${found.regNumber}) has ${pct}% attendance, which is below the required ${MIN_ATTENDANCE_PERCENTAGE}% minimum.`
      );
      return;
    }

    setSecondsLeft((activeSession?.onlineDurationMinutes ?? 15) * 60);
    setCandidate(found);
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
  };

  const handleStartExam = (e: FormEvent) => {
    e.preventDefault();
    attemptAutoOrManualEnter(regInput, true);
  };

  if (!candidate) {
    return (
      <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
        <div className="mx-auto max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Proctored Mobile Online Exam</h1>
              <p className="text-xs text-slate-400">
                {activeSession ? activeSession.courseUnit : 'Computer Science Assessment'}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-1 rounded-xl border border-amber-500/30 bg-amber-950/25 p-3.5 text-xs text-amber-200">
            <p className="font-bold">Strict Anti-Cheating Rules Enforced:</p>
            <p>• Leaving this tab, switching apps, or split-screening IMMEDIATELY auto-submits and locks your exam.</p>
            <p>• Copying text or taking screenshots is blocked &amp; watermarked with your ID.</p>
            <p>• Zero-tolerance tab monitor active: stay on the exam screen until you finish.</p>
          </div>

          <form onSubmit={handleStartExam} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                Registration Number
              </label>
              <input
                type="text"
                value={regInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setRegInput(val);
                  attemptAutoOrManualEnter(val, false);
                }}
                placeholder="e.g. IN13/00206/25"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 font-mono text-sm text-white uppercase focus:border-emerald-500 focus:outline-none"
                required
              />
            </div>

            {gateError && (
              <div className="rounded-xl border border-rose-500/50 bg-rose-950/40 p-3 text-xs text-rose-200">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Maximize2 className="h-4 w-4" />
              <span>Enter Locked Exam Mode</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="relative min-h-screen select-none bg-slate-950 px-4 py-5 text-slate-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-30 overflow-hidden select-none"
      >
        <div className="flex h-full w-full -rotate-12 flex-wrap items-center justify-around gap-10 p-6">
          {Array.from({ length: 18 }).map((_, idx) => (
            <span
              key={idx}
              className="whitespace-nowrap font-mono text-base font-extrabold tracking-widest text-sky-300/20"
            >
              {candidate.regNumber} · {candidate.fullName.toUpperCase()}
            </span>
          ))}
        </div>
      </div>

      <div className="relative z-20 mx-auto max-w-2xl space-y-4">
        <header className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-4 shadow-lg backdrop-blur">
          <div>
            <p className="text-xs font-bold text-emerald-400">
              SUCCESS IN YOUR EXAMS, {candidate.fullName.toUpperCase()}
            </p>
            <p className="font-mono text-xs text-slate-400">{candidate.regNumber}</p>
          </div>
          <div className="flex items-center gap-3">
            <span
              className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                strikes > 0
                  ? 'border border-rose-500/40 bg-rose-500/20 text-rose-300'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              Strikes: {strikes}/3
            </span>
            <span className="rounded-lg border border-emerald-400/50 bg-emerald-500/25 px-3.5 py-1.5 font-mono text-base font-extrabold text-emerald-200 tabular-nums">
              ⏱ {mins}:{secs}
            </span>
          </div>
        </header>

        {lastWarning && (
          <div className="flex items-start gap-2.5 rounded-xl border border-rose-500 bg-rose-950/60 p-3.5 text-xs text-rose-100">
            <ShieldAlert className="h-5 w-5 shrink-0 text-rose-400" />
            <p className="font-semibold">{lastWarning}</p>
          </div>
        )}

        {isLockedOut ? (
          <div className="space-y-2 rounded-2xl border border-rose-500 bg-rose-950/40 p-6 text-center">
            <AlertOctagon className="mx-auto h-10 w-10 text-rose-400" />
            <h2 className="text-lg font-bold text-white">Exam Auto-Submitted &amp; Locked</h2>
            <p className="text-xs text-rose-200">
              You left the exam tab/window. Your {Object.keys(answers).length} of {randomizedQuestions.length} answered question(s) have been automatically submitted and flagged to the invigilator.
            </p>
          </div>
        ) : isSubmitted ? (
          <div className="space-y-2 rounded-2xl border border-emerald-500/40 bg-emerald-950/30 p-6 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
            <h2 className="text-lg font-bold text-white">Assessment Submitted Securely</h2>
            <p className="text-xs text-emerald-200">
              Answered {Object.keys(answers).length} of {randomizedQuestions.length} questions · Total Proctoring Strikes: {strikes}/3.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {randomizedQuestions.map((q, index) => (
              <div key={q.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <p className="text-sm font-semibold text-white">
                  {index + 1}. {q.prompt}
                </p>
                <div className="mt-3 space-y-2">
                  {q.options.map((opt, optIdx) => (
                    <label
                      key={opt}
                      className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs transition-colors ${
                        answers[q.id] === optIdx
                          ? 'border-emerald-500 bg-emerald-500/15 text-white'
                          : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <input
                        type="radio"
                        name={q.id}
                        checked={answers[q.id] === optIdx}
                        onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: optIdx }))}
                        className="accent-emerald-500"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}

            <button
              type="button"
              onClick={() => setIsSubmitted(true)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>Submit Online Exam</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
