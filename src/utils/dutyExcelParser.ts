import { addDays, format, parseISO } from "date-fns";
import Papa from "papaparse";
import { Duty, DutyAssignedMember, UserProfile } from "../types";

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
  he2Divisions: string[];
  isMultiDivision: boolean;
  remarks: string;
  isPast: boolean;
  isDuplicate: boolean;
  existingDutyId: string | null;
  existingAssignedCount: number;
  existingRemarks: string;
  hasLegacyDivisionRemark: boolean;
  missingDivisionRemark: boolean;
  rawMpValues: string[];
  matchedMembers: DutyAssignedMember[];
  unmatchedMpValues: string[];
  hasMpInput: boolean;
  hasRosterChanges: boolean;
  canUpdateRoster: boolean;
  selected: boolean;
}

export interface DutyImportParseResult {
  totalRows: number;
  ignoredNotAssigned: number;
  ignoredNonCwb: number;
  invalidRows: number;
  mpColumnLabels: string[];
  rows: ParsedDutyImportRow[];
}

const normalizeText = (raw: string): string =>
  raw.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();

export const JOINT_DIVISION_CODES = [
  "CONF",
  "CAD",
  "CWB",
  "SCAA",
  "WCD",
] as const;

const LEGACY_DIVISION_REMARK_RE = /(?:^|\s*\|\s*)支隊:\s*[^|\n]+/g;
const DUTY_NO_REMARK_RE = /(?:^|\s*\|\s*)Duty\s*No\.?:\s*[^|\r\n]+/gim;
const DUTY_NO_EXTRACT_RE = /\bDuty\s*No\.?:\s*([^|\r\n]+)/i;

export const preserveHiddenDutyNoRemark = (
  existingRemarks: string | undefined,
  nextRemarks: string,
): string => {
  const cleanedNext = (nextRemarks || "").trim();
  if (!existingRemarks || DUTY_NO_EXTRACT_RE.test(cleanedNext)) {
    return cleanedNext.slice(0, 1000);
  }
  const match = existingRemarks.match(DUTY_NO_EXTRACT_RE);
  if (!match) return cleanedNext.slice(0, 1000);
  const dutyNoTag = `Duty No.: ${match[1].trim()}`;
  return (cleanedNext ? `${dutyNoTag} | ${cleanedNext}` : dutyNoTag).slice(
    0,
    1000,
  );
};

export const extractHe2DivisionCodes = (text?: string): string[] => {
  if (!text) return [];
  const upper = text.toUpperCase();
  const tokens = new Set(upper.match(/\b[A-Z]+\b/g) || []);
  return JOINT_DIVISION_CODES.filter((code) => tokens.has(code));
};

export const upsertDivisionRemark = (
  remarks: string,
  divisions: string[],
): string => {
  const base = (remarks || "")
    .replace(LEGACY_DIVISION_REMARK_RE, "")
    .replace(/^\s*\|\s*/, "")
    .replace(/\s*\|\s*$/, "")
    .replace(/\s*\|\s*\|\s*/g, " | ")
    .trim();
  const ordered = extractHe2DivisionCodes(divisions.join(", "));
  if (ordered.length === 0) return base.slice(0, 1000);
  const tag = `支隊: ${ordered.join(", ")}`;
  return (base ? `${base} | ${tag}` : tag).slice(0, 1000);
};

export const isJointDivisionDuty = (
  duty: Pick<Duty, "isJointDuty" | "remarks">,
): boolean => {
  if (duty.isJointDuty) return true;
  const match = /(?:^|\|\s*)支隊:\s*([^|\r\n]+)/i.exec(duty.remarks || "");
  if (!match) return false;
  const value = match[1].trim().toUpperCase();
  return value.length > 0 && value !== "CWB";
};

export const formatDutyRemarksForDisplay = (remarks?: string): string => {
  if (!remarks) return "";
  return remarks
    .replace(DUTY_NO_REMARK_RE, "")
    .replace(LEGACY_DIVISION_REMARK_RE, (match) => {
      const codes = extractHe2DivisionCodes(match);
      if (codes.length === 0) return "";
      const leadingSep = /^\s*\|/.test(match) ? " | " : "";
      return `${leadingSep}支隊: ${codes.join(", ")}`;
    })
    .replace(/^[ \t]*\|[ \t]*/gm, "")
    .replace(/[ \t]*\|[ \t]*$/gm, "")
    .replace(/[ \t]*\|[ \t]*\|[ \t]*/g, " | ")
    .replace(/\r?\n{2,}/g, "\n")
    .trim();
};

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

const MP_PLACEHOLDERS = new Set([
  "-",
  "--",
  "—",
  "N/A",
  "NA",
  "NIL",
  "TBC",
  "TBD",
  "NONE",
  "無",
]);

