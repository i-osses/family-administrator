import React from "react";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
  tone?: "sage" | "warm" | "neutral";
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
  tone = "sage",
}: EmptyStateProps) {
  const vesselClass =
    tone === "warm"
      ? "bg-[#FBF0EC] text-[#C45D3E]"
      : tone === "neutral"
        ? "bg-[#F1EEE8] text-[#524D47]"
        : "bg-[#EAF3EE] text-[#245340]";

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-2xl border border-black/[0.06] bg-[#FAF8F4] text-center ${
        compact ? "px-5 py-7" : "px-6 py-12"
      }`}
    >
      <div
        className={`flex items-center justify-center rounded-2xl ${vesselClass} ${
          compact ? "h-10 w-10" : "h-12 w-12"
        }`}
      >
        {icon}
      </div>
      <h3
        className={`font-display font-bold text-[#1A1816] ${
          compact ? "mt-3 text-sm" : "mt-4 text-base sm:text-lg"
        }`}
      >
        {title}
      </h3>
      {description && (
        <p
          className={`max-w-sm leading-relaxed text-[#524D47] ${
            compact ? "mt-1 text-xs" : "mt-1.5 text-sm"
          }`}
        >
          {description}
        </p>
      )}
      {action && <div className={compact ? "mt-3.5" : "mt-5"}>{action}</div>}
    </div>
  );
}
