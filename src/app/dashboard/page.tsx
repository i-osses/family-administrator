"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  CalendarDays,
  Sparkles,
  Users,
  ArrowRight,
  Plus,
  TrendingUp,
  TrendingDown,
  Scale,
  Lock,
  PlayCircle,
  Trophy,
  Wallet,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { NoFamilyState } from "@/components/dashboard/NoFamilyState";
import { Avatar } from "@/components/ui/Avatar";
import { EmptyState } from "@/components/ui/EmptyState";
import { SkeletonBlock, SkeletonList } from "@/components/ui/Skeleton";
import { DEFAULT_BANNER_URL, resolveCategoryColor } from "@/lib/constants";
import type {
  BudgetEntry,
  CalendarEvent,
  FamilyFeedPost,
} from "@/types/database";

export default function DashboardOverviewPage() {
  const { t, formatCurrency, formatDate, formatTime } = useLanguage();
  const { profile, activeFamily, members, moduleSettings, loadingFamilies } =
    useFamily();

  const [loadingData, setLoadingData] = useState(false);
  const [upcomingEvents, setUpcomingEvents] = useState<CalendarEvent[]>([]);
  const [recentPosts, setRecentPosts] = useState<FamilyFeedPost[]>([]);
  const [monthEntries, setMonthEntries] = useState<BudgetEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    const loadOverview = async () => {
      await Promise.resolve();
      if (cancelled) return;

      if (!activeFamily) {
        setUpcomingEvents([]);
        setRecentPosts([]);
        setMonthEntries([]);
        return;
      }

      setLoadingData(true);
      try {
        const supabase = createClient();
        const now = new Date();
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

        const [eventsRes, feedRes, budgetRes] = await Promise.all([
          moduleSettings.show_calendar
            ? supabase
                .from("calendar_events")
                .select("*")
                .eq("family_id", activeFamily.id)
                .gte("end_time", now.toISOString())
                .order("start_time", { ascending: true })
                .limit(5)
            : Promise.resolve({ data: [] }),
          moduleSettings.show_family_feed
            ? supabase
                .from("family_feed_posts")
                .select("*")
                .eq("family_id", activeFamily.id)
                .order("created_at", { ascending: false })
                .limit(4)
            : Promise.resolve({ data: [] }),
          moduleSettings.show_family_budget
            ? supabase
                .from("budget_entries")
                .select("*")
                .eq("family_id", activeFamily.id)
                .gte("entry_date", startOfMonth)
                .lte("entry_date", endOfMonth)
            : Promise.resolve({ data: [] }),
        ]);

        if (cancelled) return;
        setUpcomingEvents((eventsRes.data as CalendarEvent[]) ?? []);
        setRecentPosts((feedRes.data as FamilyFeedPost[]) ?? []);
        setMonthEntries((budgetRes.data as BudgetEntry[]) ?? []);
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    };

    void loadOverview();
    return () => {
      cancelled = true;
    };
  }, [
    activeFamily,
    moduleSettings.show_calendar,
    moduleSettings.show_family_feed,
    moduleSettings.show_family_budget,
  ]);

  if (loadingFamilies) {
    return (
      <div className="space-y-6">
        <SkeletonBlock className="h-52 w-full rounded-3xl" />
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="surface-card rounded-2xl p-6">
            <SkeletonList rows={3} />
          </div>
          <div className="surface-card rounded-2xl p-6">
            <SkeletonList rows={3} />
          </div>
        </div>
      </div>
    );
  }

  if (!activeFamily) {
    return <NoFamilyState />;
  }

  const totalIncome = monthEntries
    .filter((e) => e.type === "income")
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const totalExpenses = monthEntries
    .filter((e) => e.type === "expense")
    .reduce((sum, e) => sum + Number(e.amount), 0);
  const netBalance = totalIncome - totalExpenses;

  const memberMap = new Map(
    members.map((m) => [
      m.user_id,
      m.profile?.full_name || m.profile?.email || t.common.unknownMember,
    ])
  );

  const firstName =
    (profile.full_name || profile.email).split(" ")[0] || profile.email;

  return (
    <div className="space-y-6">
      {/* Editorial Spotlight Hero */}
      <section className="surface-card overflow-hidden rounded-3xl">
        <div className="relative h-44 w-full bg-[#EAE4DB] sm:h-52">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={activeFamily.spotlight_banner_url || DEFAULT_BANNER_URL}
            alt={activeFamily.name}
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#1A1816]/82 via-[#1A1816]/25 to-transparent" />
          <div className="absolute inset-x-5 bottom-4 flex flex-col justify-between gap-3 sm:inset-x-7 sm:bottom-5 sm:flex-row sm:items-end">
            <div className="text-white">
              <p className="text-xs font-medium text-white/85">
                {t.overview.welcomeBack}, {firstName}
              </p>
              <h1 className="mt-0.5 font-display text-2xl font-bold tracking-tight sm:text-3xl">
                {activeFamily.name}
              </h1>
            </div>
            <div className="flex items-center gap-2.5">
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
              <span className="rounded-full bg-white/18 px-3 py-1 text-xs font-semibold text-white backdrop-blur-md">
                {members.length}{" "}
                {members.length === 1
                  ? t.overview.memberSingular
                  : t.overview.membersCount}
              </span>
            </div>
          </div>
        </div>

        {/* Sleek Pill Quick Actions (Admin controlled) */}
        {moduleSettings.show_quick_actions && (
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto bg-white px-4 py-3 sm:px-6">
            <Link
              href="/dashboard/calendar"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-black/[0.08] bg-[#FAF8F4] px-3.5 py-2 text-xs font-semibold text-[#1A1816] transition hover:border-black/[0.16] hover:bg-[#F1EEE8]"
            >
              <Plus className="h-3.5 w-3.5 text-[#3B6998]" />
              <span>{t.overview.addEvent}</span>
            </Link>
            <Link
              href="/dashboard/memories"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-black/[0.08] bg-[#FAF8F4] px-3.5 py-2 text-xs font-semibold text-[#1A1816] transition hover:border-black/[0.16] hover:bg-[#F1EEE8]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#245340]" />
              <span>{t.overview.logMemory}</span>
            </Link>
            <Link
              href="/dashboard/my-space"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#EED6CD] bg-[#FDF6F3] px-3.5 py-2 text-xs font-semibold text-[#923D23] transition hover:bg-[#FBF0EC]"
            >
              <Lock className="h-3.5 w-3.5 text-[#C45D3E]" />
              <span>{t.overview.openMySpace}</span>
            </Link>
            <Link
              href="/dashboard/family"
              className="inline-flex shrink-0 items-center gap-2 rounded-full border border-black/[0.08] bg-[#FAF8F4] px-3.5 py-2 text-xs font-semibold text-[#1A1816] transition hover:border-black/[0.16] hover:bg-[#F1EEE8]"
            >
              <Users className="h-3.5 w-3.5 text-[#9E7022]" />
              <span>{t.overview.manageFamily}</span>
            </Link>
          </div>
        )}
      </section>

      {/* Admin-Enabled Shared Family Budget Snapshot (Hidden by default) */}
      {moduleSettings.show_family_budget && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Wallet className="h-4.5 w-4.5 text-[#245340]" />
              <h2 className="font-display text-base font-bold text-[#1A1816]">
                {t.overview.monthlyBudget}
              </h2>
            </div>
            <Link
              href="/dashboard/budget"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#245340] hover:underline"
            >
              <span>{t.common.viewAll}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78726A]">
                <span>{t.overview.totalIncome}</span>
                <TrendingUp className="h-4 w-4 text-[#245340]" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#245340]">
                {loadingData ? "—" : formatCurrency(totalIncome)}
              </p>
            </div>
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78726A]">
                <span>{t.overview.totalExpenses}</span>
                <TrendingDown className="h-4 w-4 text-[#C45D3E]" />
              </div>
              <p className="mt-2 font-display text-2xl font-bold tabular-nums text-[#C45D3E]">
                {loadingData ? "—" : formatCurrency(totalExpenses)}
              </p>
            </div>
            <div className="surface-card rounded-2xl p-5">
              <div className="flex items-center justify-between text-xs font-semibold text-[#78726A]">
                <span>{t.overview.netBalance}</span>
                <Scale className="h-4 w-4 text-[#524D47]" />
              </div>
              <p
                className={`mt-2 font-display text-2xl font-bold tabular-nums ${
                  netBalance >= 0 ? "text-[#1A1816]" : "text-[#C45D3E]"
                }`}
              >
                {loadingData ? "—" : formatCurrency(netBalance)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Family Hub Core Modules: Shared Calendar + Family Pulse Feed */}
      {(moduleSettings.show_calendar || moduleSettings.show_family_feed) && (
        <div
          className={`grid gap-6 ${
            moduleSettings.show_calendar && moduleSettings.show_family_feed
              ? "lg:grid-cols-2"
              : "grid-cols-1"
          }`}
        >
          {/* Shared Calendar Widget */}
          {moduleSettings.show_calendar && (
            <section className="surface-card flex flex-col rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#EAF3EE] text-[#245340]">
                    <CalendarDays className="h-4 w-4" />
                  </span>
                  <h2 className="font-display text-base font-bold text-[#1A1816]">
                    {t.overview.upcomingEvents}
                  </h2>
                </div>
                <Link
                  href="/dashboard/calendar"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#245340] transition hover:bg-[#EAF3EE]"
                >
                  <span>{t.common.viewAll}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4 flex-1">
                {loadingData ? (
                  <SkeletonList rows={3} />
                ) : upcomingEvents.length === 0 ? (
                  <EmptyState
                    compact
                    icon={<CalendarDays className="h-5 w-5" />}
                    title={t.overview.noUpcomingEvents}
                    action={
                      <Link
                        href="/dashboard/calendar"
                        className="btn-secondary py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t.overview.addEvent}</span>
                      </Link>
                    }
                  />
                ) : (
                  <ul className="divide-y divide-black/[0.06]">
                    {upcomingEvents.map((event) => {
                      const dotColor = resolveCategoryColor(
                        event.category,
                        event.category_color
                      );
                      const categoryLabel =
                        t.calendar.categories[event.category.toLowerCase()] ??
                        event.category;

                      return (
                        <li
                          key={event.id}
                          className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-[#1A1816]">
                                {event.title}
                              </p>
                              <p className="mt-0.5 text-xs text-[#78726A]">
                                {formatDate(event.start_time, {
                                  weekday: "short",
                                  month: "short",
                                  day: "numeric",
                                })}{" "}
                                · {formatTime(event.start_time)}
                              </p>
                            </div>
                          </div>
                          <span className="shrink-0 rounded-full bg-[#F1EEE8] px-2.5 py-0.5 text-[11px] font-semibold text-[#524D47]">
                            {categoryLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          )}

          {/* Family Pulse Feed Widget */}
          {moduleSettings.show_family_feed && (
            <section className="surface-card flex flex-col rounded-2xl p-5 sm:p-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#FBF0EC] text-[#C45D3E]">
                    <Sparkles className="h-4 w-4" />
                  </span>
                  <h2 className="font-display text-base font-bold text-[#1A1816]">
                    {t.overview.familyPulseHeading}
                  </h2>
                </div>
                <Link
                  href="/dashboard/memories"
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-[#245340] transition hover:bg-[#EAF3EE]"
                >
                  <span>{t.common.viewAll}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="mt-4 flex-1">
                {loadingData ? (
                  <SkeletonList rows={3} />
                ) : recentPosts.length === 0 ? (
                  <EmptyState
                    compact
                    tone="warm"
                    icon={<Sparkles className="h-5 w-5" />}
                    title={t.overview.noRecentMemories}
                    action={
                      <Link
                        href="/dashboard/memories"
                        className="btn-secondary py-1.5 text-xs"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{t.overview.logMemory}</span>
                      </Link>
                    }
                  />
                ) : (
                  <ul className="space-y-2.5">
                    {recentPosts.map((post) => {
                      const authorName = post.author_id
                        ? memberMap.get(post.author_id)
                        : t.common.unknownMember;
                      return (
                        <li
                          key={post.id}
                          className="rounded-xl border border-black/[0.05] bg-[#FAF8F4] p-3.5 transition hover:border-black/[0.11]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#78726A]">
                              {post.post_type === "youtube" && (
                                <PlayCircle className="h-3.5 w-3.5 text-[#C45D3E]" />
                              )}
                              {post.post_type === "milestone" && (
                                <Trophy className="h-3.5 w-3.5 text-[#B27E22]" />
                              )}
                              <span>
                                {t.feed.postTypes[post.post_type]} ·{" "}
                                {authorName}
                              </span>
                            </span>
                            <span className="shrink-0 text-[11px] text-[#8A837A]">
                              {formatDate(post.activity_date)}
                            </span>
                          </div>
                          <h3 className="mt-1 truncate text-sm font-semibold text-[#1A1816]">
                            {post.title}
                          </h3>
                          {post.body && (
                            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#524D47]">
                              {post.body}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Compact Private My Space Strip */}
      <Link
        href="/dashboard/my-space"
        className="surface-interactive group flex flex-col justify-between gap-4 rounded-2xl border-[#EEDAD2] bg-gradient-to-r from-white via-white to-[#FDF6F3] p-5 sm:flex-row sm:items-center sm:px-6"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FBF0EC] text-[#C45D3E]">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-[#1A1816]">
                {t.overview.mySpaceCalloutTitle}
              </h2>
              <span className="rounded-full bg-[#FBF0EC] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#923D23]">
                {t.common.privateBadge}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#524D47] sm:text-sm">
              {t.overview.mySpaceCalloutDesc}
            </p>
          </div>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 self-start text-sm font-semibold text-[#245340] transition group-hover:translate-x-0.5 sm:self-center">
          <span>{t.overview.mySpaceCalloutButton}</span>
          <ArrowRight className="h-4 w-4" />
        </span>
      </Link>
    </div>
  );
}
