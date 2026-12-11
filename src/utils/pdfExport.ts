import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { DisciplinaryIncident, ExamSession } from '../types/eims';
import { calculateAttendanceSummary, formatDeskLabel } from './eimsEngine';

export interface AttendanceReportRow {
  index: number;
  deskLabel: string;
  regNumber: string;
  fullName: string;
  programme: string;
  checkedInTime: string;
  statusLabel: string;
}

export interface AttendanceReportData {
  title: string;
  courseUnit: string;
  roomLabel: string;
  invigilatorLabel: string;
  startedAtLabel: string;
  exportedAtLabel: string;
  assignedDesks: number;
  emptyDesks: number;
  totalDesks: number;
  assignedPercent: number;
  emptyPercent: number;
  filename: string;
  rows: AttendanceReportRow[];
}


function drawAegisLogoOnPdf(doc: jsPDF, x: number, y: number, size = 15): void {
  // Scale factor from 108x105 viewBox (origin 405, 210)
  const s = size / 105;
  const tx = (vx: number) => x + (vx - 405) * s;
  const ty = (vy: number) => y + (vy - 210) * s;

  // Rounded dark square badge with emerald border
  doc.setFillColor(15, 23, 42);
  doc.setDrawColor(16, 185, 129);
  doc.setLineWidth(4.5 * s);
  doc.roundedRect(tx(413), ty(218), 92 * s, 89 * s, 18 * s, 18 * s, 'FD');

  doc.setLineCap('round');

  // Outer emerald upward curve: M416 298 C424 274, 439 246, 456 223
  doc.setDrawColor(52, 211, 153);
  doc.setLineWidth(4.5 * s);
  doc.lines(
    [
      [
        (424 - 416) * s,
        (274 - 298) * s,
        (439 - 416) * s,
        (246 - 298) * s,
        (456 - 416) * s,
        (223 - 298) * s,
      ],
    ],
    tx(416),
    ty(298)
  );

  // Inner sky-blue parallel upward curve: M426 298 C434 275, 447 250, 462 228
  doc.setDrawColor(56, 189, 248);
  doc.setLineWidth(4 * s);
  doc.lines(
    [
      [
        (434 - 426) * s,
        (275 - 298) * s,
        (447 - 426) * s,
        (250 - 298) * s,
        (462 - 426) * s,
        (228 - 298) * s,
      ],
    ],
    tx(426),
    ty(298)
  );

  // Straight white diagonal right leg: M444 226 L494 297
  doc.setDrawColor(248, 250, 252);
  doc.setLineWidth(4.5 * s);
  doc.line(tx(444), ty(226), tx(494), ty(297));
}

