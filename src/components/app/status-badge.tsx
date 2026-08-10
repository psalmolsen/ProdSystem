import { cn } from "@/lib/utils";
import type { StatusKey } from "@/lib/ccb-data";
import { STATUS_LABEL } from "@/lib/ccb-data";

const styles: Record<StatusKey, string> = {
  receiving: "bg-[#F5F5F7] text-[#1D1D1F] ring-1 ring-[#E5E5EA]",
  inspection: "bg-[#F5F5F7] text-[#1D1D1F] ring-1 ring-[#E5E5EA]",
  processing: "bg-[#1D1D1F] text-white ring-1 ring-[#1D1D1F]",
  completed: "bg-[#F5F5F7] text-[#1D1D1F] ring-1 ring-[#E5E5EA]",
  delivered: "bg-[#1D1D1F] text-white ring-1 ring-[#1D1D1F]",
  pending: "bg-[#F5F5F7] text-[#6E6E73] ring-1 ring-[#E5E5EA]",
  rejected: "bg-[#F5F5F7] text-[#1D1D1F] ring-1 ring-[#D2D2D7]",
  rework: "bg-[#F5F5F7] text-[#1D1D1F] ring-1 ring-[#E5E5EA]",
  inactive: "bg-[#F5F5F7] text-[#8E8E93] ring-1 ring-[#E5E5EA]",
};

export function StatusBadge({ status, className }: { status: StatusKey; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider",
        styles[status],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
      {STATUS_LABEL[status]}
    </span>
  );
}
