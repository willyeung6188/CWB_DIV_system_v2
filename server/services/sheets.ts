export const isGoogleSheetsConfigured = (): boolean => {
  return Boolean(
    (process.env.GOOGLE_SHEETS_ID || "").trim() &&
      (process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || "").trim() &&
      (process.env.GOOGLE_PRIVATE_KEY || "").trim(),
  );
};
