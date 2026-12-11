import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  GraduationCap,
  IdCard,
  MapPin,
  UserCheck,
  X,
} from 'lucide-react';
import type { DeskAssignment, StudentRecord } from '../types/eims';
import { formatDeskLabel } from '../utils/eimsEngine';

interface CheckInModalProps {
  isOpen: boolean;
  student: StudentRecord | null;
  regNumber: string;
  courseUnit: string;
  emptyDesks: DeskAssignment[];
  suggestedDeskNumber: number;
  onConfirm: (deskNumber: number) => void;
  onCancel: () => void;
}

export function CheckInModal({
  isOpen,
  student,
  regNumber,
  courseUnit,
  emptyDesks,
  suggestedDeskNumber,
  onConfirm,
  onCancel,
}: CheckInModalProps) {
  const [selectedDesk, setSelectedDesk] = useState<number>(suggestedDeskNumber);

  useEffect(() => {
    setSelectedDesk(suggestedDeskNumber);
  }, [suggestedDeskNumber, student?.id]);

  if (!isOpen || !student) {
    return null;
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onConfirm(selectedDesk);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkin-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 text-emerald-400">
              <UserCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 id="checkin-modal-title" className="text-base font-bold text-white">
                Candidate Check-In Verification
              </h2>
              <p className="text-xs text-slate-400">
                Database record matched from scanned ID payload
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="Close check-in modal"
            className="rounded-lg border border-slate-800 bg-slate-950 p-1.5 text-slate-400 transition-colors hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              Matched Candidate
            </p>
            <p
              data-testid="checkin-modal-student-name"
              className="mt-1 text-xl font-bold text-white"
            >
              {student.fullName}
            </p>

            <div className="mt-3 space-y-1.5 border-t border-emerald-500/20 pt-3 text-xs text-slate-300">
              <div className="flex items-center gap-2">
                <IdCard className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="text-slate-400">Registration No:</span>
                <span
                  data-testid="checkin-modal-reg-number"
                  className="font-mono font-semibold text-emerald-300 tabular-nums"
                >
                  {regNumber}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="text-slate-400">Programme:</span>
                <span className="font-medium text-slate-100">{student.programme}</span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-300">
            <span className="text-slate-400">Active Unit: </span>
            <span className="font-semibold text-white">{courseUnit}</span>
          </div>

          <div>
            <label
              htmlFor="checkin-desk-select"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-300"
            >
              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
              <span>Randomly Assigned Desk (Anti-Cheating)</span>
            </label>
            <select
              id="checkin-desk-select"
              value={selectedDesk}
              onChange={(e) => setSelectedDesk(Number.parseInt(e.target.value, 10))}
              className="w-full rounded-xl border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-sm font-medium text-white focus:border-emerald-500 focus:outline-none"
            >
              {emptyDesks.map((desk) => (
                <option key={desk.deskNumber} value={desk.deskNumber}>
                  {formatDeskLabel(desk.deskNumber)} — Unoccupied{desk.deskNumber === suggestedDeskNumber ? ' (Randomly Selected)' : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-800 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex flex-[1.4] items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Confirm Check-In &amp; Assign Desk</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
