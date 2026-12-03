import { sanitizeSpreadsheetCell } from "./sanitize";

/**
 * Exports an array of flat row objects to a genuine .xlsx file using ExcelJS
 * loaded dynamically on demand (keeps ~1.2 MB ExcelJS out of the initial page bundle).
 */
export async function exportRowsToExcel(
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName: string,
): Promise<void> {
  const ExcelJSModule = await import("exceljs");
  const ExcelJS = ExcelJSModule.default || ExcelJSModule;
  const workbook = new ExcelJS.Workbook();
  const safeSheetName = sheetName.replace(/[\\/*?:[\]]/g, "_").slice(0, 31) || "Sheet1";
  const worksheet = workbook.addWorksheet(safeSheetName);

  if (rows.length > 0) {
    const headers = Object.keys(rows[0]);
    worksheet.columns = headers.map((header) => {
      const maxCellLen = rows.reduce((max, row) => {
        const len = String(row[header] ?? "").length;
        return Math.max(max, len);
      }, header.length);
      return {
        header,
        key: header,
        width: Math.min(Math.max(maxCellLen + 4, 12), 50),
      };
    });

    for (const row of rows) {
      const sanitizedRow: Record<string, unknown> = {};
      for (const header of headers) {
        const val = row[header];
        sanitizedRow[header] =
          typeof val === "number" || typeof val === "boolean"
            ? val
            : sanitizeSpreadsheetCell(val);
      }
      worksheet.addRow(sanitizedRow);
    }

    worksheet.getRow(1).font = { bold: true };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  link.style.visibility = "hidden";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
