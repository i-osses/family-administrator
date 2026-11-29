"use client";

import { useState } from "react";
import { BookMarked, Flame, Lock, Wallet } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { PersonalMemoryVault } from "@/components/my-space/PersonalMemoryVault";
import { PersonalBucketBudget } from "@/components/my-space/PersonalBucketBudget";
import { PersonalHabitsTasks } from "@/components/my-space/PersonalHabitsTasks";

export default function MySpacePage() {
  const { t, tv } = useLanguage();
  const [activeTab, setActiveTab] = useState<"vault" | "budget" | "habits">(
    "vault"
  );

  return (
    <div className="space-y-5">
      {/* Streamlined Single-Block Header (maximizes above-the-fold content on mobile) */}
      <PageHeader
        eyebrow={
          <span
            title={t.mySpace.privacyBanner}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#FBF0EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#923D23]"
          >
            <Lock className="h-3 w-3" />
            <span>{t.common.privateBadge}</span>
          </span>
        }
        title={t.mySpace.title}
        subtitle={t.mySpace.privacyBanner}
      />

      {/* Crisp Segmented Sub-Navigation */}
      <div className="max-w-lg">
        <SegmentedControl
          fullWidth
          ariaLabel={t.mySpace.title}
          value={activeTab}
          onChange={setActiveTab}
          options={[
            {
              id: "myspace-tab-vault",
              value: "vault",
              label: tv.vault.tabLabel,
              icon: <BookMarked className="h-4 w-4 text-[#245340]" />,
            },
            {
              id: "myspace-tab-budget",
              value: "budget",
              label: t.mySpace.budgetTab,
              icon: <Wallet className="h-4 w-4 text-[#3B6998]" />,
            },
            {
              id: "myspace-tab-habits",
              value: "habits",
              label: t.mySpace.habitsTab,
              icon: <Flame className="h-4 w-4 text-[#C45D3E]" />,
            },
          ]}
        />
      </div>

      {/* Active Personal Tool */}
      <div className="animate-fade-in">
        {activeTab === "vault" ? (
          <PersonalMemoryVault />
        ) : activeTab === "budget" ? (
          <PersonalBucketBudget />
        ) : (
          <PersonalHabitsTasks />
        )}
      </div>
    </div>
  );
}
