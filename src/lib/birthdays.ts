import type {
  FamilyBirthday,
  FamilyMemberWithProfile,
  Language,
} from "@/types/database";

export interface UnifiedBirthday {
  id: string;
  source: "member" | "custom";
  sourceId: string;
  name: string;
  birthday: string; // YYYY-MM-DD
  relationship?: string | null;
  avatarUrl?: string | null;
  month: number; // 1-12
  day: number; // 1-31
  birthYear: number;
  nextOccurrence: Date;
  nextDateKey: string; // YYYY-MM-DD
  daysUntil: number;
  turningAge: number;
}

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseBirthdayRecord(
  id: string,
  source: "member" | "custom",
  sourceId: string,
  name: string,
  birthday: string,
  todayRef: Date,
  extra?: { relationship?: string | null; avatarUrl?: string | null }
): UnifiedBirthday | null {
  const parts = birthday.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return null;
  }
  const [birthYear, month, day] = parts;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const todayStart = new Date(
    todayRef.getFullYear(),
    todayRef.getMonth(),
    todayRef.getDate()
  );

  let nextYear = todayStart.getFullYear();
  let candidate = new Date(nextYear, month - 1, day);
  if (candidate < todayStart) {
    nextYear += 1;
    candidate = new Date(nextYear, month - 1, day);
  }

  const diffMs = candidate.getTime() - todayStart.getTime();
  const daysUntil = Math.round(diffMs / (1000 * 60 * 60 * 24));
  const turningAge = Math.max(0, nextYear - birthYear);

  return {
    id,
    source,
    sourceId,
    name,
    birthday,
    relationship: extra?.relationship ?? null,
    avatarUrl: extra?.avatarUrl ?? null,
    month,
    day,
    birthYear,
    nextOccurrence: candidate,
    nextDateKey: toDateKey(candidate),
    daysUntil,
    turningAge,
  };
}

export function buildUnifiedBirthdays(
  members: FamilyMemberWithProfile[],
  customBirthdays: FamilyBirthday[],
  todayRef: Date = new Date()
): UnifiedBirthday[] {
  const list: UnifiedBirthday[] = [];

  for (const m of members) {
    if (!m.birthday) continue;
    const name =
      m.profile?.full_name || m.profile?.email?.split("@")[0] || "Member";
    const parsed = parseBirthdayRecord(
      `member-${m.id}`,
      "member",
      m.id,
      name,
      m.birthday,
      todayRef,
      { avatarUrl: m.profile?.avatar_url }
    );
    if (parsed) list.push(parsed);
  }

  for (const b of customBirthdays) {
    const parsed = parseBirthdayRecord(
      `custom-${b.id}`,
      "custom",
      b.id,
      b.full_name,
      b.birthday,
      todayRef,
      { relationship: b.relationship }
    );
    if (parsed) list.push(parsed);
  }

  return list.sort((a, b) => a.daysUntil - b.daysUntil);
}

export function formatBirthdayCountdown(
  daysUntil: number,
  language: Language
): string {
  if (daysUntil === 0) return language === "es" ? "¡Hoy!" : "Today!";
  if (daysUntil === 1) return language === "es" ? "Mañana" : "Tomorrow";
  return language === "es" ? `En ${daysUntil} días` : `In ${daysUntil} days`;
}

export function getBirthdaysForYearRange(
  birthdays: UnifiedBirthday[],
  rangeStart: Date,
  rangeEnd: Date
): { dateKey: string; birthday: UnifiedBirthday; turningAge: number }[] {
  const result: {
    dateKey: string;
    birthday: UnifiedBirthday;
    turningAge: number;
  }[] = [];

  const startYear = rangeStart.getFullYear();
  const endYear = rangeEnd.getFullYear();

  for (const b of birthdays) {
    for (let yr = startYear; yr <= endYear; yr++) {
      const dt = new Date(yr, b.month - 1, b.day);
      if (dt >= rangeStart && dt <= rangeEnd) {
        result.push({
          dateKey: toDateKey(dt),
          birthday: b,
          turningAge: Math.max(0, yr - b.birthYear),
        });
      }
    }
  }
  return result;
}
