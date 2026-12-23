/**
 * Centralized frontend configuration constants.
 * Sensitive or environment-specific overrides should be provided via VITE_* env vars.
 */

export const DEFAULT_VOUCHER_RECIPIENT_EMAIL = (
  import.meta.env.VITE_VOUCHER_RECIPIENT_EMAIL || "yklam121159@gmail.com"
).trim();

/** Number of days in the past included in the real-time duties listener. */
export const DUTIES_REALTIME_LOOKBACK_DAYS = 45;

/** Page size for on-demand past duties queries. */
export const PAST_DUTIES_PAGE_SIZE = 200;

/** Page size for on-demand admin borrowing history queries. */
export const ADMIN_RECORDS_PAGE_SIZE = 300;

/** Maximum number of recent duty requests kept in the manager real-time listener (pending requests are always all live). */
export const MANAGER_RECENT_REQUESTS_LIMIT = 150;
