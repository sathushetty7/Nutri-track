import { formatLocalDateString } from "@/lib/utils";

export interface DailyHydrationLog {
  date: string;
  intakeMl: number;
  targetMl: number;
}

const HYDRATION_STORAGE_PREFIX = "nutritrack_hydration_v1";
const DEFAULT_TARGET_ML = 2500;

function getStorageKey(userId: string): string {
  return `${HYDRATION_STORAGE_PREFIX}_${userId}`;
}

function readAllHydration(userId: string): Record<string, DailyHydrationLog> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, DailyHydrationLog>;
  } catch {
    return {};
  }
}

function writeAllHydration(userId: string, data: Record<string, DailyHydrationLog>): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(getStorageKey(userId), JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function getHydrationForDate(
  userId: string,
  date: string = formatLocalDateString()
): DailyHydrationLog {
  const all = readAllHydration(userId);
  return (
    all[date] || {
      date,
      intakeMl: 0,
      targetMl: DEFAULT_TARGET_ML,
    }
  );
}

export function addHydrationMl(
  userId: string,
  deltaMl: number,
  date: string = formatLocalDateString()
): DailyHydrationLog {
  const all = readAllHydration(userId);
  const current = all[date] || {
    date,
    intakeMl: 0,
    targetMl: DEFAULT_TARGET_ML,
  };

  const updated: DailyHydrationLog = {
    ...current,
    intakeMl: Math.max(0, Math.min(8000, current.intakeMl + deltaMl)),
  };

  all[date] = updated;
  writeAllHydration(userId, all);
  return updated;
}

export function updateHydrationTarget(
  userId: string,
  targetMl: number,
  date: string = formatLocalDateString()
): DailyHydrationLog {
  const all = readAllHydration(userId);
  const current = all[date] || {
    date,
    intakeMl: 0,
    targetMl: DEFAULT_TARGET_ML,
  };

  const updated: DailyHydrationLog = {
    ...current,
    targetMl: Math.max(1000, Math.min(6000, Math.round(targetMl))),
  };

  all[date] = updated;
  writeAllHydration(userId, all);
  return updated;
}
