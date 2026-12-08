"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Edit3,
  Loader2,
  Lock,
  Plus,
  Repeat,
  Tag,
  Trash2,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  extractSupabaseError,
  isCheckConstraintError,
  isMissingColumnError,
} from "@/lib/supabase/errors";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { NoFamilyState } from "@/components/dashboard/NoFamilyState";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { useToast } from "@/components/ui/ToastProvider";
import { useConfirm } from "@/components/ui/ConfirmProvider";
import {
  COLOR_SWATCHES,
  getMemberColor,
  resolveCategoryColor,
} from "@/lib/constants";
import {
  collectHouseholdSurnames,
  extractMemberFirstName,
} from "@/lib/memberName";
import type {
  CalendarEvent,
  CalendarEventKind,
  CalendarRecurrenceRule,
  CalendarVisibility,
  FamilyCalendarCategory,
} from "@/types/database";

// Mon–Sun display order mapped to JS Date.getDay() indices (0=Sun..6=Sat)
const WEEKDAY_BUTTONS: { dayIndex: number; en: string; es: string }[] = [
  { dayIndex: 1, en: "M", es: "L" },
  { dayIndex: 2, en: "T", es: "M" },
  { dayIndex: 3, en: "W", es: "X" },
  { dayIndex: 4, en: "T", es: "J" },
  { dayIndex: 5, en: "F", es: "V" },
  { dayIndex: 6, en: "S", es: "S" },
  { dayIndex: 0, en: "S", es: "D" },
];

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function pad2(n: number) {
  return String(n).padStart(2, "0");
}