const normalizeName = (str: string): string =>
  str
    .toUpperCase()
    .replace(/[^A-Z0-9\u4e00-\u9fff]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const normalizeMemberNo = (str: string): string =>
  str.trim().replace(/^0+(?=\d)/, "");

const stripRankPrefix = (str: string): string =>
  str
    .trim()
    .replace(
      /^(?:\[?(?:ASUPT(?:\([A-Z]+\))?|SUPT|SAO(?:\([A-Z]+\))?|DSVP|DP|CP|SGT|CPL|DNO|AMO|SO|DO|NO|M|O)\]?[\s\-·:]+)+/i,
      "",
    )
    .trim();

const matchUserFromMpCell = (
  rawValue: string,
  activeUsers: UserProfile[],
): UserProfile | null => {
  const raw = normalizeText(rawValue);
  if (!raw) return null;
  if (MP_PLACEHOLDERS.has(raw.toUpperCase())) return null;

  // 1. Pure digits -> exact memberNumber match
  if (/^\d+$/.test(raw)) {
    const targetNo = normalizeMemberNo(raw);
    const matches = activeUsers.filter(
      (u) => u.memberNumber && normalizeMemberNo(u.memberNumber) === targetNo,
    );
    return matches.length === 1 ? matches[0] : null;
  }

  // 2. Email -> exact case-insensitive match
  if (raw.includes("@")) {
    const lower = raw.toLowerCase();
    const matches = activeUsers.filter(
      (u) => u.email && u.email.trim().toLowerCase() === lower,
    );
    return matches.length === 1 ? matches[0] : null;
  }

  const stripped = stripRankPrefix(raw);
  const rawNorm = normalizeName(raw);
  const strippedNorm = normalizeName(stripped);
  const nameTokens = strippedNorm.split(" ").filter(Boolean);

  // 3. Embedded member number (e.g. "CPL 4821", "M4671", "YEUNG KING LAM (4821)")
  const digitRuns = raw.match(/\d+/g);
  if (digitRuns && digitRuns.length > 0) {
    const digitSet = new Set(digitRuns.map((d) => normalizeMemberNo(d)));
    const matches = activeUsers.filter(
      (u) => u.memberNumber && digitSet.has(normalizeMemberNo(u.memberNumber)),
    );
    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      const disambiguated = matches.filter((u) => {
        const uNameNorm = normalizeName(u.displayName || "");
        if (!uNameNorm) return false;
        const uTokens = uNameNorm.split(" ").filter(Boolean);
        return nameTokens.some(
          (tok) =>
            !/^\d+$/.test(tok) &&
            uTokens.some(
              (ut) => ut === tok || (tok.length >= 2 && ut.startsWith(tok)),
            ),
        );
      });
      if (disambiguated.length === 1) return disambiguated[0];
    }
  }

  // 4. Exact normalized displayName match
  if (rawNorm || strippedNorm) {
    const exactMatches = activeUsers.filter((u) => {
      const uNorm = normalizeName(u.displayName || "");
      return Boolean(uNorm) && (uNorm === rawNorm || uNorm === strippedNorm);
    });
    if (exactMatches.length === 1) return exactMatches[0];
  }

  // 5. Unique token-subset name match (length without spaces >= 3)
  const strippedCompactLen = strippedNorm.replace(/\s+/g, "").length;
  if (nameTokens.length > 0 && strippedCompactLen >= 3) {
    const subsetMatches = activeUsers.filter((u) => {
      const uNorm = normalizeName(u.displayName || "");
      if (!uNorm) return false;
      const uTokens = uNorm.split(" ").filter(Boolean);
      return nameTokens.every((tok) =>
        uTokens.some(
          (ut) => ut === tok || (tok.length >= 2 && ut.startsWith(tok)),
        ),
      );
    });
    if (subsetMatches.length === 1) return subsetMatches[0];
  }

  return null;
};

interface MpColumnDef {
  label: string;
  order: number;
  colIdx: number;
}

const findHeaderRow = (
  matrix: unknown[][],
): {
  headerIdx: number;
  colMap: Record<string, number>;
  mpColumns: MpColumnDef[];
} | null => {
  const maxScan = Math.min(matrix.length, 5);
  for (let i = 0; i < maxScan; i++) {
    const row = matrix[i] || [];
    const colMap: Record<string, number> = {};
    const mpColumns: MpColumnDef[] = [];
    row.forEach((cell, cIdx) => {
      const text = extractCellText(cell);
      const key = text.toLowerCase();
      if (key) {
        colMap[key] = cIdx;
        const mpMatch = text.match(/^mp\s*(\d+)$/i);
        if (mpMatch) {
          const order = Number.parseInt(mpMatch[1], 10);
          mpColumns.push({
            label: `MP${order}`,
            order,
            colIdx: cIdx,
          });
        }
      }
    });
    if (
      "assignment status" in colMap &&
      "duty date" in colMap &&
      "duty name" in colMap
    ) {
      mpColumns.sort((a, b) => a.order - b.order);
      return { headerIdx: i, colMap, mpColumns };
    }
  }
  return null;
};

