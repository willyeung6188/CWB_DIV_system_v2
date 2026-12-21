import { Timestamp } from "firebase/firestore";
import {
  addDays,
  differenceInCalendarDays,
  format,
  isBefore,
  isSameDay,
  parseISO,
  startOfDay,
} from "date-fns";
import { Accessory } from "../types";

export const EQUIPMENT_RETURN_GRACE_DAYS = 7;

export interface EquipmentReturnDeadlineInfo {
  dutyDateStr: string;
  deadlineStr: string;
  daysRemaining: number;
}

/**
 * Computes the 7-day return deadline based on the borrowed item's duty date.
 * daysRemaining: 0 = due today, < 0 = overdue, > 0 = not yet due.
 */
export const getEquipmentReturnDeadline = (
  dutyDate?: string | null,
  today: Date = new Date(),
): EquipmentReturnDeadlineInfo | null => {
  const cleanDate = (dutyDate || "").trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;
  try {
    const parsed = parseISO(cleanDate);
    if (Number.isNaN(parsed.getTime())) return null;
    const deadline = startOfDay(addDays(parsed, EQUIPMENT_RETURN_GRACE_DAYS));
    const deadlineStr = format(deadline, "yyyy-MM-dd");
    const daysRemaining = differenceInCalendarDays(deadline, startOfDay(today));
    return { dutyDateStr: cleanDate, deadlineStr, daysRemaining };
  } catch {
    return null;
  }
};

export const formatDateTime = (date: any): string => {
  if (!date) return "-";
  try {
    let d: Date;
    if (date instanceof Timestamp) {
      d = date.toDate();
    } else if (date && typeof date.toDate === "function") {
      d = date.toDate();
    } else if (typeof date === "string" || typeof date === "number") {
      d = new Date(date);
    } else if (date instanceof Date) {
      d = date;
    } else if (date && typeof date.seconds === "number") {
      d = new Date(date.seconds * 1000);
    } else {
      d = new Date(date);
    }

    if (isNaN(d.getTime())) return String(date);
    return format(d, "yyyy-MM-dd HH:mm:ss");
  } catch {
    return String(date);
  }
};

export const checkMaintenanceNeeded = (
  accessories: Accessory[] | undefined | null,
): boolean => {
  if (!accessories || accessories.length === 0) return false;

  const today = startOfDay(new Date());
  return accessories.some((acc) => {
    if (!acc.expiryDate) return false;
    try {
      const expiryDate = parseISO(acc.expiryDate);
      return isBefore(expiryDate, today) || isSameDay(expiryDate, today);
    } catch {
      return false;
    }
  });
};