function toDateKey(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(
    date.getDate()
  )}`;
}

function toLocalTimeInput(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfSundayWeek(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay());
}

interface CalendarOccurrence {
  occurrenceKey: string;
  event: CalendarEvent;
  start: Date;
  end: Date;
}

function expandEventsForRange(
  events: CalendarEvent[],
  rangeStart: Date,
  rangeEnd: Date
): CalendarOccurrence[] {
  const result: CalendarOccurrence[] = [];

  for (const event of events) {
    const baseStart = new Date(event.start_time);
    const baseEnd = new Date(event.end_time);
    const durationMs = Math.max(0, baseEnd.getTime() - baseStart.getTime());
    const rule: CalendarRecurrenceRule = event.recurrence_rule ?? "none";
    const interval = Math.max(1, Math.floor(Number(event.recurrence_interval) || 1));

    if (rule === "none") {
      if (baseEnd >= rangeStart && baseStart <= rangeEnd) {
        result.push({
          occurrenceKey: `${event.id}_${toDateKey(baseStart)}`,
          event,
          start: baseStart,
          end: baseEnd,
        });
      }
      continue;
    }

    const hardEnd = event.recurrence_end_date
      ? (() => {
          const [y, m, d] = event.recurrence_end_date.split("-").map(Number);
          const endDate = new Date(y, m - 1, d, 23, 59, 59);
          return endDate < rangeEnd ? endDate : rangeEnd;
        })()
      : rangeEnd;

    if (baseStart > hardEnd) continue;

    const baseDay = startOfLocalDay(baseStart);
    const rangeStartDay = startOfLocalDay(rangeStart);
    const firstDay = new Date(Math.max(baseDay.getTime(), rangeStartDay.getTime()));

    if (rule === "daily") {
      const diffDays = Math.round(
        (firstDay.getTime() - baseDay.getTime()) / MS_PER_DAY
      );
      const steps = diffDays > 0 ? Math.ceil(diffDays / interval) : 0;
      const cursor = new Date(
        baseDay.getFullYear(),
        baseDay.getMonth(),
        baseDay.getDate() + steps * interval
      );
      let guard = 0;
      while (cursor <= hardEnd && guard < 120) {
        const occStart = new Date(
          cursor.getFullYear(),
          cursor.getMonth(),
          cursor.getDate(),
          baseStart.getHours(),
          baseStart.getMinutes()
        );
        if (occStart >= baseStart && occStart <= hardEnd) {
          result.push({
            occurrenceKey: `${event.id}_${toDateKey(occStart)}`,
            event,
            start: occStart,
            end: new Date(occStart.getTime() + durationMs),
          });
        }
        cursor.setDate(cursor.getDate() + interval);
        guard++;
      }
    } else if (rule === "weekly") {
      const allowedDays =
        event.recurrence_days && event.recurrence_days.length > 0
          ? new Set(event.recurrence_days)
          : new Set([baseStart.getDay()]);

      const baseWeekSun = startOfSundayWeek(baseStart);
      const cursor = new Date(firstDay);
      let guard = 0;
      while (cursor <= hardEnd && guard < 120) {
        if (allowedDays.has(cursor.getDay())) {
          const cursorWeekSun = startOfSundayWeek(cursor);
          const weeksDiff = Math.round(
            (cursorWeekSun.getTime() - baseWeekSun.getTime()) / (7 * MS_PER_DAY)
          );
          if (weeksDiff >= 0 && weeksDiff % interval === 0) {
            const occStart = new Date(
              cursor.getFullYear(),
              cursor.getMonth(),
              cursor.getDate(),
              baseStart.getHours(),
              baseStart.getMinutes()
            );
            if (occStart >= baseStart && occStart <= hardEnd) {
              result.push({
                occurrenceKey: `${event.id}_${toDateKey(occStart)}`,
                event,
                start: occStart,
                end: new Date(occStart.getTime() + durationMs),
              });
            }
          }
        }
        cursor.setDate(cursor.getDate() + 1);
        guard++;
      }
    } else if (rule === "monthly") {
      const targetDay = baseStart.getDate();
      const baseMonthIdx = baseStart.getFullYear() * 12 + baseStart.getMonth();
      const firstMonthIdx = firstDay.getFullYear() * 12 + firstDay.getMonth();
      const steps =
        firstMonthIdx > baseMonthIdx
          ? Math.floor((firstMonthIdx - baseMonthIdx) / interval)
          : 0;
      let monthIdx = baseMonthIdx + steps * interval;
      let guard = 0;
      while (guard < 12) {
        const cursorYear = Math.floor(monthIdx / 12);
        const cursorMonth = monthIdx % 12;
        const lastDayOfMonth = new Date(
          cursorYear,
          cursorMonth + 1,
          0
        ).getDate();
        const clampedDay = Math.min(targetDay, lastDayOfMonth);
        const occStart = new Date(
          cursorYear,
          cursorMonth,
          clampedDay,
          baseStart.getHours(),
          baseStart.getMinutes()
        );
        if (occStart > hardEnd) break;
        if (occStart >= baseStart && occStart >= rangeStart) {
          result.push({
            occurrenceKey: `${event.id}_${toDateKey(occStart)}`,
            event,
            start: occStart,
            end: new Date(occStart.getTime() + durationMs),
          });
        }
        monthIdx += interval;
        guard++;
      }
    } else if (rule === "yearly") {
      const targetMonth = baseStart.getMonth();
      const targetDay = baseStart.getDate();
      const baseYear = baseStart.getFullYear();
      const firstYear = firstDay.getFullYear();
      const steps =
        firstYear > baseYear
          ? Math.floor((firstYear - baseYear) / interval)
          : 0;
      let yr = baseYear + steps * interval;
      let guard = 0;
      while (guard < 6) {
        const lastDay = new Date(yr, targetMonth + 1, 0).getDate();
        const occStart = new Date(
          yr,
          targetMonth,
          Math.min(targetDay, lastDay),
          baseStart.getHours(),
          baseStart.getMinutes()
        );
        if (occStart > hardEnd) break;
        if (occStart >= baseStart && occStart >= rangeStart) {
          result.push({
            occurrenceKey: `${event.id}_${toDateKey(occStart)}`,
            event,
            start: occStart,
            end: new Date(occStart.getTime() + durationMs),
          });
        }
        yr += interval;
        guard++;
      }
    }
  }

  return result.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export default function CalendarPage() {
  const { language, t, tv, locale, formatDate, formatTime } = useLanguage();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const { profile, activeFamily, members, loadingFamilies } = useFamily();
  const autoOpenedNewRef = useRef(false);

  const today = useMemo(() => new Date(), []);
  // Full compact Month Grid open by default, with no specific day pre-filtered so All Upcoming Events show immediately
  const [expandedMonth, setExpandedMonth] = useState(true);
  const [currentMonth, setCurrentMonth] = useState<Date>(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [visibilityFilter, setVisibilityFilter] = useState<
    "all" | CalendarVisibility
  >("all");

  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [categories, setCategories] = useState<FamilyCalendarCategory[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);

  // Event / Reminder Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CalendarEvent | null>(null);
  const [eventKind, setEventKind] = useState<CalendarEventKind>("event");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [eventTime, setEventTime] = useState("10:00");
  const [isAllDay, setIsAllDay] = useState(false);
  const [category, setCategory] = useState<string>("");
  const [visibility, setVisibility] = useState<CalendarVisibility>("family");
  const [recurrenceRule, setRecurrenceRule] =
    useState<CalendarRecurrenceRule>("none");
  const [recurrenceInterval, setRecurrenceInterval] = useState<string>("1");
  const [recurrenceDays, setRecurrenceDays] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);

  // Custom Tags Modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [newCatColor, setNewCatColor] = useState<string>(COLOR_SWATCHES[0]);
  const [savingCat, setSavingCat] = useState(false);

  const rangeBounds = useMemo(() => {
    const start = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth(),
      1
    );
    start.setDate(start.getDate() - 7);
    const end = new Date(
      currentMonth.getFullYear(),
      currentMonth.getMonth() + 1,
      0,
      23,
      59,
      59
    );
    end.setDate(end.getDate() + 7);
    return { start, end };
  }, [currentMonth]);

  // Ensure future upcoming window always covers at least 90 days ahead of today
  const upcomingWindowEnd = useMemo(() => {
    const ninetyDaysOut = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + 90,
      23,
      59,
      59
    );
    return ninetyDaysOut > rangeBounds.end ? ninetyDaysOut : rangeBounds.end;
  }, [today, rangeBounds.end]);

  const loadCalendarData = useCallback(async () => {
    await Promise.resolve();
    if (!activeFamily) {
      setEvents([]);
      setCategories([]);
      return;
    }

    setLoadingEvents(true);
    try {
      const supabase = createClient();
      const [eventsRes, catsRes] = await Promise.all([
        supabase
          .from("calendar_events")
          .select("*")
          .eq("family_id", activeFamily.id)
          .lte("start_time", upcomingWindowEnd.toISOString())
          .order("start_time", { ascending: true }),
        supabase
          .from("family_calendar_categories")
          .select("*")
          .eq("family_id", activeFamily.id)
          .order("name", { ascending: true }),
      ]);

      if (!eventsRes.error) {
        setEvents((eventsRes.data as CalendarEvent[]) ?? []);
      }
      if (!catsRes.error) {
        setCategories((catsRes.data as FamilyCalendarCategory[]) ?? []);
      }
    } finally {
      setLoadingEvents(false);
    }
  }, [activeFamily, upcomingWindowEnd]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCalendarData();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCalendarData]);

  const categoryColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.name.toLowerCase(), c.color);
    }
    return map;
  }, [categories]);

  const getEventColor = useCallback(
    (ev: CalendarEvent) =>
      categoryColorMap.get(ev.category.toLowerCase()) ??
      resolveCategoryColor(ev.category, ev.category_color),
    [categoryColorMap]
  );

  const orderedMemberIds = useMemo(
    () => members.map((m) => m.user_id),
    [members]
  );

  const householdSurnames = useMemo(
    () => collectHouseholdSurnames(members),
    [members]
  );

  const memberMap = useMemo(
    () =>
      new Map(
        members.map((m) => [
          m.user_id,
          {
            name: m.profile?.full_name || m.profile?.email || t.common.unknownMember,
            firstName: extractMemberFirstName(
              m.profile?.full_name,
              m.profile?.email,
              activeFamily?.name,
              t.common.unknownMember,
              householdSurnames
            ),
          },
        ])
      ),
    [members, activeFamily?.name, householdSurnames, t.common.unknownMember]
  );

  const matchesActiveFilters = useCallback(
    (event: CalendarEvent) => {
      if (memberFilter !== "all") {
        const ownerId = event.assigned_to || event.created_by;
        if (ownerId !== memberFilter) return false;
      }
      if (
        categoryFilter !== "all" &&
        event.category.toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      const evVis: CalendarVisibility = event.visibility ?? "family";
      if (visibilityFilter !== "all" && evVis !== visibilityFilter) {
        return false;
      }
      return true;
    },
    [memberFilter, categoryFilter, visibilityFilter]
  );

  // Expand recurring events across displayed month grid range
  const expandedOccurrences = useMemo(() => {
    const all = expandEventsForRange(events, rangeBounds.start, rangeBounds.end);
    return all.filter(({ event }) => matchesActiveFilters(event));
  }, [events, rangeBounds, matchesActiveFilters]);

  // All upcoming future events chronologically from start of today onward
  const upcomingOccurrences = useMemo<CalendarOccurrence[]>(() => {
    const todayStart = startOfLocalDay(today);
    return expandEventsForRange(events, todayStart, upcomingWindowEnd)
      .filter(({ event }) => matchesActiveFilters(event))
      .slice(0, 40);
  }, [events, today, upcomingWindowEnd, matchesActiveFilters]);

  const occurrencesByDay = useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>();
    for (const occ of expandedOccurrences) {
      const cursor = new Date(
        occ.start.getFullYear(),
        occ.start.getMonth(),
        occ.start.getDate()
      );
      const lastDay = new Date(
        occ.end.getFullYear(),
        occ.end.getMonth(),
        occ.end.getDate()
      );
      let guard = 0;
      while (cursor <= lastDay && guard < 35) {
        const key = toDateKey(cursor);
        const list = map.get(key) ?? [];
        list.push(occ);
        map.set(key, list);
        cursor.setDate(cursor.getDate() + 1);
        guard++;
      }
    }
    return map;
  }, [expandedOccurrences]);

  const calendarDays = useMemo(() => {
    const year = currentMonth.getFullYear();
    const month = currentMonth.getMonth();
    const firstOfMonth = new Date(year, month, 1);
    const startOffset = firstOfMonth.getDay();
    const startDate = new Date(year, month, 1 - startOffset);

    const days: { date: Date; key: string; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(
        startDate.getFullYear(),
        startDate.getMonth(),
        startDate.getDate() + i
      );
      days.push({
        date: d,
        key: toDateKey(d),
        inMonth: d.getMonth() === month,
      });
    }
    return days;
  }, [currentMonth]);

  // Compact 7-day Sun–Sat week strip anchored around selectedDayKey (or today if unselected)
  const weekStripDays = useMemo(() => {
    const anchorKey = selectedDayKey ?? toDateKey(today);
    const [y, m, d] = anchorKey.split("-").map(Number);
    const anchor = new Date(y, m - 1, d);
    const sunday = new Date(
      anchor.getFullYear(),
      anchor.getMonth(),
      anchor.getDate() - anchor.getDay()
    );
    const list: { date: Date; key: string; inMonth: boolean }[] = [];
    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(
        sunday.getFullYear(),
        sunday.getMonth(),
        sunday.getDate() + i
      );
      list.push({
        date: dayDate,
        key: toDateKey(dayDate),
        inMonth: dayDate.getMonth() === currentMonth.getMonth(),
      });
    }
    return list;
  }, [selectedDayKey, today, currentMonth]);

  const shiftWeek = (deltaWeeks: number) => {
    const anchorKey = selectedDayKey ?? toDateKey(today);
    const [y, m, d] = anchorKey.split("-").map(Number);
    const next = new Date(y, m - 1, d + deltaWeeks * 7);
    setSelectedDayKey(toDateKey(next));
    if (
      next.getMonth() !== currentMonth.getMonth() ||
      next.getFullYear() !== currentMonth.getFullYear()
    ) {
      setCurrentMonth(new Date(next.getFullYear(), next.getMonth(), 1));
    }
  };

  const openCreateModal = useCallback(
    (dateKey?: string | null) => {
      setEditingEvent(null);
      setEventKind("event");
      setTitle("");
      setDescription("");
      setCategory("");
      setVisibility("family");
      setRecurrenceRule("none");
      setRecurrenceInterval("1");
      setIsAllDay(false);

      const resolvedKey = dateKey || toDateKey(today);
      const [y, m, d] = resolvedKey.split("-").map(Number);
      const baseDate = new Date(y, m - 1, d, 10, 0);
      setEventDate(resolvedKey);
      setEventTime("10:00");
      setRecurrenceDays([baseDate.getDay()]);
      setModalOpen(true);
    },
    [today]
  );

  useEffect(() => {
    if (autoOpenedNewRef.current || !activeFamily || loadingFamilies) return;
    if (
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("new") === "1"
    ) {
      autoOpenedNewRef.current = true;
      const timer = window.setTimeout(() => {
        openCreateModal(selectedDayKey ?? toDateKey(today));
      }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [activeFamily, loadingFamilies, openCreateModal, selectedDayKey, today]);

  const openEditModal = (event: CalendarEvent) => {
    setEditingEvent(event);
    setEventKind(event.event_kind === "reminder" ? "reminder" : "event");
    setTitle(event.title);
    setDescription(event.description ?? "");
    const startDate = new Date(event.start_time);
    const endDate = new Date(event.end_time);
    const detectedAllDay =
      startDate.getHours() === 0 &&
      startDate.getMinutes() === 0 &&
      endDate.getHours() === 23 &&
      endDate.getMinutes() >= 59;
    setEventDate(toDateKey(startDate));
    setEventTime(detectedAllDay ? "10:00" : toLocalTimeInput(startDate));
    setIsAllDay(detectedAllDay);
    setCategory(event.category === "General" ? "" : event.category);
    setVisibility(event.visibility ?? "family");
    setRecurrenceRule(event.recurrence_rule ?? "none");
    setRecurrenceInterval(
      String(Math.max(1, Number(event.recurrence_interval) || 1))
    );
    setRecurrenceDays(
      event.recurrence_days && event.recurrence_days.length > 0
        ? event.recurrence_days
        : [startDate.getDay()]
    );
    setModalOpen(true);
  };

  const toggleWeekday = (dayIndex: number) => {
    setRecurrenceDays((prev) => {
      if (prev.includes(dayIndex)) {
        const next = prev.filter((d) => d !== dayIndex);
        return next.length > 0 ? next : [dayIndex];
      }
      return [...prev, dayIndex].sort((a, b) => a - b);
    });
  };

  const formatRepeatSummary = (ev: CalendarEvent): string | null => {
    const rule = ev.recurrence_rule ?? "none";
    if (rule === "none") return null;
    const n = Math.max(1, Number(ev.recurrence_interval) || 1);
    if (n === 1) {
      if (rule === "daily") return "Daily";
      if (rule === "weekly") return "Weekly";
      if (rule === "monthly") return "Monthly";
      return "Yearly";
    }
    const unitEn =
      rule === "daily"
        ? "days"
        : rule === "weekly"
          ? "weeks"
          : rule === "monthly"
            ? "months"
            : "years";
    return `Every ${n} ${unitEn}`;
  };

  const mapCategoryToLegacyEnum = (rawCat: string): string => {
    const lower = rawCat.trim().toLowerCase();
    if (lower === "family") return "family";
    if (lower === "school") return "school";
    if (lower === "health") return "health";
    if (lower === "chores") return "chores";
    if (lower === "birthday" || lower === "celebration") return "celebration";
    if (lower === "travel") return "travel";
    return "other";
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !title.trim() || !eventDate) return;

    const [y, m, d] = eventDate.split("-").map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
      showToast("Please choose a valid date.", "error");
      return;
    }

    let startIso: Date;
    let endIso: Date;
    if (isAllDay) {
      startIso = new Date(y, m - 1, d, 0, 0, 0);
      endIso = new Date(y, m - 1, d, 23, 59, 59);
    } else {
      const [hh, mm] = (eventTime || "10:00").split(":").map(Number);
      startIso = new Date(
        y,
        m - 1,
        d,
        Number.isFinite(hh) ? hh : 10,
        Number.isFinite(mm) ? mm : 0,
        0
      );
      endIso = new Date(startIso.getTime() + 60 * 60 * 1000);
    }

    if (
      Number.isNaN(startIso.getTime()) ||
      Number.isNaN(endIso.getTime()) ||
      endIso.getTime() < startIso.getTime()
    ) {
      showToast("Invalid start or end time.", "error");
      return;
    }

    const resolvedTag = category.trim() || "General";
    const chosenColor =
      categoryColorMap.get(resolvedTag.toLowerCase()) ??
      resolveCategoryColor(resolvedTag);

    const parsedInterval = Math.min(
      99,
      Math.max(1, Math.floor(Number(recurrenceInterval) || 1))
    );

    setSaving(true);
    try {
      const supabase = createClient();

      const corePayload = {
        family_id: activeFamily.id,
        title: title.trim(),
        description: description.trim() || null,
        start_time: startIso.toISOString(),
        end_time: endIso.toISOString(),
        category: resolvedTag,
        assigned_to: null as string | null,
      };

      const basePayload = {
        ...corePayload,
        category_color: chosenColor,
        visibility,
        recurrence_rule: recurrenceRule,
        recurrence_days: recurrenceRule === "weekly" ? recurrenceDays : [],
        recurrence_end_date: null as string | null,
      };

      const extendedPayload = {
        ...basePayload,
        recurrence_interval: recurrenceRule === "none" ? 1 : parsedInterval,
        event_kind: eventKind,
      };

      const runMutation = async (payload: Record<string, unknown>) => {
        if (editingEvent) {
          return supabase
            .from("calendar_events")
            .update(payload)
            .eq("id", editingEvent.id);
        }
        return supabase.from("calendar_events").insert({
          ...payload,
          created_by: profile.id,
        });
      };

      // Stage 1: Full modern schema (includes recurrence_interval, event_kind, yearly)
      let { error } = await runMutation(extendedPayload);

      // Stage 2: Pre-20261206 schema (no recurrence_interval / event_kind / 'yearly' check)
      if (
        error &&
        (isMissingColumnError(error) || isCheckConstraintError(error))
      ) {
        const safeCategory =
          isCheckConstraintError(error) &&
          /category/i.test(error.message ?? "")
            ? mapCategoryToLegacyEnum(corePayload.category)
            : basePayload.category;
        const safeRule: CalendarRecurrenceRule =
          recurrenceRule === "yearly" ? "monthly" : recurrenceRule;

        const retry2 = await runMutation({
          ...basePayload,
          category: safeCategory,
          recurrence_rule: safeRule,
        });
        error = retry2.error;
      }

      // Stage 3: Minimal core schema (pre-20261123 without visibility/recurrence/category_color)
      if (
        error &&
        (isMissingColumnError(error) || isCheckConstraintError(error))
      ) {
        const safeCategory =
          isCheckConstraintError(error) &&
          /category/i.test(error.message ?? "")
            ? mapCategoryToLegacyEnum(corePayload.category)
            : corePayload.category;

        const retry3 = await runMutation({
          ...corePayload,
          category: safeCategory,
        });
        error = retry3.error;
      }

      if (error) {
        console.error("[Calendar] Save event Supabase error:", {
          code: error.code,
          message: error.message,
          details: error.details,
          hint: error.hint,
          raw: error,
        });
        throw error;
      }

      showToast(
        editingEvent
          ? t.calendar.eventUpdatedToast
          : t.calendar.eventCreatedToast,
        "success"
      );

      setModalOpen(false);
      await loadCalendarData();
    } catch (err) {
      const parsed = extractSupabaseError(err, t.errors.generic);
      console.error("[Calendar] Save event exception:", parsed, err);
      const displayMsg = parsed.hint
        ? `${parsed.message} (${parsed.hint})`
        : parsed.message;
      showToast(displayMsg, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    const ok = await confirm({
      title: t.common.delete,
      message: t.calendar.confirmDeleteEvent,
      destructive: true,
    });
    if (!ok) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("calendar_events")
      .delete()
      .eq("id", eventId);

    if (error) {
      console.error("[Calendar] Delete event error:", error);
      showToast(error.message || t.errors.generic, "error");
      return;
    }
    showToast(t.calendar.eventDeletedToast, "success");
    await loadCalendarData();
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !newCatName.trim()) return;
    setSavingCat(true);
    try {
      const supabase = createClient();
      const { error } = await supabase
        .from("family_calendar_categories")
        .insert({
          family_id: activeFamily.id,
          name: newCatName.trim(),
          color: newCatColor,
          created_by: profile.id,
        });
      if (error) {
        console.error("[Calendar] Create category Supabase error:", error);
        throw error;
      }
      setNewCatName("");
      showToast(tv.calendarExt.categoryAddedToast, "success");
      await loadCalendarData();
    } catch (err) {
      const parsed = extractSupabaseError(err, t.errors.generic);
      showToast(parsed.message, "error");
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (cat: FamilyCalendarCategory) => {
    const ok = await confirm({
      title: t.common.delete,
      message: tv.calendarExt.confirmDeleteCategory,
      destructive: true,
    });
    if (!ok) return;
    const supabase = createClient();
    const { error } = await supabase
      .from("family_calendar_categories")
      .delete()
      .eq("id", cat.id);
    if (error) {
      showToast(error.message, "error");
      return;
    }
    if (categoryFilter.toLowerCase() === cat.name.toLowerCase()) {
      setCategoryFilter("all");
    }
    showToast(tv.calendarExt.categoryDeletedToast, "success");
    await loadCalendarData();
  };

  const monthHeading = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(currentMonth);

  const todayKey = toDateKey(today);
  const tomorrowKey = toDateKey(
    new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  );
  const selectedDayOccurrences = selectedDayKey
    ? (occurrencesByDay.get(selectedDayKey) ?? [])
    : [];

  const isViewingCurrentMonth =
    currentMonth.getFullYear() === today.getFullYear() &&
    currentMonth.getMonth() === today.getMonth();

  const formatUpcomingDateBadge = (dateKey: string): string => {
    if (dateKey === todayKey) return t.common.today;
    if (dateKey === tomorrowKey) return "Tomorrow";
    return formatDate(dateKey, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
  };

  const renderOccurrenceRow = (
    occ: CalendarOccurrence,
    showDateBadge: boolean
  ) => {
    const ev = occ.event;
    const catColor = getEventColor(ev);
    const memberId = ev.assigned_to || ev.created_by;
    const memberDotColor = getMemberColor(memberId, orderedMemberIds);
    const memberInfo = memberId ? memberMap.get(memberId) : null;
    const isPrivate = ev.visibility === "private";
    const isReminder = ev.event_kind === "reminder";
    const isAllDayOcc =
      occ.start.getHours() === 0 &&
      occ.start.getMinutes() === 0 &&
      occ.end.getHours() === 23 &&
      occ.end.getMinutes() >= 59;
    const repeatSummary = formatRepeatSummary(ev);
    const occDateKey = toDateKey(occ.start);
    const showTagBadge =
      ev.category && ev.category.trim().toLowerCase() !== "general";

    return (
      <li
        key={occ.occurrenceKey}
        className="flex items-start justify-between gap-2.5 rounded-xl border border-black/[0.06] border-l-4 bg-[#FAF8F5] p-2.5 sm:p-3"
        style={{ borderLeftColor: catColor }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {isReminder ? (
              <Bell className="h-3.5 w-3.5 shrink-0 text-[#B27E22]" />
            ) : (
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: memberDotColor }}
                title={memberInfo?.name}
              />
            )}
            <h3 className="truncate text-sm font-bold text-[#1A1816]">
              {ev.title}
            </h3>
            {isPrivate && (
              <Lock className="h-3 w-3 shrink-0 text-[#C45D3E]" />
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#6B655E]">
            {showDateBadge && (
              <span className="rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[10px] font-bold capitalize text-[#1F3A2C]">
                {formatUpcomingDateBadge(occDateKey)}
              </span>
            )}
            <span className="inline-flex items-center gap-1 font-medium tabular-nums">
              <Clock className="h-3 w-3" />
              {isAllDayOcc
                ? "All Day"
                : `${formatTime(occ.start)} – ${formatTime(occ.end)}`}
            </span>
            {memberInfo && <span>· {memberInfo.firstName}</span>}
            {showTagBadge && (
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#524D47] ring-1 ring-black/[0.06]">
                {ev.category}
              </span>
            )}
            {repeatSummary && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#EAF2ED] px-2 py-0.5 text-[10px] font-semibold text-[#1F3A2C]">
                <Repeat className="h-2.5 w-2.5" />
                {repeatSummary}
              </span>
            )}
          </div>

          {ev.description && (
            <p className="mt-1 line-clamp-2 text-xs text-[#524D47]">
              {ev.description}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={() => openEditModal(ev)}
            className="rounded-lg p-1.5 text-[#78726A] transition hover:bg-white hover:text-[#1A1816] cursor-pointer"
            aria-label={t.common.edit}
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteEvent(ev.id)}
            className="rounded-lg p-1.5 text-[#78726A] transition hover:bg-[#FDF5F3] hover:text-[#C45D3E] cursor-pointer"
            aria-label={t.common.delete}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </li>
    );
  };

  // User-defined custom tags only (from saved household tags + tags already used on events)
  const availableCategoryNames = useMemo(() => {
    const map = new Map<string, { name: string; color: string }>();
    for (const c of categories) {
      const key = c.name.trim().toLowerCase();
      if (key && !map.has(key)) {
        map.set(key, { name: c.name.trim(), color: c.color });
      }
    }
    for (const ev of events) {
      const trimmed = (ev.category ?? "").trim();
      const key = trimmed.toLowerCase();
      if (key && key !== "general" && !map.has(key)) {
        map.set(key, {
          name: trimmed,
          color: resolveCategoryColor(trimmed, ev.category_color),
        });
      }
    }
    return Array.from(map.values());
  }, [categories, events]);

  if (loadingFamilies) {
    return <SkeletonCards count={2} />;
  }

  if (!activeFamily) {
    return <NoFamilyState />;
  }

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* 1. Single-Row Header: Month Year + Nav + Categories + + Event */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={() =>
              expandedMonth
                ? setCurrentMonth(
                    new Date(
                      currentMonth.getFullYear(),
                      currentMonth.getMonth() - 1,
                      1
                    )
                  )
                : shiftWeek(-1)
            }
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#524D47] transition hover:bg-[#F3EFE8] sm:h-8 sm:w-8 cursor-pointer"
            aria-label="Previous"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setExpandedMonth((prev) => !prev)}
            className="inline-flex min-w-0 items-center gap-0.5 rounded-xl px-1 py-1 text-left transition hover:bg-black/[0.04] sm:gap-1 sm:px-2 cursor-pointer"
            aria-expanded={expandedMonth}
          >
            <h1 className="truncate font-display text-[15px] font-bold capitalize tracking-tight text-[#1A1816] sm:text-xl">
              {monthHeading}
            </h1>
            {expandedMonth ? (
              <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#78726A] sm:h-4 sm:w-4" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#78726A] sm:h-4 sm:w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              expandedMonth
                ? setCurrentMonth(
                    new Date(
                      currentMonth.getFullYear(),
                      currentMonth.getMonth() + 1,
                      1
                    )
                  )
                : shiftWeek(1)
            }
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-black/[0.08] bg-white text-[#524D47] transition hover:bg-[#F3EFE8] sm:h-8 sm:w-8 cursor-pointer"
            aria-label="Next"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {(!isViewingCurrentMonth || selectedDayKey !== null) && (
            <button
              type="button"
              onClick={() => {
                setCurrentMonth(
                  new Date(today.getFullYear(), today.getMonth(), 1)
                );
                setSelectedDayKey(null);
              }}
              className="rounded-xl border border-black/[0.09] bg-white px-2 py-1.5 text-xs font-semibold text-[#524D47] transition hover:bg-[#F3EFE8] cursor-pointer"
            >
              {t.common.today}
            </button>
          )}
          <button
            type="button"
            id="manage-calendar-categories-btn"
            onClick={() => setCatModalOpen(true)}
            title={tv.calendarExt.manageCategories}
            aria-label={tv.calendarExt.manageCategories}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-black/[0.09] bg-white text-[#2C4C3B] transition hover:bg-[#EAF2ED] sm:w-auto sm:gap-1.5 sm:px-3 cursor-pointer"
          >
            <Tag className="h-3.5 w-3.5" />
            <span className="hidden text-xs font-semibold sm:inline">
              {tv.calendarExt.manageCategories}
            </span>
          </button>
          <button
            type="button"
            id="new-calendar-event-btn"
            onClick={() => openCreateModal(selectedDayKey ?? todayKey)}
            className="btn-primary px-2.5 py-1.5 text-xs sm:px-3.5 sm:py-2"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{language === "es" ? "Evento" : "Event"}</span>
          </button>
        </div>
      </div>

      {/* 2. Horizontal Scrollable Member Filter Pills (All + Household Members with Color Dots) */}
      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
        <button
          type="button"
          onClick={() => {
            setMemberFilter("all");
            setVisibilityFilter("all");
          }}
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold transition cursor-pointer ${
            memberFilter === "all" && visibilityFilter === "all"
              ? "bg-[#2C4C3B] text-white"
              : "border border-black/[0.08] bg-white text-[#524D47] hover:bg-[#F3EFE8]"
          }`}
        >
          {t.common.all}
        </button>

        {members.map((member) => {
          const active = memberFilter === member.user_id;
          const dotColor = getMemberColor(member.user_id, orderedMemberIds);
          const firstName = extractMemberFirstName(
            member.profile?.full_name,
            member.profile?.email,
            activeFamily.name,
            t.common.unknownMember,
            householdSurnames
          );
          return (
            <button
              key={member.user_id}
              type="button"
              onClick={() => {
                setMemberFilter(active ? "all" : member.user_id);
                setVisibilityFilter("all");
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                active
                  ? "border-[#2C4C3B] bg-[#2C4C3B] text-white"
                  : "border-black/[0.08] bg-white text-[#524D47] hover:bg-[#FAF8F5]"
              }`}
            >
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: active ? "#FFFFFF" : dotColor }}
              />
              <span>{firstName}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => {
            setMemberFilter("all");
            setVisibilityFilter((prev) =>
              prev === "private" ? "all" : "private"
            );
          }}
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
            visibilityFilter === "private"
              ? "border-[#C45D3E] bg-[#FBF0EC] text-[#923D23]"
              : "border-black/[0.08] bg-white text-[#524D47] hover:bg-[#FAF8F5]"
          }`}
        >
          <Lock className="h-3 w-3" />
          <span>{tv.calendarExt.visibilityPrivate}</span>
        </button>
      </div>

      {/* 3. Compact Month Grid (Default) or 7-Day Week Strip */}
      {loadingEvents ? (
        <SkeletonCards count={2} />
      ) : (
        <div className="grid gap-2.5 sm:gap-4 lg:grid-cols-12">
          <div
            className={`surface-card overflow-hidden rounded-2xl ${
              expandedMonth ? "lg:col-span-7" : "lg:col-span-12"
            }`}
          >
            {!expandedMonth ? (
              /* Compact Interactive Sun–Sat Week Strip */
              <div className="p-2.5 sm:p-3">
                <div className="grid grid-cols-7 gap-1">
                  {weekStripDays.map((day, idx) => {
                    const dayItems = occurrencesByDay.get(day.key) ?? [];
                    const isToday = day.key === todayKey;
                    const isSelected = day.key === selectedDayKey;

                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() =>
                          setSelectedDayKey((prev) =>
                            prev === day.key ? null : day.key
                          )
                        }
                        className={`flex flex-col items-center rounded-xl py-1.5 transition cursor-pointer ${
                          isSelected
                            ? "bg-[#2C4C3B] text-white shadow-xs"
                            : isToday
                              ? "bg-[#EAF2ED] text-[#1F3A2C] ring-1 ring-inset ring-[#2C4C3B]/25"
                              : "text-[#1A1816] hover:bg-[#FAF8F5]"
                        }`}
                      >
                        <span
                          className={`text-[10px] font-semibold uppercase ${
                            isSelected ? "text-white/80" : "text-[#78726A]"
                          }`}
                        >
                          {t.calendar.weekdaysShort[idx]}
                        </span>
                        <span className="mt-0.5 font-display text-sm font-bold tabular-nums">
                          {day.date.getDate()}
                        </span>
                        <div className="mt-1 flex h-1.5 items-center justify-center gap-0.5">
                          {dayItems.slice(0, 3).map((occ) => (
                            <span
                              key={occ.occurrenceKey}
                              className="h-1.5 w-1.5 rounded-full"
                              style={{
                                backgroundColor: isSelected
                                  ? "#FFFFFF"
                                  : getMemberColor(
                                      occ.event.assigned_to ||
                                        occ.event.created_by,
                                      orderedMemberIds
                                    ),
                              }}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* User Custom Tag Filter Pills + Expand Month Toggle */}
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-black/[0.06] pt-2">
                  <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                    {availableCategoryNames.length > 0 && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCategoryFilter("all")}
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition cursor-pointer ${
                            categoryFilter === "all"
                              ? "bg-[#1A1816] text-white"
                              : "bg-[#F3EFE8] text-[#524D47]"
                          }`}
                        >
                          {t.calendar.allCategories}
                        </button>
                        {availableCategoryNames.map((cat) => {
                          const active =
                            categoryFilter.toLowerCase() ===
                            cat.name.toLowerCase();
                          return (
                            <button
                              key={cat.name}
                              type="button"
                              onClick={() =>
                                setCategoryFilter(active ? "all" : cat.name)
                              }
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition cursor-pointer ${
                                active
                                  ? "bg-[#1A1816] text-white"
                                  : "bg-[#FAF8F5] text-[#524D47] ring-1 ring-black/[0.06]"
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: cat.color }}
                              />
                              <span>{cat.name}</span>
                            </button>
                          );
                        })}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedMonth(true)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#FAF8F5] px-2 py-1 text-[11px] font-semibold text-[#2C4C3B] ring-1 ring-black/[0.06] transition hover:bg-[#EAF2ED] cursor-pointer"
                  >
                    <CalendarDays className="h-3 w-3" />
                    <span>{t.calendar.monthView}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* Compact Full Month Grid (Default) */
              <div>
                <div className="flex items-center justify-between border-b border-[#EFEAE2] bg-[#FAF8F5] px-3 py-1.5">
                  <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto pr-2">
                    {availableCategoryNames.length > 0 ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setCategoryFilter("all")}
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition cursor-pointer ${
                            categoryFilter === "all"
                              ? "bg-[#1A1816] text-white"
                              : "bg-[#EFECE6] text-[#524D47]"
                          }`}
                        >
                          {t.calendar.allCategories}
                        </button>
                        {availableCategoryNames.map((cat) => {
                          const active =
                            categoryFilter.toLowerCase() ===
                            cat.name.toLowerCase();
                          return (
                            <button
                              key={cat.name}
                              type="button"
                              onClick={() =>
                                setCategoryFilter(active ? "all" : cat.name)
                              }
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium transition cursor-pointer ${
                                active
                                  ? "bg-[#1A1816] text-white"
                                  : "bg-white text-[#524D47] ring-1 ring-black/[0.06]"
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: cat.color }}
                              />
                              <span>{cat.name}</span>
                            </button>
                          );
                        })}
                      </>
                    ) : (
                      <span className="text-[11px] font-bold tracking-wide text-[#78726A] uppercase">
                        {t.calendar.monthView}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setExpandedMonth(false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-semibold text-[#2C4C3B] hover:bg-[#EAF2ED] cursor-pointer"
                  >
                    <span>Week</span>
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="grid grid-cols-7 border-b border-[#EFEAE2] bg-[#FAF8F5] text-center text-[11px] font-semibold text-[#6B655E]">
                  {t.calendar.weekdaysShort.map((dayName) => (
                    <div key={dayName} className="py-1">
                      {dayName}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 divide-x divide-y divide-[#EFEAE2]">
                  {calendarDays.map((day) => {
                    const dayItems = occurrencesByDay.get(day.key) ?? [];
                    const isToday = day.key === todayKey;
                    const isSelected = day.key === selectedDayKey;

                    return (
                      <button
                        key={day.key}
                        type="button"
                        onClick={() =>
                          setSelectedDayKey((prev) =>
                            prev === day.key ? null : day.key
                          )
                        }
                        className={`flex min-h-[46px] flex-col items-center p-1 text-left transition sm:min-h-[74px] sm:items-start sm:p-1.5 cursor-pointer ${
                          isSelected
                            ? "bg-[#EAF2ED]/80 ring-1 ring-inset ring-[#2C4C3B]"
                            : day.inMonth
                              ? "bg-white hover:bg-[#FAF8F5]"
                              : "bg-[#FAF8F5]/60 text-[#A8A29E]"
                        }`}
                      >
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            isSelected
                              ? "bg-[#2C4C3B] text-white"
                              : isToday
                                ? "bg-[#2C4C3B]/15 font-bold text-[#2C4C3B] ring-1 ring-[#2C4C3B]/40"
                                : day.inMonth
                                  ? "text-[#1A1816]"
                                  : "text-[#A8A29E]"
                          }`}
                        >
                          {day.date.getDate()}
                        </span>

                        {dayItems.length > 0 && (
                          <div className="mt-0.5 flex flex-wrap justify-center gap-0.5 sm:hidden">
                            {dayItems.slice(0, 3).map((occ) => (
                              <span
                                key={occ.occurrenceKey}
                                className="h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: getMemberColor(
                                    occ.event.assigned_to ||
                                      occ.event.created_by,
                                    orderedMemberIds
                                  ),
                                }}
                              />
                            ))}
                          </div>
                        )}

                        <div className="mt-1 hidden w-full space-y-0.5 sm:block">
                          {dayItems.slice(0, 2).map((occ) => (
                            <div
                              key={occ.occurrenceKey}
                              className="truncate rounded border-l-2 bg-[#FAF8F5] px-1 py-0.5 text-[10px] font-medium text-[#1A1816]"
                              style={{
                                borderLeftColor: getEventColor(occ.event),
                              }}
                            >
                              {occ.event.title}
                            </div>
                          ))}
                          {dayItems.length > 2 && (
                            <p className="px-1 text-[10px] font-semibold text-[#6B655E]">
                              +{dayItems.length - 2}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 4. Upcoming Events / Selected Day Agenda Card */}
          <section
            className={`surface-card flex flex-col rounded-2xl p-3 sm:p-4 ${
              expandedMonth ? "lg:col-span-5" : "lg:col-span-12"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-2.5">
              <div className="min-w-0">
                <h2 className="truncate font-display text-sm font-bold capitalize text-[#1A1816] sm:text-base">
                  {selectedDayKey
                    ? formatDate(selectedDayKey, {
                        weekday: "long",
                        month: "short",
                        day: "numeric",
                      })
                    : "Upcoming Events"}
                </h2>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {selectedDayKey && (
                  <button
                    type="button"
                    id="calendar-show-all-upcoming-btn"
                    onClick={() => setSelectedDayKey(null)}
                    className="rounded-full bg-[#EFECE6] px-2.5 py-1 text-[11px] font-semibold text-[#1A1816] transition hover:bg-[#E4DFD6] cursor-pointer"
                  >
                    Show All Upcoming
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCreateModal(selectedDayKey ?? todayKey)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#EAF2ED] px-2.5 py-1 text-xs font-semibold text-[#1F3A2C] transition hover:bg-[#DCE9E1] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{t.calendar.addForDay}</span>
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex-1">
              {selectedDayKey === null ? (
                upcomingOccurrences.length === 0 ? (
                  <EmptyState
                    compact
                    tone="neutral"
                    icon={<CalendarDays className="h-5 w-5" />}
                    title="No upcoming events scheduled yet"
                  />
                ) : (
                  <ul className="space-y-2">
                    {upcomingOccurrences.map((occ) =>
                      renderOccurrenceRow(occ, true)
                    )}
                  </ul>
                )
              ) : selectedDayOccurrences.length === 0 ? (
                <EmptyState
                  compact
                  tone="neutral"
                  icon={<CalendarDays className="h-5 w-5" />}
                  title={t.calendar.noEventsSelectedDay}
                />
              ) : (
                <ul className="space-y-2">
                  {selectedDayOccurrences.map((occ) =>
                    renderOccurrenceRow(occ, false)
                  )}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}

      {/* Create / Edit Event & Reminder Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingEvent ? "Edit Event / Reminder" : "New Event / Reminder"
        }
      >
        <form
          onSubmit={handleSaveEvent}
          className="box-border w-full max-w-full min-w-0 space-y-3"
        >
          {/* Row 1: Scope (Family | Private) + Kind (Event | Reminder) */}
          <div className="flex min-w-0 items-center justify-between gap-2">
            <div className="inline-flex shrink-0 items-center rounded-full bg-[#EFECE6] p-0.5">
              <button
                type="button"
                onClick={() => setVisibility("family")}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  visibility === "family"
                    ? "bg-[#2C4C3B] text-white"
                    : "text-[#524D47]"
                }`}
              >
                <Users className="h-3 w-3" />
                <span>Family</span>
              </button>
              <button
                type="button"
                onClick={() => setVisibility("private")}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  visibility === "private"
                    ? "bg-[#923D23] text-white"
                    : "text-[#524D47]"
                }`}
              >
                <Lock className="h-3 w-3" />
                <span>Private</span>
              </button>
            </div>

            <div className="inline-flex shrink-0 items-center rounded-full bg-[#EFECE6] p-0.5">
              <button
                type="button"
                onClick={() => setEventKind("event")}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  eventKind === "event"
                    ? "bg-white text-[#2C4C3B] shadow-2xs"
                    : "text-[#6B655E]"
                }`}
              >
                Event
              </button>
              <button
                type="button"
                onClick={() => setEventKind("reminder")}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  eventKind === "reminder"
                    ? "bg-white text-[#855F1C] shadow-2xs"
                    : "text-[#6B655E]"
                }`}
              >
                Reminder
              </button>
            </div>
          </div>

          {/* Row 2: Title Input */}
          <div className="min-w-0">
            <label
              htmlFor="event-title-input"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              {t.calendar.eventTitleLabel}
            </label>
            <input
              id="event-title-input"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Soccer practice, Dentist, Mom's birthday"
              className="input-base py-2.5"
            />
          </div>

          {/* Row 3: Custom Tag Input + User's Saved/Recent Tag Chips (zero hardcoded presets) */}
          <div className="min-w-0">
            <label
              htmlFor="event-tag-input"
              className="mb-1 block text-xs font-semibold text-[#524D47]"
            >
              Tag ({t.common.optional})
            </label>
            <input
              id="event-tag-input"
              type="text"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Type a custom tag (e.g., Sports, Medical, Travel...)"
              className="input-base py-2"
            />
            {availableCategoryNames.length > 0 && (
              <div className="mt-1.5 flex w-full max-w-full flex-wrap items-center gap-1.5">
                {availableCategoryNames.map((cat) => {
                  const selected =
                    category.trim().toLowerCase() === cat.name.toLowerCase();
                  return (
                    <button
                      key={cat.name}
                      type="button"
                      onClick={() => setCategory(selected ? "" : cat.name)}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                        selected
                          ? "border-[#1A1816] bg-[#1A1816] text-white"
                          : "border-black/[0.09] bg-white text-[#524D47]"
                      }`}
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: cat.color }}
                      />
                      <span>{cat.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Row 3: Compact Side-by-Side Date + Time + All Day Toggle */}
          <div className="min-w-0">
            <span className="mb-1 block text-xs font-semibold text-[#524D47]">
              {language === "es" ? "Fecha y hora" : "Date & Time"}
            </span>
            <div
              className={`grid w-full max-w-full items-center gap-1.5 ${
                isAllDay
                  ? "grid-cols-[1fr_auto]"
                  : "grid-cols-[minmax(0,1.08fr)_minmax(0,0.95fr)_auto]"
              }`}
            >
              <input
                id="event-date-input"
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                aria-label={language === "es" ? "Fecha" : "Date"}
                className="input-base w-full min-w-0 max-w-full box-border !px-2 py-2 text-[14px]"
              />
              {!isAllDay && (
                <input
                  id="event-time-input"
                  type="time"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  aria-label={language === "es" ? "Hora" : "Time"}
                  className="input-base w-full min-w-0 max-w-full box-border !px-2 py-2 text-[14px]"
                />
              )}
              <button
                type="button"
                id="event-all-day-toggle"
                onClick={() => setIsAllDay((prev) => !prev)}
                className={`rounded-xl px-2.5 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  isAllDay
                    ? "bg-[#2C4C3B] text-white"
                    : "border border-black/[0.09] bg-white text-[#524D47]"
                }`}
              >
                {language === "es" ? "Todo el día" : "All Day"}
              </button>
            </div>
          </div>

          {/* Row 4: Crystal-Clear Custom Recurrence (One-time | Repeat -> Every [N] [Unit]) */}
          <div className="min-w-0 space-y-2 rounded-2xl border border-black/[0.07] bg-white p-2.5">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#EFECE6] p-1">
              <button
                type="button"
                onClick={() => setRecurrenceRule("none")}
                className={`rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                  recurrenceRule === "none"
                    ? "bg-white text-[#1A1816] shadow-2xs"
                    : "text-[#6B655E]"
                }`}
              >
                {language === "es" ? "Una vez" : "One-time"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (recurrenceRule === "none") {
                    setRecurrenceRule("weekly");
                  }
                }}
                className={`rounded-lg py-1.5 text-xs font-semibold cursor-pointer ${
                  recurrenceRule !== "none"
                    ? "bg-[#2C4C3B] text-white shadow-2xs"
                    : "text-[#6B655E]"
                }`}
              >
                {language === "es" ? "Repetir" : "Repeat"}
              </button>
            </div>

            {recurrenceRule !== "none" && (
              <div className="space-y-2 pt-0.5">
                <div className="grid grid-cols-[auto_72px_1fr] items-center gap-2">
                  <span className="text-xs font-semibold text-[#524D47]">
                    {language === "es" ? "Cada" : "Every"}
                  </span>
                  <input
                    id="recurrence-interval-input"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={99}
                    value={recurrenceInterval}
                    onChange={(e) => setRecurrenceInterval(e.target.value)}
                    aria-label={language === "es" ? "Intervalo" : "Interval"}
                    className="input-base w-full py-1.5 text-center font-semibold tabular-nums"
                  />
                  <select
                    id="recurrence-unit-select"
                    value={recurrenceRule}
                    onChange={(e) =>
                      setRecurrenceRule(
                        e.target.value as CalendarRecurrenceRule
                      )
                    }
                    aria-label={language === "es" ? "Unidad" : "Unit"}
                    className="input-base w-full py-1.5 font-semibold"
                  >
                    <option value="daily">
                      {language === "es" ? "Días" : "Days"}
                    </option>
                    <option value="weekly">
                      {language === "es" ? "Semanas" : "Weeks"}
                    </option>
                    <option value="monthly">
                      {language === "es" ? "Meses" : "Months"}
                    </option>
                    <option value="yearly">
                      {language === "es" ? "Años" : "Years"}
                    </option>
                  </select>
                </div>

                {recurrenceRule === "weekly" && (
                  <div className="flex items-center justify-between gap-1">
                    {WEEKDAY_BUTTONS.map((btn) => {
                      const selected = recurrenceDays.includes(btn.dayIndex);
                      return (
                        <button
                          key={btn.dayIndex}
                          type="button"
                          onClick={() => toggleWeekday(btn.dayIndex)}
                          className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold cursor-pointer ${
                            selected
                              ? "bg-[#2C4C3B] text-white"
                              : "bg-[#F4F0EA] text-[#57534E]"
                          }`}
                        >
                          {language === "es" ? btn.es : btn.en}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Optional Compact Notes */}
          <div className="min-w-0">
            <input
              id="event-description-input"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`${t.calendar.descriptionPlaceholder} (${t.common.optional})`}
              aria-label={t.calendar.descriptionLabel}
              className="input-base py-2"
            />
          </div>

          {/* Full-Width Save Event Action */}
          <div className="pt-1">
            <button
              type="submit"
              disabled={saving || !title.trim() || !eventDate}
              className="btn-primary w-full rounded-xl py-3 text-[15px]"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t.common.saving}</span>
                </>
              ) : (
                <span>
                  {editingEvent
                    ? t.common.save
                    : language === "es"
                      ? "Guardar evento"
                      : "Save Event"}
                </span>
              )}
            </button>
          </div>
        </form>
      </Modal>

      {/* Custom Calendar Categories Manager Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={tv.calendarExt.manageCategories}
      >
        <div className="space-y-3">
          <form onSubmit={handleCreateCategory} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <input
                type="text"
                required
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                placeholder={tv.calendarExt.newCategoryPlaceholder}
                className="input-base flex-1 py-2"
              />
              <button
                type="submit"
                disabled={savingCat || !newCatName.trim()}
                className="btn-primary shrink-0 py-2"
              >
                {savingCat ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  tv.calendarExt.addCategory
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setNewCatColor(hex)}
                  aria-label={`Color ${hex}`}
                  className={`h-6 w-6 rounded-full transition cursor-pointer ${
                    newCatColor === hex
                      ? "ring-2 ring-[#1C1917] ring-offset-2"
                      : ""
                  }`}
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </form>

          <div className="max-h-56 divide-y divide-[#EFEAE2] overflow-y-auto rounded-xl border border-[#EFEAE2] bg-[#FAF8F5] px-3">
            {categories.length === 0 ? (
              <p className="py-5 text-center text-xs text-[#6B655E]">
                {tv.calendarExt.noCategoriesYet}
              </p>
            ) : (
              categories.map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <span className="inline-flex items-center gap-2 text-sm font-medium text-[#1C1917]">
                    <span
                      className="h-3 w-3 rounded-full"
                      style={{ backgroundColor: cat.color }}
                    />
                    {cat.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteCategory(cat)}
                    className="rounded-lg p-1 text-[#78716C] transition hover:bg-[#FDF5F3] hover:text-[#C86D51] cursor-pointer"
                    aria-label={t.common.delete}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
