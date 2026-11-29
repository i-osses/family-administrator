import { Home } from "lucide-react";

export function BrandMark({
  showLabel = true,
  label = "Family Administrator",
}: {
  showLabel?: boolean;
  label?: string;
}) {
  return (
    <div className="inline-flex items-center gap-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2C4C3B] text-white shadow-xs sm:h-9 sm:w-9">
        <Home className="h-4.5 w-4.5 stroke-[2.2]" />
      </span>
      {showLabel && (
        <span className="font-display text-base font-bold tracking-tight text-[#1A1816]">
          {label}
        </span>
      )}
    </div>
  );
}
