"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BookMarked, Flame, Landmark, Lock, Wallet } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { getKidsWalletDictionary } from "@/lib/i18n/kidsWalletDictionary";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { PersonalMemoryVault } from "@/components/my-space/PersonalMemoryVault";
import { PersonalBucketBudget } from "@/components/my-space/PersonalBucketBudget";
import { PersonalHabitsTasks } from "@/components/my-space/PersonalHabitsTasks";
import { KidsStewardshipWallet } from "@/components/kids-wallet/KidsStewardshipWallet";

type MySpaceTab = "wallet" | "vault" | "budget" | "habits";

function MySpaceContent() {
  const { language, t, tv } = useLanguage();
  const kw = useMemo(() => getKidsWalletDictionary(language), [language]);
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const actionParam = searchParams.get("action");

  const initialTab: MySpaceTab =
    tabParam === "vault"
      ? "vault"
      : tabParam === "budget"
        ? "budget"
        : tabParam === "habits"
          ? "habits"
          : "wallet";

  const [activeTab, setActiveTab] = useState<MySpaceTab>(initialTab);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (
        tabParam === "wallet" ||
        tabParam === "vault" ||
        tabParam === "budget" ||
        tabParam === "habits"
      ) {
        setActiveTab(tabParam);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [tabParam]);

  const tabOptions = [
    {
      id: "myspace-tab-wallet",
      value: "wallet" as const,
      label: kw.tabLabel,
      icon: <Landmark className="h-3.5 w-3.5 text-[#2C4C3B]" />,
    },
    {
      id: "myspace-tab-vault",
      value: "vault" as const,
      label: tv.vault.tabLabel,
      icon: <BookMarked className="h-3.5 w-3.5 text-[#2C4C3B]" />,
    },
    {
      id: "myspace-tab-budget",
      value: "budget" as const,
      label: t.mySpace.budgetTab,
      icon: <Wallet className="h-3.5 w-3.5 text-[#3B6998]" />,
    },
    {
      id: "myspace-tab-habits",
      value: "habits" as const,
      label: language === "es" ? "Hábitos" : "Habits",
      icon: <Flame className="h-3.5 w-3.5 text-[#C45D3E]" />,
    },
  ];

  const walletAction =
    actionParam === "money" ||
    actionParam === "spend" ||
    actionParam === "loan"
      ? actionParam
      : null;

  return (
    <div className="space-y-2.5 sm:space-y-4">
      {/* Compact Single-Row Header + Segmented Pill Switcher */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              title={t.mySpace.privacyBanner}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#FBF0EC] text-[#C45D3E]"
            >
              <Lock className="h-3.5 w-3.5" />
            </span>
            <h1 className="font-display text-lg font-bold tracking-tight text-[#1A1816] sm:text-xl">
              {t.mySpace.title}
            </h1>
          </div>
          <span className="rounded-full bg-[#FBF0EC] px-2 py-0.5 text-[10px] font-semibold text-[#923D23] sm:hidden">
            {t.common.privateBadge}
          </span>
        </div>

        <div className="w-full sm:w-auto sm:min-w-[400px]">
          <SegmentedControl
            fullWidth
            size="sm"
            ariaLabel={t.mySpace.title}
            value={activeTab}
            onChange={setActiveTab}
            options={tabOptions}
          />
        </div>
      </div>

      {/* Active Personal Tool */}
      <div>
        {activeTab === "wallet" ? (
          <KidsStewardshipWallet autoOpenSheet={walletAction} />
        ) : activeTab === "vault" ? (
          <PersonalMemoryVault autoOpenCreate={actionParam === "memory"} />
        ) : activeTab === "budget" ? (
          <PersonalBucketBudget autoOpenIncome={actionParam === "income"} />
        ) : (
          <PersonalHabitsTasks autoOpenTask={actionParam === "task"} />
        )}
      </div>
    </div>
  );
}

export default function MySpacePage() {
  return (
    <Suspense fallback={<SkeletonCards count={2} />}>
      <MySpaceContent />
    </Suspense>
  );
}
