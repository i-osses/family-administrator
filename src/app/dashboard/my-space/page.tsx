"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { SkeletonCards } from "@/components/ui/Skeleton";
import { PersonalMemoryVault } from "@/components/my-space/PersonalMemoryVault";
import { PersonalBucketBudget } from "@/components/my-space/PersonalBucketBudget";
import { PersonalHabitsTasks } from "@/components/my-space/PersonalHabitsTasks";
import { KidsStewardshipWallet } from "@/components/kids-wallet/KidsStewardshipWallet";

type MySpaceTab = "wallet" | "vault" | "budget" | "habits";

function MySpaceContent() {
  const { language, t } = useLanguage();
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

  const tabOptions: { id: string; value: MySpaceTab; label: string }[] = [
    {
      id: "myspace-tab-wallet",
      value: "wallet",
      label: language === "es" ? "Cartera" : "Wallet",
    },
    {
      id: "myspace-tab-vault",
      value: "vault",
      label: language === "es" ? "Bóveda" : "Vault",
    },
    {
      id: "myspace-tab-budget",
      value: "budget",
      label: language === "es" ? "Gastos" : "Budget",
    },
    {
      id: "myspace-tab-habits",
      value: "habits",
      label: language === "es" ? "Hábitos" : "Habits",
    },
  ];

  const walletAction =
    actionParam === "money" ||
    actionParam === "spend" ||
    actionParam === "loan"
      ? actionParam
      : null;

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Clean Header + Single-Word Underline Tab Bar */}
      <div className="space-y-2 sm:flex sm:items-end sm:justify-between sm:space-y-0 sm:border-b sm:border-black/[0.08]">
        <h1 className="font-display text-[26px] leading-tight font-bold tracking-tight text-[#1A1816] sm:pb-2.5 sm:text-2xl">
          {t.mySpace.title}
        </h1>

        <div
          role="tablist"
          aria-label={t.mySpace.title}
          className="grid w-full grid-cols-4 border-b border-black/[0.08] sm:w-auto sm:min-w-[340px] sm:border-b-0"
        >
          {tabOptions.map((opt) => {
            const active = activeTab === opt.value;
            return (
              <button
                key={opt.value}
                id={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(opt.value)}
                className={`relative px-1 pb-2.5 pt-1 text-center text-[15px] whitespace-nowrap transition-colors cursor-pointer sm:px-4 ${
                  active
                    ? "font-semibold text-[#2C4C3B]"
                    : "font-medium text-[#4A4640] hover:text-[#1A1816]"
                }`}
              >
                <span className="whitespace-nowrap">{opt.label}</span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-1.5 bottom-0 h-[2.5px] rounded-full bg-[#2C4C3B] sm:inset-x-3"
                  />
                )}
              </button>
            );
          })}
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
