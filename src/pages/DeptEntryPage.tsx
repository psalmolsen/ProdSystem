import { useState, useEffect, useMemo, useId } from "react";
import type { FormEvent } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import { PageShell, Panel } from "@/components/app/page-shell";
import { STATIONS, TIME_SLOTS } from "@/config/stations";
import type { TimeSlot } from "@/config/stations";
import type { StationId } from "@/types/tracker";
import { CustomSelect } from "@/components/ui/custom-select";
import { useTracker } from "@/hooks/useTracker";
import { cn } from "@/lib/utils";

// ── Types ─────────────────────────────────────────────────────────────────────
interface ProcessRow {
  subProcess: string;
  output: string;
  personnel: string;
}

interface FormErrors {
  jobOrder?: string;
  date?: string;
  timeSlot?: string;
  rows?: string; // at least one row must have data
}

// ── Helpers ───────────────────────────────────────────────────────────────────
function todayValue(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── DeptEntryPage ─────────────────────────────────────────────────────────────
export function DeptEntryPage({ stationId }: { stationId: StationId }) {
  const station = STATIONS.find((s) => s.id === stationId)!;
  const { jobOrders, addEntry, addJobOrder } = useTracker();

  // ── Header state ────────────────────────────────────────────────────────────
  const [selectedJoId, setSelectedJoId] = useState<string>("");
  const [joNumber, setJoNumber] = useState<string>("");
  const [workOrderCnf, setWorkOrderCnf] = useState<string>("");
  const [workOrderCf, setWorkOrderCf] = useState<string>("");
  const [workOrderC, setWorkOrderC] = useState<string>("");
  const [brandName, setBrandName] = useState<string>("");
  const [date,     setDate]     = useState(todayValue());
  const [timeSlot, setTimeSlot] = useState<TimeSlot | "">("");
  const [errors,   setErrors]   = useState<FormErrors>({});
  const [saved,    setSaved]    = useState(false);
  const uid = useId();

  // Auto-select first JO on load
  useEffect(() => {
    if (jobOrders.length > 0 && !selectedJoId && !joNumber) {
      setSelectedJoId(jobOrders[0].id);
      const match = jobOrders[0].workOrderNumber.match(/\d+/);
      setJoNumber(match ? match[0] : "");
      setBrandName(jobOrders[0].brandName || "");
    }
  }, [jobOrders, selectedJoId, joNumber]);

  // Auto-clear saved banner
  useEffect(() => {
    if (!saved) return;
    const t = window.setTimeout(() => setSaved(false), 3000);
    return () => window.clearTimeout(t);
  }, [saved]);

  const selectedJo = useMemo(
    () => jobOrders.find((o) => o.id === selectedJoId) ?? null,
    [jobOrders, selectedJoId],
  );

  const handleJoNumberChange = (numStr: string) => {
    const cleanNum = numStr.replace(/\D/g, "");
    setJoNumber(cleanNum);
    if (!cleanNum) {
      setSelectedJoId("");
      return;
    }
    const matched = jobOrders.find((o) => {
      const digits = o.workOrderNumber.replace(/\D/g, "");
      return digits === cleanNum;
    });
    if (matched) {
      setSelectedJoId(matched.id);
      setBrandName(matched.brandName);
    } else {
      setSelectedJoId("");
    }
  };

  const handleJoSelect = (id: string) => {
    setSelectedJoId(id);
    const matched = jobOrders.find((o) => o.id === id);
    if (matched) {
      const match = matched.workOrderNumber.match(/\d+/);
      setJoNumber(match ? match[0] : "");
      setBrandName(matched.brandName);
    }
  };

  // ── Process rows state ───────────────────────────────────────────────────────
  const [rows, setRows] = useState<ProcessRow[]>(() =>
    station.subProcesses.map((sp) => ({ subProcess: sp, output: "", personnel: "" })),
  );

  // Reset rows when station changes (if this component is reused)
  useEffect(() => {
    setRows(station.subProcesses.map((sp) => ({ subProcess: sp, output: "", personnel: "" })));
    setSaved(false);
    setErrors({});
  }, [stationId, station.subProcesses]);

  const updateRow = (index: number, field: keyof Omit<ProcessRow, "subProcess">, value: string) => {
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  };

  const isRowFilled = (r: ProcessRow) => {
    const out = Number(r.output.trim());
    return r.output.trim() !== "" && out > 0;
  };

  // ── Submit ───────────────────────────────────────────────────────────────────
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: FormErrors = {};

    let targetJoId = selectedJoId;
    if (!targetJoId && joNumber) {
      const existing = jobOrders.find(
        (o) => o.workOrderNumber.replace(/\D/g, "") === joNumber,
      );
      if (existing) {
        targetJoId = existing.id;
      } else {
        const created = addJobOrder(`JO# ${joNumber}`, "Standard");
        targetJoId = created.id;
        setSelectedJoId(created.id);
      }
    }

    if (!targetJoId && !joNumber) next.jobOrder = "Enter a job order number.";
    if (!date)         next.date     = "Select a date.";
    if (!timeSlot)     next.timeSlot = "Select a time slot.";

    // At least one row must have output
    const filledRows = rows.filter(isRowFilled);
    if (filledRows.length === 0) {
      next.rows = "Enter at least one output count.";
    }

    setErrors(next);
    if (Object.keys(next).length > 0 || !targetJoId) return;

    // Save all filled rows
    for (const row of filledRows) {
      const parsedOut = Math.max(0, Math.round(Number(row.output) || 0));

      addEntry({
        jobOrderId:    targetJoId,
        station:       stationId,
        subProcess:    row.subProcess,
        personnelName: row.personnel.trim() || "—",
        good:          parsedOut,
        output:        parsedOut,
        timeSlot:      timeSlot as TimeSlot,
        entryDate:     date,
      });
    }

    // Clear counts
    setRows((prev) => prev.map((r) => ({ ...r, output: "" })));
    setSaved(true);
  };

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <PageShell
      title={station.label}
      breadcrumb={["CCB", "Production", station.label]}
    >
      <form onSubmit={submit} noValidate className="space-y-4">

        {/* ── Header card ─────────────────────────────────────────────────── */}
        <Panel title="Job details">
          <div className="grid gap-5 lg:grid-cols-3">

            {/* Sub-card 1: Job Identification */}
            <div className="flex flex-col justify-between rounded-[14px] border border-[#E5E5EA] bg-[#FBFBFC] p-4.5">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Job Identification
                </p>
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor={`${uid}-jo`}
                      className="mb-1.5 block text-[12px] font-medium text-[#1D1D1F]"
                    >
                      Job order
                    </label>
                    <div
                      className={cn(
                        "flex items-center overflow-hidden rounded-[12px] border border-[#D2D2D7] bg-white transition-all focus-within:border-[#1D1D1F] focus-within:ring-2 focus-within:ring-[#1D1D1F]/10",
                        errors.jobOrder && "border-[#ff3b30]",
                      )}
                    >
                      <span className="flex h-[42px] select-none items-center border-r border-[#D2D2D7] bg-[#F5F5F7] px-3.5 text-[12px] font-bold text-[#1D1D1F] shrink-0">
                        JO#
                      </span>
                      <input
                        id={`${uid}-jo`}
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={joNumber}
                        onChange={(e) => handleJoNumberChange(e.target.value)}
                        placeholder="e.g. 2408"
                        className="h-[42px] w-full bg-transparent px-3 text-[14px] font-medium text-[#1D1D1F] outline-none placeholder:text-[#A1A1A6]"
                      />
                    </div>
                    {errors.jobOrder && (
                      <p className="mt-1 text-[12px] text-[#ff3b30]">{errors.jobOrder}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`${uid}-brand`}
                      className="mb-1.5 block text-[12px] font-medium text-[#1D1D1F]"
                    >
                      Brand name
                    </label>
                    <input
                      id={`${uid}-brand`}
                      type="text"
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="e.g. FireMaster"
                      className="h-[42px] w-full rounded-[12px] border border-[#D2D2D7] bg-white px-3 text-[14px] font-medium text-[#1D1D1F] outline-none transition-all focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Sub-card 2: Work Order Quantities (CNF, CF, C) */}
            <div className="rounded-[14px] border border-[#E5E5EA] bg-[#FBFBFC] p-4.5">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                Work Order Quantities
              </p>
              <div className="space-y-2.5">
                {/* CNF */}
                <div className="flex items-center overflow-hidden rounded-[12px] border border-[#D2D2D7] bg-white transition-all focus-within:border-[#1D1D1F] focus-within:ring-2 focus-within:ring-[#1D1D1F]/10">
                  <span className="flex h-[40px] w-[70px] select-none items-center justify-center border-r border-[#D2D2D7] bg-[#F5F5F7] text-[12px] font-bold text-[#1D1D1F] shrink-0">
                    CNF
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={workOrderCnf}
                    onChange={(e) => setWorkOrderCnf(e.target.value.replace(/\D/g, ""))}
                    placeholder="0"
                    className="h-[40px] w-full bg-transparent px-3 text-[14px] font-medium tabular text-[#1D1D1F] outline-none placeholder:text-[#A1A1A6]"
                  />
                </div>

                {/* CF */}
                <div className="flex items-center overflow-hidden rounded-[12px] border border-[#D2D2D7] bg-white transition-all focus-within:border-[#1D1D1F] focus-within:ring-2 focus-within:ring-[#1D1D1F]/10">
                  <span className="flex h-[40px] w-[70px] select-none items-center justify-center border-r border-[#D2D2D7] bg-[#F5F5F7] text-[12px] font-bold text-[#1D1D1F] shrink-0">
                    CF
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={workOrderCf}
                    onChange={(e) => setWorkOrderCf(e.target.value.replace(/\D/g, ""))}
                    placeholder="0"
                    className="h-[40px] w-full bg-transparent px-3 text-[14px] font-medium tabular text-[#1D1D1F] outline-none placeholder:text-[#A1A1A6]"
                  />
                </div>

                {/* C */}
                <div className="flex items-center overflow-hidden rounded-[12px] border border-[#D2D2D7] bg-white transition-all focus-within:border-[#1D1D1F] focus-within:ring-2 focus-within:ring-[#1D1D1F]/10">
                  <span className="flex h-[40px] w-[70px] select-none items-center justify-center border-r border-[#D2D2D7] bg-[#F5F5F7] text-[12px] font-bold text-[#1D1D1F] shrink-0">
                    C
                  </span>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={workOrderC}
                    onChange={(e) => setWorkOrderC(e.target.value.replace(/\D/g, ""))}
                    placeholder="0"
                    className="h-[40px] w-full bg-transparent px-3 text-[14px] font-medium tabular text-[#1D1D1F] outline-none placeholder:text-[#A1A1A6]"
                  />
                </div>
              </div>
            </div>

            {/* Sub-card 3: Date & Shift Slot */}
            <div className="flex flex-col justify-between rounded-[14px] border border-[#E5E5EA] bg-[#FBFBFC] p-4.5">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Date & Shift Slot
                </p>
                <div className="space-y-3.5">
                  <div>
                    <label
                      htmlFor={`${uid}-date`}
                      className="mb-1.5 block text-[12px] font-medium text-[#1D1D1F]"
                    >
                      Date
                    </label>
                    <input
                      id={`${uid}-date`}
                      type="date"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className={cn("h-[42px] w-full rounded-[12px] border border-[#D2D2D7] bg-white px-3 text-[14px] font-medium text-[#1D1D1F] outline-none transition-all focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10", errors.date && "border-[#ff3b30]")}
                    />
                    {errors.date && (
                      <p className="mt-1 text-[12px] text-[#ff3b30]">{errors.date}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`${uid}-slot`}
                      className="mb-1.5 block text-[12px] font-medium text-[#1D1D1F]"
                    >
                      Time slot
                    </label>
                    <CustomSelect
                      value={timeSlot}
                      onChange={(val) => setTimeSlot(val as TimeSlot)}
                      options={TIME_SLOTS.map((s) => ({ value: s, label: s }))}
                      placeholder="Select slot…"
                    />
                    {errors.timeSlot && (
                      <p className="mt-1 text-[12px] text-[#ff3b30]">{errors.timeSlot}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Panel>

        {/* ── Process rows card ──────────────────────────────────────────── */}
        <Panel title="Processes">
          {/* Column headers */}
          <div className="mb-2 hidden grid-cols-[1fr_160px_220px] gap-4 border-b border-[#D2D2D7] pb-2 sm:grid">
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E73]">
              Process
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E73]">
              Output count
            </p>
            <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E73]">
              Personnel
            </p>
          </div>

          {/* Rows */}
          <div className="space-y-3">
            {rows.map((row, i) => {
              const hasValue = isRowFilled(row);
              return (
                <div
                  key={row.subProcess}
                  className={cn(
                    "grid items-center gap-3 rounded-[12px] p-3 transition-colors duration-150",
                    "sm:grid-cols-[1fr_160px_220px] sm:rounded-none sm:p-0",
                    hasValue
                      ? "bg-[rgba(0,113,227,0.05)] sm:bg-transparent"
                      : "bg-[#FAFAFA] sm:bg-transparent",
                  )}
                >
                  {/* Process name */}
                  <p className="text-[14px] font-medium text-[#1D1D1F]">
                    {row.subProcess}
                  </p>

                  {/* Output count */}
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73] sm:hidden">
                      Output count
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={row.output}
                      onChange={(e) => updateRow(i, "output", e.target.value)}
                      placeholder="—"
                      className="input-field tabular text-center"
                    />
                  </div>

                  {/* Personnel */}
                  <div>
                    <label className="mb-1 block text-[11px] text-[#6E6E73] sm:hidden">
                      Personnel
                    </label>
                    <input
                      type="text"
                      value={row.personnel}
                      onChange={(e) => updateRow(i, "personnel", e.target.value)}
                      placeholder="Name"
                      className="input-field"
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {errors.rows && (
            <p className="mt-3 text-[13px] font-medium text-[#ff3b30]">{errors.rows}</p>
          )}

          {/* Submit row */}
          <div className="mt-6 flex items-center gap-4 border-t border-[#D2D2D7] pt-5">
            <button type="submit" className="btn-primary">
              <Plus className="h-4 w-4" strokeWidth={1.5} />
              Log all entries
            </button>

            {saved && (
              <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#34c759]">
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.5} />
                Entries saved — ready for next batch.
              </div>
            )}
          </div>
        </Panel>

      </form>
    </PageShell>
  );
}
