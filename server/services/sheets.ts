import { google } from "googleapis";
import { sanitizeSingleLine } from "../utils/security";

const SPREADSHEET_ID = process.env.GOOGLE_SHEETS_ID || "";
const GOOGLE_SERVICE_ACCOUNT_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const GOOGLE_PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, "\n");

const sheets = google.sheets("v4");

export const isGoogleSheetsConfigured = (): boolean =>
  Boolean(SPREADSHEET_ID && GOOGLE_SERVICE_ACCOUNT_EMAIL && GOOGLE_PRIVATE_KEY);

const getSheetsClient = async () => {
  if (!isGoogleSheetsConfigured()) {
    console.warn("Google Sheets configuration missing. Backup disabled.");
    return null;
  }

  const auth = new google.auth.JWT({
    email: GOOGLE_SERVICE_ACCOUNT_EMAIL,
    key: GOOGLE_PRIVATE_KEY,
    scopes: ["https://www.googleapis.com/auth/spreadsheets"],
  });

  await auth.authorize();
  return auth;
};

export async function appendToSheet(values: any[], sheetName: string = "Records") {
  const auth = await getSheetsClient();
  if (!auth) return;

  if (!/^[A-Za-z0-9_ -]{1,50}$/.test(sheetName)) {
    throw new Error("Invalid sheetName");
  }
  const safeValues = values.slice(0, 50).map((v) => sanitizeSingleLine(v, 500));

  await sheets.spreadsheets.values.append({
    auth,
    spreadsheetId: SPREADSHEET_ID,
    range: `${sheetName}!A:Z`,
    valueInputOption: "RAW",
    requestBody: {
      values: [safeValues],
    },
  });
  console.log(`Successfully backed up to sheet: ${sheetName}`);
}
