/**
 * Generates an auditor-ready CSV string with standard header metadata:
 * - Report Name
 * - Date Range
 * - Generated Timestamp
 * - Column Headers
 * - Data Rows
 * - Optional Totals Row
 */
export function buildAuditorCsv(options: {
  reportName: string;
  dateRange: string;
  generatedAt?: Date;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
  totalsRow?: (string | number | boolean | null | undefined)[];
}): string {
  const timestamp = options.generatedAt ?? new Date();
  const escapeCsv = (val: string | number | boolean | null | undefined): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [];
  lines.push(`Report Name: ${escapeCsv(options.reportName)}`);
  lines.push(`Date Range: ${escapeCsv(options.dateRange)}`);
  lines.push(`Generated At: ${timestamp.toISOString()}`);
  lines.push(''); // Blank separator line
  lines.push(options.headers.map(escapeCsv).join(','));

  for (const row of options.rows) {
    lines.push(row.map(escapeCsv).join(','));
  }

  if (options.totalsRow) {
    lines.push(options.totalsRow.map(escapeCsv).join(','));
  }

  return lines.join('\r\n');
}
