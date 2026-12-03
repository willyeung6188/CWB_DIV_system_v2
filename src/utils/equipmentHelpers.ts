import { Timestamp } from "firebase/firestore";
import { format, startOfDay, parseISO, isBefore, isSameDay } from "date-fns";
import { Accessory } from "../types";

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
