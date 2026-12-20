import { addDays, format, parseISO } from "date-fns";
import Papa from "papaparse";
import { Duty } from "../types";

export interface ParsedDutyImportRow {
  rowNumber: number;
  title: string;
  date: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isOvernight: boolean;
  location: string;
  requiredCount: number;
  dutyNo: string;
  requestNo: string;
  organiser: string;
  divisions: string;
  isMultiDivision: boolean;
  remarks: string;
  isPast: boolean;
  isDuplicate: boolean;
  selected: boolean;
}

export interface DutyImportParseResult {
  totalRows: number;
  ignoredNotAssigned: number;
  ignoredNonCwb: number;
  invalidRows: number;
  rows: ParsedDutyImportRow[];
}

const normalizeText = (raw: string): string =>
  raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

const extractCellValue = (val: unknown): unknown => {
  if (val === null || val === undefined) return "";
  if (typeof val === "object" && !(val instanceof Date)) {
    const obj = val as Record<string, unknown>;
    if (Array.isArray(obj.richText)) {
      return obj.richText
        .map((part: any) => String(part?.text ?? ""))
        .join("");
    }
    if ("result" in obj && obj.result !== undefined) {
      return extractCellValue(obj.result);
    }
    if ("text" in obj && obj.text !== undefined) {
      return obj.text;
    }
  }
  return val;
};

const extractCellText = (val: unknown): string => {
  const unwrapped = extractCellValue(val);
  if (unwrapped === null || unwrapped === undefined) return "";
  if (unwrapped instanceof Date) {
    if (Number.isNaN(unwrapped.getTime())) return "";
    return format(unwrapped, "yyyy-MM-dd HH:mm");
  }
  return normalizeText(String(unwrapped));
};

const excelSerialToDate = (serial: number): Date | null => {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const utcMs = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(utcMs);
  return Number.isNaN(d.getTime()) ? null : d;
};

const parseDutyDate = (val: unknown): string | null => {
  const unwrapped = extractCellValue(val);
  if (unwrapped instanceof Date) {
    if (Number.isNaN(unwrapped.getTime())) return null;
    return format(unwrapped, "yyyy-MM-dd");
  }
  if (typeof unwrapped === "number" && unwrapped > 1) {
    const d = excelSerialToDate(unwrapped);
    if (!d) return null;
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    const dd = String(d.getUTCDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }
  const text = extractCellText(unwrapped);
  const match = text.match(/(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/);
  if (!match) return null;
  const yyyy = match[1];
  const mm = match[2].padStart(2, "0");
  const dd = match[3].padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
};

const parseDutyTime = (val: unknown): string | null => {
  const unwrapped = extractCellValue(val);
  if (unwrapped instanceof Date) {
    if (Number.isNaN(unwrapped.getTime())) return null;
    const hh = String(unwrapped.getHours()).padStart(2, "0");
    const min = String(unwrapped.getMinutes()).padStart(2, "0");
    return `${hh}:${min}`;
  }
  if (typeof unwrapped === "number" && unwrapped >= 0 && unwrapped < 1) {
    const totalMinutes = Math.round(unwrapped * 24 * 60) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const min = String(totalMinutes % 60).padStart(2, "0");
    return `${hh}:${min}`;
  }
  const text = extractCellText(unwrapped);
  const match = text.match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hhNum = Number(match[1]);
  const minNum = Number(match[2]);
  if (hhNum < 0 || hhNum > 23 || minNum < 0 || minNum > 59) return null;
  return `${String(hhNum).padStart(2, "0")}:${String(minNum).padStart(2, "0")}`;
};

const parseHeadcount = (val: unknown): number => {
  const text = extractCellText(val);
  const num = Number.parseInt(text, 10);
  if (!Number.isFinite(num) || num < 0) return 0;
  return num;
};

const findHeaderRow = (
  matrix: unknown[][],
): { headerIdx: number; colMap: Record<string, number> } | null => {
  const maxScan = Math.min(matrix.length, 5);
  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i] || [];
    const colMap: Record<string, number> = {};
    row.forEach((cell, cIdx) => {
      const key = extractCellText(cell).toLowerCase();
      if (key) {
        colMap[key] = cIdx;
      }
    });
    if (
      "assignment status" in colMap &&
      "duty date" in colMap &&
      "duty name" in colMap
    ) {
      return { headerIdx: i, colMap };
    }
  }
  return null;
};

