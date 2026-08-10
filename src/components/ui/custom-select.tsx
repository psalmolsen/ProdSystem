import { useState, useRef, useEffect } from "react";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CustomSelectOption {
  value: string;
  label: string;
}

interface CustomSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: CustomSelectOption[];
  placeholder?: string;
  className?: string;
  buttonClassName?: string;
  menuClassName?: string;
  menuAlign?: "left" | "right";
  disabled?: boolean;
}

export function CustomSelect({
  value,
  onChange,
  options,
  placeholder = "Select option...",
  className,
  buttonClassName,
  menuClassName,
  menuAlign = "left",
  disabled = false,
}: CustomSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} className={cn("relative inline-block text-left", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setIsOpen((prev) => !prev)}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-[12px] border border-[#D2D2D7] bg-white px-3.5 text-[13px] font-semibold text-[#1D1D1F] transition-all hover:border-[#1D1D1F] focus:border-[#1D1D1F] focus:outline-none focus:ring-2 focus:ring-[#1D1D1F]/10 cursor-pointer shadow-xs disabled:opacity-50 disabled:cursor-not-allowed",
          buttonClassName,
        )}
      >
        <span className="truncate">{selectedOption ? selectedOption.label : value || placeholder}</span>
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-current shrink-0 opacity-70 transition-transform duration-200 ml-1",
            isOpen && "rotate-180",
          )}
        />
      </button>

      {isOpen && (
        <div
          className={cn(
            "absolute top-[calc(100%+4px)] z-50 max-h-60 overflow-y-auto rounded-[12px] border border-[#E5E5EA] bg-white p-1.5 shadow-[0_8px_30px_rgba(0,0,0,0.12)] min-w-[130px]",
            menuAlign === "right" ? "right-0" : "left-0",
            menuClassName,
          )}
        >
          {options.length === 0 ? (
            <div className="px-3 py-2 text-[12px] text-[#6E6E73]">{placeholder}</div>
          ) : (
            options.map((opt) => {
              const isSelected = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setIsOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-left text-[13px] transition-colors cursor-pointer mb-0.5 last:mb-0",
                    isSelected
                      ? "bg-[#1D1D1F] text-white font-bold"
                      : "text-[#1D1D1F] font-medium hover:bg-[#F5F5F7]",
                  )}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-white ml-2" />}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
