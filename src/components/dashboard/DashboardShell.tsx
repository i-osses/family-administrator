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
  const { language, t } = useLanguage();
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
  const mainScrollRef = useRef<HTMLElement>(null);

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

  // Reset internal scroll smoothly when switching mobile tabs
  useEffect(() => {
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTop = 0;
    }
  }, [pathname]);

  // Prevent iOS Safari/Chrome visualViewport from scrolling when virtual keyboard appears
  useEffect(() => {
    if (typeof window === "undefined") return;
    const vv = window.visualViewport;
    if (!vv) return;

    const handleVisualViewportScroll = () => {
      if (window.innerWidth < 768) {
        window.scrollTo(0, 0);
      }
    };

    vv.addEventListener("scroll", handleVisualViewportScroll);
    return () => {
      vv.removeEventListener("scroll", handleVisualViewportScroll);
    };
  }, []);

  const familyHubItems = [
    {
      href: "/dashboard",
      label: language === "es" ? "Inicio" : "Hub",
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
      label: language === "es" ? "Muro" : "Feed",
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
      label: language === "es" ? "Inicio" : "Hub",
      icon: LayoutDashboard,
      isActive: pathname === "/dashboard",
    },
    {
      href: "/dashboard/calendar",
      label: language === "es" ? "Agenda" : "Calendar",
      icon: CalendarDays,
      isActive: pathname.startsWith("/dashboard/calendar"),
    },
    {
      href: "/dashboard/memories",
      label: language === "es" ? "Muro" : "Feed",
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
    <div className="flex h-full w-full max-w-full flex-col overflow-hidden bg-[#FAF8F5] text-[#1A1816] md:h-auto md:min-h-screen md:flex-row md:overflow-visible">
      {/* Desktop Sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:z-30 md:flex md:w-[248px] md:flex-col md:border-r md:border-black/[0.07] md:bg-[#FDFCFA]">
        <div className="flex h-14 items-center px-5">
          <Link href="/dashboard" className="focus:outline-none">
            <BrandMark label={t.appName} />
          </Link>
        </div>

        <nav
          className="flex-1 overflow-y-auto px-3 py-2"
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
                  prefetch
                  className={`group flex items-center gap-3 rounded-xl px-3 py-2 text-[13.5px] transition-colors ${
                    item.isActive
                      ? "bg-[#EAF2ED] font-semibold text-[#1F3A2C] shadow-[inset_0_0_0_1px_rgba(44,76,59,0.12)]"
                      : "font-medium text-[#524D47] hover:bg-black/[0.035] hover:text-[#1A1816]"
                  }`}
                >
                  <Icon
                    className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                      item.isActive
                        ? "text-[#2C4C3B]"
                        : "text-[#8A837A] group-hover:text-[#524D47]"
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>

          {/* Tier 2: Private My Space */}
          <div className="mt-5 border-t border-black/[0.06] pt-3.5">
            <p className="px-3 pb-1.5 text-[10px] font-bold tracking-[0.12em] text-[#8A837A] uppercase">
              {t.nav.mySpaceSection}
            </p>
            <Link
              href="/dashboard/my-space"
              prefetch
              className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[13.5px] transition-colors ${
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
            className="group mx-3 mb-3 block overflow-hidden rounded-2xl border border-black/[0.07] bg-[#FAF8F5] transition hover:border-black/[0.14]"
          >
            <div className="relative h-18 w-full bg-[#EAE4DB]">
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
                <p className="text-[10.5px] text-white/80">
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

      {/* Main App Viewport (Single-Page 100dvh Column on Mobile) */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:min-h-screen md:pl-[248px]">
        {/* Compact Fixed Single-Row Top Header (~48px mobile) */}
        <header className="z-20 flex h-12 shrink-0 items-center justify-between gap-2 border-b border-black/[0.07] bg-[#FAF8F5] px-3 sm:h-14 sm:px-6 md:sticky md:top-0 md:bg-[#FAF8F5]/92 md:backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/dashboard" className="shrink-0 md:hidden">
              <BrandMark showLabel={false} />
            </Link>

            {/* Family Switcher Pill */}
            <div ref={switcherRef} className="relative min-w-0">
              <button
                type="button"
                id="family-switcher-button"
                onClick={() => setSwitcherOpen((prev) => !prev)}
                className="inline-flex max-w-[185px] items-center gap-1.5 rounded-full border border-black/[0.09] bg-white px-2.5 py-1 text-xs font-semibold text-[#1A1816] shadow-[0_1px_2px_rgba(26,24,22,0.04)] transition hover:border-black/[0.16] sm:max-w-[260px] sm:px-3 sm:py-1.5 sm:text-sm cursor-pointer"
                aria-expanded={switcherOpen}
                aria-haspopup="listbox"
              >
                <span className="h-2 w-2 shrink-0 rounded-full bg-[#2C4C3B]" />
                <span className="truncate">
                  {activeFamily ? activeFamily.name : t.nav.noFamilySelected}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#78726A]" />
              </button>

              {switcherOpen && (
                <div className="animate-fade-in absolute left-0 z-40 mt-1.5 w-64 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-[0_16px_40px_-8px_rgba(26,24,22,0.18)]">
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
                                ? "bg-[#EAF2ED] font-semibold text-[#1F3A2C]"
                                : "text-[#1A1816] hover:bg-[#FAF8F5]"
                            }`}
                          >
                            <span className="truncate">{fam.name}</span>
                            {selected && (
                              <Check className="h-4 w-4 shrink-0 text-[#2C4C3B]" />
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
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-sm font-semibold text-[#2C4C3B] transition hover:bg-[#EAF2ED]"
                    >
                      <Plus className="h-4 w-4" />
                      <span>{t.nav.newFamily}</span>
                    </Link>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <LanguageToggle compact />
            <button
              type="button"
              onClick={() => void signOut()}
              title={t.common.signOut}
              aria-label={t.common.signOut}
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-black/[0.09] bg-white text-[#524D47] transition hover:bg-[#F3EFE8] md:hidden cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Scrollable Internal Viewport (fits primary content above bottom dock cleanly) */}
        <main
          ref={mainScrollRef}
          className="mx-auto min-h-0 w-full max-w-5xl min-w-0 flex-1 overflow-y-auto overscroll-y-contain px-3 py-2.5 sm:px-6 sm:py-5 md:overflow-visible"
        >
          {children}
        </main>

        {/* Fixed 5-Tab Bottom Navigation Dock (Mobile Flex Footer — zero overlap / zero keyboard jump) */}
        <nav
          aria-label="Mobile navigation"
          className="z-30 shrink-0 border-t border-black/[0.08] bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5">
            {mobileTabs.map((item) => {
              const Icon = item.icon;
              const isPrivateTab = item.href === "/dashboard/my-space";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  className={`flex min-w-0 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] transition-colors ${
                    item.isActive
                      ? isPrivateTab
                        ? "font-bold text-[#C45D3E]"
                        : "font-bold text-[#2C4C3B]"
                      : "font-medium text-[#78726A]"
                  }`}
                >
                  <span
                    className={`flex h-6 w-10 items-center justify-center rounded-full transition-colors ${
                      item.isActive
                        ? isPrivateTab
                          ? "bg-[#FBF0EC]"
                          : "bg-[#EAF2ED]"
                        : ""
                    }`}
                  >
                    <Icon
                      className={`h-[17px] w-[17px] ${
                        item.isActive ? "stroke-[2.3]" : "stroke-[1.9]"
                      }`}
                    />
                  </span>
                  <span className="max-w-full truncate leading-tight">
                    {item.label}
                  </span>
                </Link>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}