export async function parseDutySpreadsheet(
  file: File,
  existingDuties: Duty[],
  todayStr: string,
): Promise<DutyImportParseResult> {
  const lowerName = file.name.toLowerCase();
  let matrix: unknown[][] = [];

  if (lowerName.endsWith(".csv")) {
    const csvText = await file.text();
    const parsed = Papa.parse<string[]>(csvText, {
      header: false,
      skipEmptyLines: true,
    });
    if (parsed.errors && parsed.errors.length > 0 && !parsed.data.length) {
      throw new Error("CSV 解析失敗，請確認檔案格式正確。");
    }
    matrix = parsed.data;
  } else if (lowerName.endsWith(".xlsx")) {
    const ExcelJSModule = await import("exceljs");
    const ExcelJS = ExcelJSModule.default || ExcelJSModule;
    const workbook = new ExcelJS.Workbook();
    const buffer = await file.arrayBuffer();
    await workbook.xlsx.load(buffer);
    const worksheet = workbook.worksheets[0];
    if (!worksheet) {
      throw new Error("Excel 檔案中沒有工作表。");
    }
    worksheet.eachRow({ includeEmpty: false }, (row) => {
      const rowValues: unknown[] = [];
      const colCount = Math.max(row.cellCount, row.actualCellCount);
      for (let c = 1; c <= colCount; c++) {
        rowValues.push(row.getCell(c).value);
      }
      matrix.push(rowValues);
    });
  } else {
    throw new Error("僅支援上傳 .xlsx 或 .csv 檔案。");
  }

  const headerInfo = findHeaderRow(matrix);
  if (!headerInfo) {
    throw new Error(
      "找不到必要的標題欄位（Assignment Status、Duty Date、Duty Name），請確認使用正確的值勤 Excel/CSV 格式。",
    );
  }

  const { headerIdx, colMap } = headerInfo;
  const getCell = (row: unknown[], key: string): unknown => {
    const idx = colMap[key];
    return idx !== undefined ? row[idx] : "";
  };

  let totalRows = 0;
  let ignoredNotAssigned = 0;
  let ignoredNonCwb = 0;
  let invalidRows = 0;
  const rows: ParsedDutyImportRow[] = [];

  for (let rIdx = headerIdx + 1; rIdx < matrix.length; rIdx++) {
    const rawRow = matrix[rIdx];
    if (!rawRow || rawRow.every((c) => extractCellText(c) === "")) continue;
    totalRows += 1;

    const assignmentStatus = extractCellText(
      getCell(rawRow, "assignment status"),
    ).toLowerCase();
    if (assignmentStatus !== "assigned") {
      ignoredNotAssigned += 1;
      continue;
    }

    const divRaw = extractCellText(getCell(rawRow, "div."));
    const divTokens = divRaw
      .split(/[,;/\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (!divTokens.includes("CWB")) {
      ignoredNonCwb += 1;
      continue;
    }

    const date = parseDutyDate(getCell(rawRow, "duty date"));
    const startTime = parseDutyTime(getCell(rawRow, "time from"));
    const endTime = parseDutyTime(getCell(rawRow, "time to"));
    const rawTitle = extractCellText(getCell(rawRow, "duty name"));
    if (!date || !startTime || !endTime || !rawTitle) {
      invalidRows += 1;
      continue;
    }

    const isOvernight = endTime <= startTime;
    const endDate = isOvernight
      ? format(addDays(parseISO(date), 1), "yyyy-MM-dd")
      : date;

    const title = rawTitle.slice(0, 150);
    const location = (extractCellText(getCell(rawRow, "location")) || "-").slice(
      0,
      200,
    );
    const dutyNo = extractCellText(getCell(rawRow, "duty no."));
    const requestNo = extractCellText(getCell(rawRow, "request no."));
    const organiser = extractCellText(getCell(rawRow, "organiser"));
    const ambulance = extractCellText(getCell(rawRow, "ambulance assigned"));
    const minCnt = parseHeadcount(getCell(rawRow, "hd cnt (min)"));
    const maxCnt = parseHeadcount(getCell(rawRow, "hd cnt (max)"));
    const isMultiDivision = divTokens.length > 1;
    // Do not import total required headcount for multi-division duties; leave as 0 (TBD) to fill in later.
    const requiredCount = isMultiDivision
      ? 0
      : minCnt >= 1
        ? Math.min(200, minCnt)
        : maxCnt >= 1
          ? Math.min(200, maxCnt)
          : 0;
    const remarkParts: string[] = [];
    if (dutyNo) remarkParts.push(`Duty No.: ${dutyNo}`);
    if (requestNo) remarkParts.push(`Request: ${requestNo}`);
    if (organiser) remarkParts.push(`主辦: ${organiser}`);
    if (isMultiDivision) remarkParts.push(`支隊: ${divTokens.join(", ")}`);
    if (ambulance) remarkParts.push(`救護車: ${ambulance}`);
    const remarks = remarkParts.join(" | ").slice(0, 1000);

    const isDuplicate = existingDuties.some((existing) => {
      if (dutyNo && (existing.remarks || "").includes(dutyNo)) return true;
      return (
        existing.date === date &&
        existing.startTime === startTime &&
        (existing.title || "").trim().toLowerCase() === title.toLowerCase()
      );
    });

    const isPast = endDate < todayStr;

    rows.push({
      rowNumber: rIdx + 1,
      title,
      date,
      endDate,
      startTime,
      endTime,
      isOvernight,
      location,
      requiredCount,
      dutyNo,
      requestNo,
      organiser,
      divisions: divTokens.join(", "),
      isMultiDivision,
      remarks,
      isPast,
      isDuplicate,
      selected: !isDuplicate && !isPast,
    });
  }

  return {
    totalRows,
    ignoredNotAssigned,
    ignoredNonCwb,
    invalidRows,
    rows,
  };
}