function slugifyPart(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildAttendanceReportData(
  session: ExamSession,
  exportedAt = new Date().toISOString()
): AttendanceReportData {
  const summary = calculateAttendanceSummary(session.desks);
  const roomCode = session.roomCode ?? 'TC 1';
  const roomBuilding = session.roomBuilding ?? 'TC Building';
  const roomLabel = `${roomCode} (${roomBuilding})`;

  const occupiedDesks = session.desks
    .filter((d) => d.student !== null)
    .sort((a, b) => a.deskNumber - b.deskNumber);

  const rows: AttendanceReportRow[] = occupiedDesks.map((desk, idx) => ({
    index: idx + 1,
    deskLabel: formatDeskLabel(desk.deskNumber),
    regNumber: desk.student?.regNumber ?? 'N/A',
    fullName: desk.student?.fullName ?? 'Unknown',
    programme: desk.student?.programme ?? 'B.Sc. Computer Science',
    checkedInTime: desk.checkedInAt
      ? new Date(desk.checkedInAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
      : '--',
    statusLabel: desk.status === 'ALERT' ? 'Alert Flagged' : 'Verified',
  }));

  const dateSlug = exportedAt.slice(0, 10);
  const roomSlug = slugifyPart(roomCode) || 'room';
  const courseSlug = slugifyPart(session.courseUnit.split('-')[0] || session.courseUnit) || 'exam';

  return {
    title: 'AegisExam EIMS — Official Examination Attendance Register',
    courseUnit: session.courseUnit,
    roomLabel,
    invigilatorLabel: `${session.invigilatorName} (${session.invigilatorEmail})`,
    startedAtLabel: new Date(session.startedAt).toLocaleString(),
    exportedAtLabel: new Date(exportedAt).toLocaleString(),
    assignedDesks: summary.assignedDesks,
    emptyDesks: summary.emptyDesks,
    totalDesks: summary.totalDesks,
    assignedPercent: summary.assignedPercent,
    emptyPercent: summary.emptyPercent,
    filename: `attendance-${roomSlug}-${courseSlug}-${dateSlug}.pdf`,
    rows,
  };
}

export function downloadAttendancePdf(session: ExamSession): AttendanceReportData {
  const report = buildAttendanceReportData(session);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Institutional header bar
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 26, 'F');

  drawAegisLogoOnPdf(doc, 14, 5.5, 15);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.text(report.title, 33, 12);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(167, 243, 208);
  doc.text(`Course Unit: ${report.courseUnit}`, 33, 19);

  // Session Metadata block
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  let y = 34;

  const metaLines = [
    [`Examination Room:`, report.roomLabel],
    [`Invigilator:`, report.invigilatorLabel],
    [`Session Started:`, report.startedAtLabel],
    [`Report Generated:`, report.exportedAtLabel],
    [
      `Attendance Summary:`,
      `${report.assignedDesks} of ${report.totalDesks} desks occupied (${report.assignedPercent}% Assigned / ${report.emptyPercent}% Empty)`,
    ],
  ];

  for (const [label, value] of metaLines) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.text(value, 54, y);
    y += 5.5;
  }

  const tableBody =
    report.rows.length > 0
      ? report.rows.map((row) => [
          String(row.index),
          row.deskLabel,
          row.regNumber,
          row.fullName,
          row.programme,
          row.checkedInTime,
          row.statusLabel,
        ])
      : [['—', '—', '—', 'No verified candidates checked in during this session.', '—', '—', '—']];

  autoTable(doc, {
    startY: y + 3,
    head: [['#', 'Desk', 'Reg. Number', 'Candidate Name', 'Programme', 'Check-In Time', 'Status']],
    body: tableBody,
    theme: 'grid',
    headStyles: {
      fillColor: [5, 150, 105],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    bodyStyles: {
      fontSize: 8.5,
      textColor: [15, 23, 42],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: 'center' },
      1: { cellWidth: 18 },
      2: { cellWidth: 30 },
      3: { cellWidth: 35 },
      4: { cellWidth: 34 },
      5: { cellWidth: 26 },
      6: { cellWidth: 22 },
    },
    didDrawPage: () => {
      const pageHeight = doc.internal.pageSize.getHeight();
      const pageNum = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `AegisExam EIMS Attendance Register · Page ${pageNum}`,
        14,
        pageHeight - 10
      );
      doc.text(
        'Invigilator Signature: ___________________________',
        pageWidth - 88,
        pageHeight - 10
      );
    },
  });

  doc.save(report.filename);
  return report;
}

export function downloadIncidentsPdf(incidents: DisciplinaryIncident[]): void {
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFillColor(127, 29, 29);
  doc.rect(0, 0, pageWidth, 24, "F");

  drawAegisLogoOnPdf(doc, 14, 4.5, 15);

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("AegisExam EIMS — Official Examination Malpractice & Disciplinary Log", 33, 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(254, 202, 202);
  doc.text(`Generated: ${new Date().toLocaleString()} · Total Confirmed Violations: ${incidents.length}`, 33, 18);

  const body =
    incidents.length > 0
      ? incidents.map((inc, i) => [
          String(i + 1),
          inc.courseUnit,
          inc.deskNumber !== null ? formatDeskLabel(inc.deskNumber) : "Gate",
          `${inc.studentName}\n(${inc.regNumber})`,
          inc.alertTitle,
          inc.confiscatedItem || "None recorded",
          inc.evidenceNotes || inc.xaiReason,
          `${inc.confirmedByName}\n${new Date(inc.confirmedAt).toLocaleTimeString()}`,
        ])
      : [["—", "—", "—", "No confirmed disciplinary incidents recorded.", "—", "—", "—", "—"]];

  autoTable(doc, {
    startY: 30,
    head: [["#", "Course Unit", "Desk", "Candidate", "Violation Type", "Confiscated Item", "Evidence Notes & XAI Findings", "Confirmed By"]],
    body,
    theme: "grid",
    headStyles: {
      fillColor: new Array(185, 28, 28) as [number, number, number],
      textColor: new Array(255, 255, 255) as [number, number, number],
      fontStyle: "bold",
      fontSize: 8.5,
    },
    bodyStyles: {
      fontSize: 8,
      textColor: new Array(15, 23, 42) as [number, number, number],
    },
    alternateRowStyles: {
      fillColor: new Array(254, 242, 242) as [number, number, number],
    },
  });

  const dateSlug = new Date().toISOString().slice(0, 10);
  doc.save(`disciplinary-incidents-${dateSlug}.pdf`);
}
