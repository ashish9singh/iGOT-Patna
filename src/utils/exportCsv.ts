import { escapeFormulaInjection, toDateInputValue } from './formatting';
import type { TeacherReport } from '../types/portal';

/**
 * Exports filtered teacher reports to a UTF-8 BOM CSV file compatible with
 * Microsoft Excel, Google Sheets, and LibreOffice Calc.
 * Applies formula-injection neutralization to every cell.
 */
export function downloadReportsAsCsv(reports: TeacherReport[], filePrefix = 'Patna_Teacher_Reports'): void {
  const headers = [
    'Reference_No',
    'Submission_Date',
    'Teacher_Name',
    'Mobile_Number',
    'Email_ID',
    'Gender',
    'Category',
    'Teacher_Type',
    'Other_Teacher_Type',
    'UDISE_Code',
    'School_Name',
    'Block',
    'Screenshot_File_ID',
    'Submission_Status',
    'Admin_Remarks',
    'Last_Updated',
    'Problem_Description',
    'Problem_Type',
    'Screenshot_Link',
  ];

  const buildDriveViewLink = (fileId: string, explicitUrl?: string): string => {
    if (explicitUrl && /^https:\/\/drive\.google\.com\//i.test(explicitUrl)) {
      return explicitUrl;
    }
    const cleaned = String(fileId ?? '').trim();
    if (!cleaned || cleaned.startsWith('sandbox_drive_')) return '';
    return `https://drive.google.com/file/d/${encodeURIComponent(cleaned)}/view`;
  };

  const rows = reports.map((r) => [
    r.referenceNo,
    r.submissionDate,
    r.teacherName,
    // Prefix text-preservation apostrophe when needed for Excel mobile/UDISE precision
    `'${r.mobileNumber}`,
    r.emailId,
    r.gender,
    r.category,
    r.teacherType,
    r.otherTeacherType,
    `'${r.udiseCode}`,
    r.schoolName,
    r.block,
    r.screenshotFileId,
    r.submissionStatus,
    r.adminRemarks,
    r.lastUpdated,
    r.problemDescription ?? '',
    r.problemType ?? '',
    buildDriveViewLink(r.screenshotFileId, r.screenshotUrl),
  ]);

  const csvLines = [
    headers.map(csvCell).join(','),
    ...rows.map((row) =>
      row
        .map((cell, index) => {
          // Indices 3 and 9 already have intentional text marker for 10/11-digit codes
          const safeVal = index === 3 || index === 9 ? String(cell ?? '') : escapeFormulaInjection(String(cell ?? ''));
          return csvCell(safeVal);
        })
        .join(','),
    ),
  ];

  // UTF-8 BOM ensures Excel opens Unicode school/teacher names properly
  const csvContent = `\uFEFF${csvLines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const stamp = toDateInputValue(new Date().toISOString()) || 'export';
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filePrefix}_${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function csvCell(value: string): string {
  const normalized = String(value ?? '').replace(/"/g, '""');
  return `"${normalized}"`;
}
