import { useMemo, useState } from 'react';
import { Barcode, Check, Copy, Printer, ScanLine, Search, X } from 'lucide-react';
import type { StudentRecord } from '../types/eims';
import { formatQrPayload } from '../utils/eimsEngine';
import { BarcodeImage } from './BarcodeImage';
import { QrCodeImage } from './QrCodeImage';

interface QrBadgesModalProps {
  isOpen: boolean;
  onClose: () => void;
  students: StudentRecord[];
  onSimulateScan?: (payload: string) => void;
  checkedInRegNumbers?: Set<string>;
}

type BadgeFormat = 'dual' | 'barcode1d' | 'qr2d';

export function QrBadgesModal({
  isOpen,
  onClose,
  students,
  onSimulateScan,
  checkedInRegNumbers,
}: QrBadgesModalProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [badgeFormat, setBadgeFormat] = useState<BadgeFormat>('dual');
  const [badgeQuery, setBadgeQuery] = useState('');
  const [showAllBadges, setShowAllBadges] = useState(false);

  const filteredStudents = useMemo(() => {
    const q = badgeQuery.trim().toLowerCase();
    if (!q) return students;
    return students.filter(
      (s) =>
        s.fullName.toLowerCase().includes(q) ||
        s.regNumber.toLowerCase().includes(q) ||
        s.programme.toLowerCase().includes(q)
    );
  }, [students, badgeQuery]);

  const displayedStudents = useMemo(() => {
    if (showAllBadges || badgeQuery.trim().length > 0) return filteredStudents;
    return filteredStudents.slice(0, 24);
  }, [filteredStudents, showAllBadges, badgeQuery]);

  if (!isOpen) return null;

  const handleCopy = async (id: string, payload: string) => {
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Clipboard might be unavailable in restricted contexts
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-badges-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Barcode className="h-5 w-5" />
            </div>
            <div>
              <h2 id="qr-badges-modal-title" className="text-base font-bold text-white">
                Registered Candidate ID Barcodes &amp; QR Badges ({students.length})
              </h2>
              <p className="text-xs text-slate-400">
                Includes 1D Code-128 Student ID barcodes and EXAMID QR badges for webcam or live test scanning.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Badge format"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-950 p-1"
            >
              <button
                type="button"
                onClick={() => setBadgeFormat('dual')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  badgeFormat === 'dual'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1D + QR
              </button>
              <button
                type="button"
                onClick={() => setBadgeFormat('barcode1d')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  badgeFormat === 'barcode1d'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                1D Barcode
              </button>
              <button
                type="button"
                onClick={() => setBadgeFormat('qr2d')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                  badgeFormat === 'qr2d'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                QR Only
              </button>
            </div>

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Badges</span>
            </button>
            <button
              type="button"
              aria-label="Close QR badges modal"
              onClick={onClose}
              className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-slate-400 transition-colors hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="search"
                aria-label="Filter candidate badges"
                value={badgeQuery}
                onChange={(e) => setBadgeQuery(e.target.value)}
                placeholder="Search student name or registration number..."
                className="w-full rounded-xl border border-slate-800 bg-slate-950 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            {filteredStudents.length > 24 && badgeQuery.trim().length === 0 && (
              <button
                type="button"
                onClick={() => setShowAllBadges((p) => !p)}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 whitespace-nowrap"
              >
                {showAllBadges
                  ? 'Show First 24'
                  : `Show All (${filteredStudents.length})`}
              </button>
            )}
          </div>

          {displayedStudents.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-sm text-slate-400">
              No matching candidates found in the Master University Database.
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {displayedStudents.map((student) => {
                const qrPayload = formatQrPayload(student.regNumber);
                const barcodePayload = student.regNumber.trim().toUpperCase();
                const isCheckedIn = checkedInRegNumbers?.has(barcodePayload);

                return (
                  <div
                    key={student.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-950/80 p-4"
                  >
                    <div>
                      <div className="mb-3 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-sm font-bold text-white">
                            {student.fullName}
                          </h3>
                          <p className="font-mono text-xs text-emerald-400 tabular-nums">
                            {student.regNumber}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-400">
                            {student.programme}
                          </p>
                        </div>
                        {isCheckedIn && (
                          <span className="shrink-0 text-xs font-semibold text-emerald-400">
                            Checked In
                          </span>
                        )}
                      </div>

                      {(badgeFormat === 'dual' || badgeFormat === 'barcode1d') && (
                        <div className="my-2.5 flex flex-col items-center rounded-xl bg-white p-2.5">
                          <BarcodeImage
                            value={barcodePayload}
                            height={48}
                            label={student.fullName}
                          />
                        </div>
                      )}

                      {(badgeFormat === 'dual' || badgeFormat === 'qr2d') && (
                        <div className="my-2.5 flex flex-col items-center rounded-xl bg-white p-2.5">
                          <QrCodeImage
                            value={qrPayload}
                            size={badgeFormat === 'dual' ? 104 : 136}
                            label={student.fullName}
                          />
                          <p className="mt-1 font-mono text-[10px] font-medium text-slate-700">
                            {qrPayload}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="mt-3 flex items-center gap-2 border-t border-slate-800 pt-3">
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(
                            student.id,
                            badgeFormat === 'barcode1d' ? barcodePayload : qrPayload
                          )
                        }
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap"
                      >
                        {copiedId === student.id ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            <span>Copy ID</span>
                          </>
                        )}
                      </button>

                      {onSimulateScan && (
                        <button
                          type="button"
                          onClick={() => {
                            onSimulateScan(
                              badgeFormat === 'barcode1d' ? barcodePayload : qrPayload
                            );
                            onClose();
                          }}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-500 whitespace-nowrap"
                        >
                          <ScanLine className="h-3.5 w-3.5" />
                          <span>Scan ID</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