export async function parseDutySpreadsheet(
  file: File,
  existingDuties: Duty[],
  activeUsers: UserProfile[],
  todayStr: string,
): Promise<DutyImportParseResult> {
  const enabledUsers = activeUsers.filter((u) => !u.disabled);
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
      const colCount = Math.max(
        row.cellCount,
        row.actualCellCount,
        worksheet.columnCount,
      );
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

  const { headerIdx, colMap, mpColumns } = headerInfo;
  const mpColumnLabels = mpColumns.map((col) => col.label);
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
    const parsedRequiredCount = isMultiDivision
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
    if (ambulance) remarkParts.push(`救護車: ${ambulance}`);
    const he2Divisions = extractHe2DivisionCodes(divRaw);
    if (isMultiDivision && he2Divisions.length > 0) {
      remarkParts.push(`支隊: ${he2Divisions.join(", ")}`);
    }
    const remarks = remarkParts.join(" | ").slice(0, 1000);

    // Parse MP1..MPn manpower assignments
    const rawMpValues: string[] = [];
    const matchedMembers: DutyAssignedMember[] = [];
    const unmatchedMpValues: string[] = [];
    const seenMatchedUids = new Set<string>();

    for (const mpCol of mpColumns) {
      const cellText = extractCellText(rawRow[mpCol.colIdx]);
      if (!cellText || MP_PLACEHOLDERS.has(cellText.toUpperCase())) continue;
      rawMpValues.push(cellText);
      const matchedUser = matchUserFromMpCell(cellText, enabledUsers);
      if (matchedUser) {
        if (!seenMatchedUids.has(matchedUser.uid)) {
          seenMatchedUids.add(matchedUser.uid);
          matchedMembers.push({
            uid: matchedUser.uid,
            displayName: matchedUser.displayName || "",
            rank: (matchedUser.rank || "").toUpperCase(),
            memberNumber: matchedUser.memberNumber || "",
          });
        }
      } else {
        unmatchedMpValues.push(cellText);
      }
    }

    const matchedExisting = existingDuties.find((existing) => {
      if (dutyNo && (existing.remarks || "").includes(dutyNo)) return true;
      return (
        existing.date === date &&
        existing.startTime === startTime &&
        (existing.title || "").trim().toLowerCase() === title.toLowerCase()
      );
    });

    const isDuplicate = Boolean(matchedExisting);
    const existingDutyId = matchedExisting ? matchedExisting.id : null;
    const existingAssignedIds = matchedExisting
      ? matchedExisting.assignedMemberIds &&
        matchedExisting.assignedMemberIds.length > 0
        ? matchedExisting.assignedMemberIds
        : (matchedExisting.assignedMembers || []).map((m) => m.uid)
      : [];
    const existingAssignedCount = matchedExisting
      ? (matchedExisting.assignedMembers || []).length
      : 0;
    const existingRemarks = matchedExisting ? matchedExisting.remarks || "" : "";
    const existingHe2 = extractHe2DivisionCodes(existingRemarks);
    const hasLegacyDivisionRemark = Boolean(
      matchedExisting &&
        /(?:^|\|\s*)支隊:\s*/.test(existingRemarks) &&
        existingHe2.length === 0,
    );
    const missingDivisionRemark = Boolean(
      matchedExisting &&
        isMultiDivision &&
        he2Divisions.length > 0 &&
        existingHe2.join(",") !== he2Divisions.join(","),
    );

    // Preserve existing requiredCount (> 0) so re-uploading a multi-division Excel won't overwrite manually set headcount.
    const requiredCount =
      matchedExisting && (matchedExisting.requiredCount || 0) > 0
        ? matchedExisting.requiredCount
        : parsedRequiredCount;

    const existingIdsSorted = [...new Set(existingAssignedIds)].sort().join(",");
    const incomingIdsSorted = [...new Set(matchedMembers.map((m) => m.uid))]
      .sort()
      .join(",");

    const hasMpInput = rawMpValues.length > 0;
    const hasRosterChanges =
      existingDutyId !== null &&
      matchedMembers.length > 0 &&
      existingIdsSorted !== incomingIdsSorted;
    const canUpdateRoster = hasRosterChanges || missingDivisionRemark;

    const isPast = endDate < todayStr;
    const selected = existingDutyId
      ? canUpdateRoster && !isPast
      : !isPast;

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
      he2Divisions,
      isMultiDivision,
      remarks,
      isPast,
      isDuplicate,
      existingDutyId,
      existingAssignedCount,
      existingRemarks,
      hasLegacyDivisionRemark,
      missingDivisionRemark,
      rawMpValues,
      matchedMembers,
      unmatchedMpValues,
      hasMpInput,
      hasRosterChanges,
      canUpdateRoster,
      selected,
    });
  }

  return {
    totalRows,
    ignoredNotAssigned,
    ignoredNonCwb,
    invalidRows,
    mpColumnLabels,
    rows,
  };
}
