"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  CalendarDays,
  Sparkles,
  Wallet,
  Lock,
  ChevronDown,
  Check,
  Plus,
  LogOut,
} from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { useFamily } from "@/components/dashboard/FamilyProvider";
import { BrandMark } from "@/components/ui/BrandMark";
import { LanguageToggle } from "@/components/ui/LanguageToggle";
import { Avatar } from "@/components/ui/Avatar";
import { DEFAULT_BANNER_URL } from "@/lib/constants";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { t } = useLanguage();
  const {
    profile,
    families,
    activeFamily,
    setActiveFamilyId,
    members,
    moduleSettings,
    signOut,
  } = useFamily();

  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        switcherRef.current &&
        !switcherRef.current.contains(event.target as Node)
      ) {
        setSwitcherOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const familyHubItems = [
    {
      href: "/dashboard",
      label: t.nav.overview,
      icon: LayoutDashboard,
      isActive: pathname === "/dashboard",
    },
    {
      href: "/dashboard/calendar",
      label: t.nav.calendar,
      icon: CalendarDays,
      isActive: pathname.startsWith("/dashboard/calendar"),
    },
    {
      href: "/dashboard/memories",
      label: t.nav.memories,
      icon: Sparkles,
      isActive: pathname.startsWith("/dashboard/memories"),
    },
    ...(moduleSettings.show_family_budget
      ? [
          {
            href: "/dashboard/budget",
            label: t.nav.familyBudget,
            icon: Wallet,
            isActive: pathname.startsWith("/dashboard/budget"),
          },
        ]
      : []),
    {
      href: "/dashboard/family",
      label: t.nav.family,
      icon: Users,
      isActive: pathname.startsWith("/dashboard/family"),
    },
  ];

  const isMySpaceActive = pathname.startsWith("/dashboard/my-space");

  const mobileTabs = [
    {
      href: "/dashboard",
      label: t.nav.overview,
      icon: LayoutDashboard,
      isActive: pathname === "/dashboard",
    },
    {
      href: "/dashboard/calendar",
      label: t.nav.calendar,
      icon: CalendarDays,
      isActive: pathname.startsWith("/dashboard/calendar"),
    },
    {
      href: "/dashboard/memories",
      label: t.nav.familyFeed,
      icon: Sparkles,
      isActive: pathname.startsWith("/dashboard/memories"),
    },
    {
      href: "/dashboard/my-space",
      label: t.nav.mySpace,
      icon: Lock,
      isActive: isMySpaceActive,
    },
    {
      href: "/dashboard/family",
      label: t.nav.family,
      icon: Users,
      isActive: pathname.startsWith("/dashboard/family"),
    },
  ];

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-clip bg-[#F7F5F0] text-[#1A1816]">
      {/* Desktop Sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-[252px] md:flex-col md:border-r md:border-black/[0.07] md:bg-[#FDFCFA]">
        <div className="flex h-16 items-center px-5">
          <Link href="/dashboard" className="focus:outline-none">
            <BrandMark label={t.appName} />
          </Link>
        </div>

        <nav
          className="flex-1 overflow-y-auto px-3 py-3"
          aria-label="Main navigation"
        >
          {/* Tier 1: Shared Family Hub */}
          <p className="px-3 pb-1.5 text-[10px] font-bold tracking-[0.12em] text-[#8A837A] uppercase">
            {t.nav.familyHubSection}
          </p>
          <div className="space-y-0.5">
            {familyHubItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] transition-all ${
                    item.isActive
                      ? "bg-[#EAF3EE] font-semibold text-[#1B4132] shadow-[inset_0_0_0_1px_rgba(36,83,64,0.12)]"
                      : "font-medium text-[#524D47] hover:bg-black/[0.035] hover:text-[#1A1816]"
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      item.isActive
                        ? "text-[#245340]"
                        : "text-[#8A837A] group-hover:text-[#524D47]"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>

          {/* Tier 2: Private My Space */}
          <div className="mt-6 border-t border-black/[0.06] pt-4">
            <p className="px-3 pb-1.5 text-[10px] font-bold tracking-[0.12em] text-[#8A837A] uppercase">
              {t.nav.mySpaceSection}
            </p>
            <Link
              href="/dashboard/my-space"
              className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-[13.5px] transition-all ${
                isMySpaceActive
                  ? "bg-[#FBF0EC] font-semibold text-[#923D23] shadow-[inset_0_0_0_1px_rgba(196,93,62,0.16)]"
                  : "font-medium text-[#524D47] hover:bg-black/[0.035] hover:text-[#1A1816]"
              }`}
            >
              <span className="flex min-w-0 items-center gap-3">
                <Lock
                  className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                    isMySpaceActive
                      ? "text-[#C45D3E]"
                      : "text-[#8A837A] group-hover:text-[#524D47]"
                  }`}
                />
                <span className="truncate">{t.nav.mySpace}</span>
              </span>
              <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#78726A] ring-1 ring-black/[0.07]">
                {t.common.you}
              </span>
            </Link>
          </div>
        </nav>

        {/* Active Family Spotlight Mini-Card */}
        {activeFamily && (
          <Link
            href="/dashboard/family"
            className="group mx-3 mb-3 block overflow-hidden rounded-2xl border border-black/[0.07] bg-[#F7F5F0] transition hover:border-black/[0.14]"
          >
            <div className="relative h-20 w-full bg-[#EAE4DB]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeFamily.spotlight_banner_url || DEFAULT_BANNER_URL}
                alt={activeFamily.name}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1A1816]/75 via-[#1A1816]/15 to-transparent" />
              <div className="absolute right-3 bottom-2 left-3 text-white">
                <p className="truncate text-xs font-bold tracking-tight">
                  {activeFamily.name}
                </p>
                <p className="text-[11px] text-white/80">
                  {members.length}{" "}
                  {members.length === 1
                    ? t.overview.memberSingular
                    : t.overview.membersCount}
                </p>
              </div>
            </div>
          </Link>
        )}

        {/* User Footer */}
        <div className="border-t border-black/[0.06] p-3">
          <div className="flex items-center gap-2.5 rounded-xl px-2 py-1.5">
            <Avatar
              src={profile.avatar_url}
              name={profile.full_name || profile.email}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-[#1A1816]">
                {profile.full_name || profile.email}
              </p>
              <p className="truncate text-[11px] text-[#78726A]">
                {profile.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void signOut()}
              title={t.common.signOut}
              aria-label={t.common.signOut}
              className="rounded-lg p-1.5 text-[#78726A] transition hover:bg-black/[0.05] hover:text-[#1A1816] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col md:pl-[252px]">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-black/[0.06] bg-[#F7F5F0]/88 px-3.5 backdrop-blur-xl sm:h-16 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link href="/dashboard" className="shrink-0 md:hidden">
              <BrandMark showLabel={false} />
            </Link>

            {/* Family Switcher Pill */}
            <div ref={switcherRef} className="relative min-w-0">
              <button
                type="button"
                id="family-switcher-button"
                onClick={() => setSwitcherOpen((prev) => !prev)}
                className="inline-flex max-w-[190px] items-center gap-2 rounded-full border border-black/[0.09] bg-white px-3 py-1.5 text-xs font-semibold text-[#1A1816] shadow-[0_1px_2px_rgba(26,24,22,0.04)] transition hover:border-black/[0.16] sm:max-w-[260px] sm:text-sm cursor-pointer"
                aria-expanded={switcherOpen}
                aria-haspopup="listbox"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#245340]" />
                <span className="truncate">
                  {activeFamily ? activeFamily.name : t.nav.noFamilySelected}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#78726A]" />
              </button>

              {switcherOpen && (
                <div className="animate-fade-in absolute left-0 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-[0_16px_40px_-8px_rgba(26,24,22,0.16)]">
                  <p className="px-2.5 py-1.5 text-[10px] font-bold tracking-[0.1em] text-[#8A837A] uppercase">
                    {t.nav.switchFamily}
                  </p>
                  {families.length > 0 ? (
                    <div className="max-h-56 space-y-0.5 overflow-y-auto">
                      {families.map((fam) => {
                        const selected = fam.id === activeFamily?.id;
                        return (
                          <button
                            key={fam.id}
                            type="button"
                            onClick={() => {
                              setActiveFamilyId(fam.id);
                              setSwitcherOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition cursor-pointer ${
                              selected
                                ? "bg-[#EAF3EE] font-semibold text-[#1B4132]"
                                : "text-[#1A1816] hover:bg-[#F7F5F0]"
                            }`}
                          >
                            <span className="truncate">{fam.name}</span>
                            {selected && (
                              <Check className="h-4 w-4 shrink-0 text-[#245340]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="px-2.5 py-2 text-xs text-[#78726A]">
                      {t.nav.noFamilySelected}
                    </p>
                  )}

                  <div className="mt-1 border-t border-black/[0.06] pt-1">
                    <Link
                      href="/dashboard/family#create-family"
                      onClick={() => setSwitcherOpen(false)}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-semibold text-[#245340] transition hover:bg-[#EAF3EE]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.nav.newFamily}</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <LanguageToggle compact />
            <button
              type="button"
              onClick={() => void signOut()}
              title={t.common.signOut}
              aria-label={t.common.signOut}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.09] bg-white text-[#524D47] transition hover:bg-[#F1EEE8] md:hidden cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-5xl min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 sm:pt-7 md:pb-12">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-black/[0.07] bg-white/94 backdrop-blur-xl md:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {mobileTabs.map((item) => {
            const Icon = item.icon;
            const isPrivateTab = item.href === "/dashboard/my-space";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-2 text-[10.5px] transition ${
                  item.isActive
                    ? isPrivateTab
                      ? "font-semibold text-[#C45D3E]"
                      : "font-semibold text-[#245340]"
                    : "font-medium text-[#78726A]"
                }`}
              >
                <span
                  className={`flex h-7 w-11 items-center justify-center rounded-full transition-colors ${
                    item.isActive
                      ? isPrivateTab
                        ? "bg-[#FBF0EC]"
                        : "bg-[#EAF3EE]"
                      : ""
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      item.isActive ? "stroke-[2.3]" : "stroke-[1.9]"
                    }`}
                  />
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
