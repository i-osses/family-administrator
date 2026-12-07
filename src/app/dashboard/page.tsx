"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Cake,
  CalendarDays,
  CheckSquare,
  Clock,
  Landmark,
  Minus,
  PlayCircle,
  Plus,
  Sparkles,
  Target,
  Trophy,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { NoFamilyState } from "@/components/dashboard/NoFamilyState";
import { AdminKidsWalletPanel } from "@/components/kids-wallet/AdminKidsWalletPanel";
import { Avatar } from "@/components/ui/Avatar";
import { SkeletonBlock, SkeletonList } from "@/components/ui/Skeleton";
import {
  DEFAULT_BANNER_URL,
  getMemberColor,
  resolveCategoryColor,
} from "@/lib/constants";
import {
  buildUnifiedBirthdays,
  formatBirthdayCountdown,
} from "@/lib/birthdays";
import {
  autoRecoverLegacyBudgetToWallet,
  getOrCreatePersonalWallet,
  getWalletTotalBalance,
} from "@/lib/walletSync";
import {
  collectHouseholdSurnames,
  extractMemberFirstName,
} from "@/lib/memberName";
import type {
  BudgetEntry,
  CalendarEvent,
  FamilyBirthday,
  FamilyFeedPost,
  FamilyGoal,
  KidWallet,
  MiniLoan,
  PersonalBucketTransaction,
  PersonalIncomeEntry,
  PersonalRecurringExpense,
} from "@/types/database";

function currentMonthKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function isSameLocalDay(iso: string, ref: Date): boolean {
  const d = new Date(iso);
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

export default function DashboardOverviewPage() {
  const { language, t, formatCurrency, formatDate, formatTime } = useLanguage();
  const kw = useMemo(() => getKidsWalletDictionary(language), [language]);
  const { profile, activeFamily, members, moduleSettings, loadingFamilies } =
    useFamily();

  const [loadingData, setLoadingData] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([]);
  const [customBirthdays, setCustomBirthdays] = useState<FamilyBirthday[]>([]);
  const [latestPost, setLatestPost] = useState<FamilyFeedPost | null>(null);
  const [activeGoal, setActiveGoal] = useState<FamilyGoal | null>(null);
  const [activeGoalCount, setActiveGoalCount] = useState<number>(0);
  const [safeToSpend, setSafeToSpend] = useState<number | null>(null);
  const [monthEntries, setMonthEntries] = useState<BudgetEntry[]>([]);
  const [myKidWallet, setMyKidWallet] = useState<KidWallet | null>(null);
  const [myActiveLoan, setMyActiveLoan] = useState<MiniLoan | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadHub = async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (!activeFamily) {
        setUpcomingEvents([]);
        setCustomBirthdays([]);
        setLatestPost(null);
        setActiveGoal(null);
        setActiveGoalCount(0);
        setMonthEntries([]);
        setMyKidWallet(null);
        setMyActiveLoan(null);
        return;
      }

      setLoadingData(true);
      try {
        const supabase = createClient();
        const now = new Date();
        const startOfToday = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          0,
          0,
          0
        );
        const startOfMonth = `${now.getFullYear()}-${String(
          now.getMonth() + 1
        ).padStart(2, "0")}-01`;
        const endOfMonthDate = new Date(
          now.getFullYear(),
          now.getMonth() + 1,
          0
        );
        const endOfMonth = `${endOfMonthDate.getFullYear()}-${String(
          endOfMonthDate.getMonth() + 1
        ).padStart(2, "0")}-${String(endOfMonthDate.getDate()).padStart(
          2,
          "0"
        )}`;

        const [
          eventsRes,
          birthdaysRes,
          feedRes,
          goalsRes,
          goalPostsRes,
          incomeRes,
          txRes,
          recurringRes,
          budgetRes,
          kidWalletRes,
        ] = await Promise.all([
          moduleSettings.show_calendar
            ? supabase
                .from("calendar_events")
                .select("*")
                .eq("family_id", activeFamily.id)
                .gte("end_time", startOfToday.toISOString())
                .order("start_time", { ascending: true })
                .limit(6)
            : Promise.resolve({ data: [] }),
          supabase
            .from("family_birthdays")
            .select("*")
            .eq("family_id", activeFamily.id),
          moduleSettings.show_family_feed
            ? supabase
                .from("family_feed_posts")
                .select("*")
                .eq("family_id", activeFamily.id)
                .order("created_at", { ascending: false })
                .limit(1)
            : Promise.resolve({ data: [] }),
          supabase
            .from("family_goals")
            .select("*")
            .eq("family_id", activeFamily.id)
            .eq("is_completed", false)
            .order("created_at", { ascending: false })
            .limit(1),
          supabase
            .from("family_feed_posts")
            .select("family_goal_id")
            .eq("family_id", activeFamily.id)
            .not("family_goal_id", "is", null),
          supabase
            .from("personal_income_entries")
            .select("free_to_spend_amount")
            .eq("user_id", profile.id),
          supabase
            .from("personal_bucket_transactions")
            .select("amount")
            .eq("user_id", profile.id)
            .eq("bucket", "free_to_spend"),
          supabase
            .from("personal_recurring_expenses")
            .select("amount,is_active,last_paid_month")
            .eq("user_id", profile.id),
          moduleSettings.show_family_budget
            ? supabase
                .from("budget_entries")
                .select("*")
                .eq("family_id", activeFamily.id)
                .gte("entry_date", startOfMonth)
                .lte("entry_date", endOfMonth)
            : Promise.resolve({ data: [] }),
          supabase
            .from("kid_wallets")
            .select("*")
            .eq("household_id", activeFamily.id)
            .eq("child_user_id", profile.id)
            .maybeSingle(),
        ]);

        if (cancelled) return;

        setUpcomingEvents((eventsRes.data as CalendarEvent[]) ?? []);
        if (!("error" in birthdaysRes) || !birthdaysRes.error) {
          setCustomBirthdays((birthdaysRes.data as FamilyBirthday[]) ?? []);
        }
        const posts = (feedRes.data as FamilyFeedPost[]) ?? [];
        setLatestPost(posts[0] ?? null);
        const goals = (goalsRes.data as FamilyGoal[]) ?? [];
        const topGoal = goals[0] ?? null;
        setActiveGoal(topGoal);
        const linkedGoalPosts =
          (goalPostsRes.data as { family_goal_id: string | null }[]) ?? [];
        setActiveGoalCount(
          topGoal
            ? linkedGoalPosts.filter((p) => p.family_goal_id === topGoal.id)
                .length
            : 0
        );
        setMonthEntries((budgetRes.data as BudgetEntry[]) ?? []);

        let kidW =
          (!("error" in kidWalletRes) || !kidWalletRes.error
            ? (kidWalletRes.data as KidWallet | null)
            : null) ?? null;

        const incomes =
          (incomeRes.data as Pick<
            PersonalIncomeEntry,
            "free_to_spend_amount"
          >[]) ?? [];
        const txs =
          (txRes.data as Pick<PersonalBucketTransaction, "amount">[]) ?? [];

        if (!kidW && (incomes.length > 0 || txs.length > 0)) {
          kidW = await getOrCreatePersonalWallet(
            supabase,
            activeFamily.id,
            profile.id
          );
        }

        if (kidW && (incomes.length > 0 || txs.length > 0)) {
          const { data: existingWTxs } = await supabase
            .from("wallet_transactions")
            .select("*")
            .eq("wallet_id", kidW.id)
            .limit(200);
          const recovery = await autoRecoverLegacyBudgetToWallet(
            supabase,
            profile.id,
            activeFamily.id,
            kidW,
            (existingWTxs as import("@/types/database").WalletTransaction[]) ??
              []
          );
          kidW = recovery.wallet;
        }

        if (cancelled) return;
        setMyKidWallet(kidW);
        if (kidW) {
          const { data: activeLoansData } = await supabase
            .from("mini_loans")
            .select("*")
            .eq("wallet_id", kidW.id)
            .eq("status", "active")
            .order("next_due_date", { ascending: true })
            .limit(1);
          if (!cancelled) {
            const list = (activeLoansData as MiniLoan[]) ?? [];
            setMyActiveLoan(list[0] ?? null);
          }
        } else {
          setMyActiveLoan(null);
        }
        const recs =
          (recurringRes.data as Pick<
            PersonalRecurringExpense,
            "amount" | "is_active" | "last_paid_month"
          >[]) ?? [];

        const monthKey = currentMonthKey();
        const ftsIn = incomes.reduce(
          (sum, r) => sum + Number(r.free_to_spend_amount || 0),
          0
        );
        const ftsOut = txs.reduce((sum, r) => sum + Number(r.amount || 0), 0);
        const upcomingReserves = recs
          .filter((r) => r.is_active && r.last_paid_month !== monthKey)
          .reduce((sum, r) => sum + Number(r.amount || 0), 0);

        setSafeToSpend(
          Math.round((ftsIn - ftsOut - upcomingReserves) * 100) / 100
        );
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    };

    void loadHub();
    return () => {
      cancelled = true;
    };
  }, [
    activeFamily,
    profile.id,
    moduleSettings.show_calendar,
    moduleSettings.show_family_feed,
    moduleSettings.show_family_budget,
    moduleSettings.kids_wallet_enabled,
  ]);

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
            avatar: m.profile?.avatar_url,
          },
        ])
      ),
    [members, activeFamily?.name, householdSurnames, t.common.unknownMember]
  );

  const upcomingBirthdaysSoon = useMemo(
    () =>
      buildUnifiedBirthdays(members, customBirthdays)
        .filter((b) => b.daysUntil <= 14)
        .slice(0, 3),
    [members, customBirthdays]
  );

  if (loadingFamilies) {
    return (
      <div className="space-y-2.5">
        <SkeletonBlock className="h-10 w-full rounded-xl" />
        <div className="surface-card rounded-2xl p-3">
          <SkeletonList rows={3} />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <SkeletonBlock className="h-24 w-full rounded-2xl" />
          <SkeletonBlock className="h-24 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  if (!activeFamily) {
    return <NoFamilyState />;
  }

  const now = new Date();
  const todaysEvents = upcomingEvents.filter((ev) =>
    isSameLocalDay(ev.start_time, now)
  );
  const agendaList = (todaysEvents.length > 0 ? todaysEvents : upcomingEvents).slice(
    0,
    3
  );
  const showingTodayOnly = todaysEvents.length > 0;

  const myWalletTotal = myKidWallet ? getWalletTotalBalance(myKidWallet) : null;
  const myWalletSpendable = myKidWallet
    ? Number(myKidWallet.spendable_balance) || 0
    : null;

  const goalPct = activeGoal
    ? Math.min(
        100,
        Math.round(
          (activeGoalCount / Math.max(1, activeGoal.target_count)) * 100
        )
      )
    : 0;

  const netSharedBudget = monthEntries.reduce(
    (sum, e) => sum + (e.type === "income" ? Number(e.amount) : -Number(e.amount)),
    0
  );

  const latestAuthor = latestPost?.author_id
    ? memberMap.get(latestPost.author_id)
    : null;

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Desktop Compact Spotlight Strip (kept minimal on mobile to fit single viewport) */}
      <div className="hidden overflow-hidden rounded-2xl border border-black/[0.07] bg-white sm:block">
        <div className="relative h-28 w-full bg-[#EAE4DB]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeFamily.spotlight_banner_url || DEFAULT_BANNER_URL}
            alt={activeFamily.name}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1A1816]/80 via-[#1A1816]/25 to-transparent" />
          <div className="absolute inset-x-5 bottom-3 flex items-end justify-between gap-3">
            <div className="text-white">
              <p className="text-[11px] font-medium text-white/85">
                {t.overview.welcomeBack},{" "}
                {(profile.full_name || profile.email).split(" ")[0]}
              </p>
              <h1 className="font-display text-xl font-bold tracking-tight">
                {activeFamily.name}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex -space-x-2">
                {members.slice(0, 5).map((member) => (
                  <Avatar
                    key={member.id}
                    src={member.profile?.avatar_url}
                    name={member.profile?.full_name || member.profile?.email}
                    size="sm"
                  />
                ))}
              </div>
              <span className="rounded-full bg-[#1A1816]/55 px-2.5 py-0.5 text-xs font-semibold text-white">
                {members.length}{" "}
                {members.length === 1
                  ? t.overview.memberSingular
                  : t.overview.membersCount}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 1. Single-Row Quick-Action Pill Strip (+ Event, + Memory, + Money, - Spend, + Task) */}
      {moduleSettings.show_quick_actions && (
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:grid sm:grid-cols-5 sm:gap-2">
          <Link
            href="/dashboard/calendar?new=1"
            prefetch
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#2C4C3B]/20 bg-[#2C4C3B] px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#213B2D] sm:rounded-xl sm:py-2"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>{language === "es" ? "Evento" : "Event"}</span>
          </Link>
          <Link
            href="/dashboard/my-space?tab=vault&action=memory"
            prefetch
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1816] shadow-2xs transition hover:bg-[#F3EFE8] sm:rounded-xl sm:py-2"
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#2C4C3B]" />
            <span>{language === "es" ? "+ Recuerdo" : "+ Memory"}</span>
          </Link>
          <Link
            href="/dashboard/my-space?tab=wallet&action=money"
            prefetch
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1816] shadow-2xs transition hover:bg-[#F3EFE8] sm:rounded-xl sm:py-2"
          >
            <Landmark className="h-3.5 w-3.5 shrink-0 text-[#2C4C3B]" />
            <span>{language === "es" ? "+ Dinero" : "+ Money"}</span>
          </Link>
          <Link
            href="/dashboard/my-space?tab=wallet&action=spend"
            prefetch
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1816] shadow-2xs transition hover:bg-[#F3EFE8] sm:rounded-xl sm:py-2"
          >
            <Minus className="h-3.5 w-3.5 shrink-0 text-[#C45D3E]" />
            <span>{language === "es" ? "Gasto" : "Spend"}</span>
          </Link>
          <Link
            href="/dashboard/my-space?tab=habits&action=task"
            prefetch
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1816] shadow-2xs transition hover:bg-[#F3EFE8] sm:rounded-xl sm:py-2"
          >
            <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[#3B6998]" />
            <span>{language === "es" ? "+ Tarea" : "+ Task"}</span>
          </Link>
        </div>
      )}

      {/* Pending Approvals Banner (Parents/Admins when Kids' Wallet module is enabled) */}
      {moduleSettings.kids_wallet_enabled && activeFamily.role === "admin" && (
        <AdminKidsWalletPanel mode="hub-pending" />
      )}

      {/* Active Mini-Loan Reminder Strip (if user has an active loan) */}
      {myActiveLoan && (
        <Link
          href="/dashboard/my-space?tab=wallet"
          prefetch
          className="flex items-center justify-between gap-2 rounded-2xl border border-[#C45D3E]/25 bg-[#FBF0EC] px-3 py-2 text-xs font-semibold text-[#923D23] transition hover:bg-[#F8E4DD]"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-[#C45D3E]" />
            <span className="truncate">
              {kw.activeLoanDueBadge(
                formatCurrency(Number(myActiveLoan.installment_amount)),
                myActiveLoan.next_due_date
                  ? formatDate(myActiveLoan.next_due_date, {
                      weekday: "long",
                    })
                  : kw.todayPill,
                myActiveLoan.remaining_installments,
                myActiveLoan.total_installments
              )}
            </span>
          </span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#C45D3E]" />
        </Link>
      )}

      {/* 2. Today's Agenda & Reminders Card (Events + Custom Reminders + Birthdays within 14 days) */}
      {moduleSettings.show_calendar && (
        <section className="surface-card rounded-2xl p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EAF2ED] text-[#2C4C3B]">
                <CalendarDays className="h-3.5 w-3.5" />
              </span>
              <h2 className="font-display text-sm font-bold text-[#1A1816] sm:text-base">
                {showingTodayOnly
                  ? language === "es"
                    ? "Agenda y recordatorios"
                    : "Today's Agenda & Reminders"
                  : language === "es"
                    ? "Próxima agenda y recordatorios"
                    : "Upcoming Agenda & Reminders"}
              </h2>
            </div>
            <Link
              href="/dashboard/calendar"
              prefetch
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#2C4C3B] transition hover:bg-[#EAF2ED]"
            >
              <span>{t.common.viewAll}</span>
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          <div className="mt-2.5">
            {loadingData ? (
              <SkeletonList rows={2} />
            ) : agendaList.length === 0 && upcomingBirthdaysSoon.length === 0 ? (
              <div className="flex items-center justify-between rounded-xl bg-[#FAF8F5] px-3 py-2.5 text-xs text-[#78726A]">
                <span>{t.overview.noUpcomingEvents}</span>
                <Link
                  href="/dashboard/calendar?new=1"
                  className="font-semibold text-[#2C4C3B] hover:underline"
                >
                  + {language === "es" ? "Agregar" : "Add"}
                </Link>
              </div>
            ) : (
              <ul className="divide-y divide-black/[0.06]">
                {/* Upcoming Family Birthdays within 14 days */}
                {upcomingBirthdaysSoon.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[#FAF4E6] text-[#B27E22]">
                        <Cake className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#1A1816]">
                          {language === "es"
                            ? `Cumpleaños de ${b.name}`
                            : `${b.name}'s Birthday`}
                        </p>
                        <p className="text-[11px] text-[#78726A]">
                          {formatDate(b.nextOccurrence, {
                            month: "short",
                            day: "numeric",
                          })}
                          {b.turningAge > 0 &&
                            (language === "es"
                              ? ` · Cumple ${b.turningAge}`
                              : ` · Turns ${b.turningAge}`)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                        b.daysUntil === 0
                          ? "bg-[#2C4C3B] text-white"
                          : "bg-[#FAF4E6] text-[#855F1C]"
                      }`}
                    >
                      {formatBirthdayCountdown(b.daysUntil, language)}
                    </span>
                  </li>
                ))}

                {/* Scheduled Events & Reminders */}
                {agendaList.map((event) => {
                  const memberId = event.assigned_to || event.created_by;
                  const memberColor = memberId
                    ? getMemberColor(memberId, orderedMemberIds)
                    : resolveCategoryColor(event.category, event.category_color);
                  const memberInfo = memberId ? memberMap.get(memberId) : null;
                  const isReminder = event.event_kind === "reminder";

                  return (
                    <li
                      key={event.id}
                      className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {isReminder ? (
                          <Bell className="h-3.5 w-3.5 shrink-0 text-[#B27E22]" />
                        ) : (
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: memberColor }}
                            title={memberInfo?.name}
                          />
                        )}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1A1816]">
                            {event.title}
                          </p>
                          <p className="flex items-center gap-1 text-[11px] text-[#78726A]">
                            <Clock className="h-3 w-3 shrink-0" />
                            <span>
                              {showingTodayOnly
                                ? formatTime(event.start_time)
                                : `${formatDate(event.start_time, {
                                    weekday: "short",
                                    day: "numeric",
                                  })} · ${formatTime(event.start_time)}`}
                            </span>
                            {memberInfo && (
                              <span className="truncate">
                                · {memberInfo.firstName}
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[#F3EFE8] px-2 py-0.5 text-[10.5px] font-semibold text-[#524D47]">
                        {isReminder
                          ? language === "es"
                            ? "Recordatorio"
                            : "Reminder"
                          : (t.calendar.categories[
                              event.category.toLowerCase()
                            ] ?? event.category)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}

      {/* 3. 2-Column Snapshot Strip: Total Wallet / Safe-to-Spend (Left) | Active Shared Family Goal (Right) */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        {/* Left: Personal Total Wallet / Safe-to-Spend */}
        <Link
          href="/dashboard/my-space?tab=wallet"
          prefetch
          className="surface-interactive flex flex-col justify-between rounded-2xl p-3 sm:p-4"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold tracking-[0.06em] text-[#78726A] uppercase">
              <Landmark className="h-3 w-3 text-[#2C4C3B]" />
              <span className="truncate">
                {myWalletTotal !== null
                  ? kw.totalWalletBalanceLabel
                  : language === "es"
                    ? "Disponible"
                    : "Safe-to-Spend"}
              </span>
            </span>
            <ArrowRight className="h-3 w-3 shrink-0 text-[#8A837A]" />
          </div>

          <div className="mt-2">
            {myWalletTotal !== null ? (
              <>
                <p className="font-display text-xl font-bold tracking-tight tabular-nums text-[#2C4C3B] sm:text-2xl">
                  {formatCurrency(myWalletTotal)}
                </p>
                <p className="mt-0.5 truncate text-[11px] font-medium text-[#78726A]">
                  {kw.spendableSubtitle(formatCurrency(myWalletSpendable ?? 0))}
                </p>
              </>
            ) : (
              <>
                <p
                  className={`font-display text-xl font-bold tracking-tight tabular-nums sm:text-2xl ${
                    (safeToSpend ?? 0) < 0 ? "text-[#C45D3E]" : "text-[#2C4C3B]"
                  }`}
                >
                  {loadingData && safeToSpend === null
                    ? "—"
                    : formatCurrency(safeToSpend ?? 0)}
                </p>
                <p className="mt-0.5 truncate text-[11px] text-[#78726A]">
                  {t.mySpace.budget.buckets.free_to_spend}
                </p>
              </>
            )}
          </div>
        </Link>

        {/* Right: Active Shared Family Goal */}
        <Link
          href="/dashboard/memories"
          prefetch
          className="surface-interactive flex flex-col justify-between rounded-2xl p-3 sm:p-4"
        >
          <div className="flex items-center justify-between gap-1">
            <span className="inline-flex items-center gap-1 text-[10.5px] font-bold tracking-[0.06em] text-[#78726A] uppercase">
              <Target className="h-3 w-3 text-[#2C4C3B]" />
              <span className="truncate">
                {language === "es" ? "Meta familiar" : "Family Goal"}
              </span>
            </span>
            {activeGoal && (
              <span className="shrink-0 text-[10.5px] font-bold tabular-nums text-[#2C4C3B]">
                {goalPct}%
              </span>
            )}
          </div>

          {activeGoal ? (
            <div className="mt-2">
              <p className="truncate text-xs font-bold text-[#1A1816] sm:text-sm">
                {activeGoal.title}
              </p>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EFECE6]">
                <div
                  className="h-full rounded-full bg-[#2C4C3B] transition-all duration-300"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
              <p className="mt-1 text-[10.5px] tabular-nums text-[#78726A]">
                {activeGoalCount} / {activeGoal.target_count}{" "}
                {language === "es" ? "momentos" : "moments"}
              </p>
            </div>
          ) : (
            <div className="mt-2">
              <p className="text-xs font-semibold text-[#524D47]">
                {language === "es" ? "Crea una meta" : "Set a family goal"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#78726A]">
                {language === "es" ? "Toca para iniciar" : "Tap to start"}
              </p>
            </div>
          )}
        </Link>
      </div>

      {/* 4. Latest Family Pulse Preview Card (Navigates to Feed on tap) */}
      {moduleSettings.show_family_feed && (
        <Link
          href="/dashboard/memories"
          prefetch
          className="surface-interactive block rounded-2xl p-3 sm:p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#FBF0EC] text-[#C45D3E]">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <h2 className="font-display text-xs font-bold tracking-tight text-[#1A1816] sm:text-sm">
                {t.overview.familyPulseHeading}
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2C4C3B]">
              <span>{language === "es" ? "Abrir muro" : "Open Feed"}</span>
              <ArrowRight className="h-3 w-3" />
            </span>
          </div>

          {loadingData ? (
            <div className="mt-2">
              <SkeletonBlock className="h-14 w-full rounded-xl" />
            </div>
          ) : latestPost ? (
            <div className="mt-2.5 flex items-center gap-3">
              {latestPost.photo_url ? (
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#EAE4DB]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={latestPost.photo_url}
                    alt={latestPost.title}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FAF8F5] text-[#2C4C3B] ring-1 ring-black/[0.06]">
                  {latestPost.post_type === "youtube" ? (
                    <PlayCircle className="h-5 w-5 text-[#C45D3E]" />
                  ) : latestPost.post_type === "milestone" ? (
                    <Trophy className="h-5 w-5 text-[#B27E22]" />
                  ) : (
                    <Sparkles className="h-5 w-5 text-[#2C4C3B]" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#78726A]">
                  <span className="truncate font-semibold text-[#524D47]">
                    {latestAuthor?.name || t.common.unknownMember}
                  </span>
                  <span className="shrink-0">
                    {formatDate(latestPost.activity_date, {
                      month: "short",
                      day: "numeric",
                    })}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-sm font-bold text-[#1A1816]">
                  {latestPost.title}
                </p>
                {latestPost.body && (
                  <p className="mt-0.5 line-clamp-1 text-xs text-[#6B655E]">
                    {latestPost.body}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className="mt-2 text-xs text-[#78726A]">
              {t.overview.noRecentMemories}
            </p>
          )}
        </Link>
      )}

      {/* Optional Admin-Enabled Shared Family Budget Strip */}
      {moduleSettings.show_family_budget && (
        <Link
          href="/dashboard/budget"
          prefetch
          className="surface-interactive flex items-center justify-between rounded-2xl p-3 sm:p-4"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF2ED] text-[#2C4C3B]">
              <Wallet className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-bold text-[#1A1816]">
                {t.overview.monthlyBudget}
              </p>
              <p className="text-[11px] text-[#78726A]">
                {t.overview.netBalance}
              </p>
            </div>
          </div>
          <span
            className={`font-display text-base font-bold tabular-nums ${
              netSharedBudget >= 0 ? "text-[#2C4C3B]" : "text-[#C45D3E]"
            }`}
          >
            {formatCurrency(netSharedBudget)}
          </span>
        </Link>
      )}
    </div>
  );
}
