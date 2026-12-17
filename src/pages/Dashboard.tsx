import { useState, useEffect, useMemo, useCallback } from "react";
import { ClipboardList, Plus, Zap, RefreshCw, ChevronLeft, ChevronRight, CheckCircle2, X, ArrowRight } from "lucide-react";
import { PageShell } from "@/components/app/page-shell";
import { ProductionLanes } from "@/components/tracker/production-lanes";
import type { StepSelection } from "@/components/tracker/production-lanes";
import { NewJobOrderForm } from "@/components/tracker/new-job-order-form";
import { FLAT_STEPS } from "@/config/stations";
import type { Bottleneck } from "@/types/tracker";
import type { JobOrder } from "@/types/jobOrder";
import type { ProductionEntry } from "@/types/production";
import { createJobOrder, getAllJobOrders } from "@/services/firestore/jobOrderService";
import { getJobOrderProductionStepTotals, getProductionEntriesForStep, getProductionTimeSlotsForDate } from "@/services/firestore/productionService";
import { todayIsoDate, addDaysToIsoDate } from "@/utils/date";
import { cn } from "@/lib/utils";
import { CustomSelect } from "@/components/ui/custom-select";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-1 text-[22px] font-semibold tabular tracking-[-0.02em] text-[#1D1D1F]">
        {value}
      </p>
    </div>
  );
}

const PRESET_SHIFT_LABELS: Record<string, string> = {
  "6-8": "6:00 AM – 8:00 AM",
  "8-10": "8:00 AM – 10:00 AM",
  "11-1": "11:00 AM – 1:00 PM",
  "1-3": "1:00 PM – 3:00 PM",
  "3-5": "3:00 PM – 5:00 PM",
  "5-7": "5:00 PM – 7:00 PM",
  "7-9": "7:00 PM – 9:00 PM",
};

const PRESET_SHIFT_STARTS: Record<string, number> = {
  "6-8": 360,
  "8-10": 480,
  "11-1": 660,
  "1-3": 780,
  "3-5": 900,
  "5-7": 1020,
  "7-9": 1140,
};

function formatCustomTime(value: string): string {
  const [hourValue, minute] = value.split(":");
  const hour = Number(hourValue);
  const suffix = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;
  return `${displayHour}:${minute} ${suffix}`;
}

function formatShiftLabel(slot: string): string {
  const customRange = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(slot);
  return customRange
    ? `${formatCustomTime(customRange[1])} – ${formatCustomTime(customRange[2])}`
    : PRESET_SHIFT_LABELS[slot] ?? slot;
}

function getShiftStartMinutes(slot: string): number {
  if (slot in PRESET_SHIFT_STARTS) return PRESET_SHIFT_STARTS[slot];
  const customRange = /^(\d{2}):(\d{2})-/.exec(slot);
  return customRange ? Number(customRange[1]) * 60 + Number(customRange[2]) : Number.MAX_SAFE_INTEGER;
}

export function Dashboard() {
  const [jobOrders, setJobOrders] = useState<JobOrder[]>([]);
  const [selectedJobOrderId, setSelectedJobOrderId] = useState<string | null>(null);
  const [totals, setTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadingTotals, setLoadingTotals] = useState(false);

  // Date and Shift Slot Filter state
  const [filterDate, setFilterDate] = useState<string>(todayIsoDate());
  const [filterSlot, setFilterSlot] = useState<string>("All");
  const [savedTimeSlots, setSavedTimeSlots] = useState<string[]>([]);
  const [loadingTimeSlots, setLoadingTimeSlots] = useState(false);

  const [selectedStep, setSelectedStep] = useState<StepSelection | null>(null);
  const [stepEntries, setStepEntries] = useState<ProductionEntry[]>([]);
  const [loadingStepEntries, setLoadingStepEntries] = useState(false);
  const [showNewOrder, setShowNewOrder] = useState(false);

  // Log Entry Confirmation Modal State
  const [isLogEntryModalOpen, setIsLogEntryModalOpen] = useState(false);
  const [modalSelectedJoId, setModalSelectedJoId] = useState<string>("");

  // Job Order Pagination Index
  const currentJoIndex = useMemo(
    () => jobOrders.findIndex((jo) => jo.id === selectedJobOrderId),
    [jobOrders, selectedJobOrderId],
  );

  const handlePrevJobOrder = () => {
    if (jobOrders.length === 0) return;
    const prevIdx = currentJoIndex <= 0 ? jobOrders.length - 1 : currentJoIndex - 1;
    setSelectedJobOrderId(jobOrders[prevIdx].id);
    setSelectedStep(null);
  };

  const handleNextJobOrder = () => {
    if (jobOrders.length === 0) return;
    const nextIdx = currentJoIndex >= jobOrders.length - 1 ? 0 : currentJoIndex + 1;
    setSelectedJobOrderId(jobOrders[nextIdx].id);
    setSelectedStep(null);
  };

  // Date Prev / Next helpers
  const handlePrevDate = () => {
    setFilterDate(addDaysToIsoDate(filterDate, -1));
  };

  const handleNextDate = () => {
    setFilterDate(addDaysToIsoDate(filterDate, 1));
  };

  // 1. Fetch Job Orders list from Firestore
  const loadJobOrders = useCallback(async () => {
    setLoading(true);
    try {
      const orders = await getAllJobOrders();
      setJobOrders(orders);
      if (orders.length > 0 && !selectedJobOrderId) {
        setSelectedJobOrderId(orders[0].id);
      }
    } catch (err) {
      console.error("Failed to load Job Orders from Firestore:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedJobOrderId]);

  useEffect(() => {
    loadJobOrders();
  }, [loadJobOrders]);

  // 2. Fetch step totals from Cloud Firestore with Date & Shift filters
  const loadStepTotals = useCallback(async () => {
    if (!selectedJobOrderId) {
      setTotals({});
      return;
    }
    setLoadingTotals(true);
    try {
      const stepTotals = await getJobOrderProductionStepTotals(selectedJobOrderId, {
        dateStr: filterDate,
        timeSlot: filterSlot,
      });
      setTotals(stepTotals);
    } catch (err) {
      console.error("Failed to load production step totals from Firestore:", err);
    } finally {
      setLoadingTotals(false);
    }
  }, [selectedJobOrderId, filterDate, filterSlot]);

  useEffect(() => {
    loadStepTotals();
  }, [loadStepTotals]);

  useEffect(() => {
    if (!selectedJobOrderId) {
      setSavedTimeSlots([]);
      setLoadingTimeSlots(false);
      return;
    }

    let cancelled = false;
    setLoadingTimeSlots(true);
    getProductionTimeSlotsForDate(selectedJobOrderId, filterDate)
      .then((slots) => {
        if (!cancelled) {
          const sortedSlots = [...slots].sort((a, b) => getShiftStartMinutes(a) - getShiftStartMinutes(b));
          setSavedTimeSlots(sortedSlots);
          setFilterSlot((current) => current === "All" || sortedSlots.includes(current) ? current : "All");
        }
      })
      .catch((error) => {
        console.error("Failed to load saved production shifts:", error);
        if (!cancelled) setSavedTimeSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingTimeSlots(false);
      });

    return () => { cancelled = true; };
  }, [selectedJobOrderId, filterDate]);

  const shiftOptions = useMemo(() => [
    { value: "All", label: "All shifts" },
    ...savedTimeSlots.map((slot) => ({
      value: slot,
      label: slot in PRESET_SHIFT_LABELS ? formatShiftLabel(slot) : `Custom: ${formatShiftLabel(slot)}`,
    })),
  ], [savedTimeSlots]);

  useEffect(() => {
    if (!selectedJobOrderId || !selectedStep || filterDate === "All") {
      setStepEntries([]);
      setLoadingStepEntries(false);
      return;
    }

    let cancelled = false;
    setLoadingStepEntries(true);
    const processName =
      selectedStep.station === "CTC1" && selectedStep.subProcess === "Sorting/Cleaning Valve"
        ? "Sorting"
        : selectedStep.station === "Cosmetics" && selectedStep.subProcess === "Tacking/Weighing"
          ? "Tacking / Weighing"
          : selectedStep.station === "Cosmetics" && selectedStep.subProcess === "TW/Warning/RQ"
            ? "TW / Warning / RQ"
            : selectedStep.subProcess;

    getProductionEntriesForStep({
      jobOrderId: selectedJobOrderId,
      dateStr: filterDate,
      department: selectedStep.station,
      processName,
      timeSlot: filterSlot,
    })
      .then((entries) => {
        if (!cancelled) setStepEntries(entries);
      })
      .catch((error) => {
        console.error("Failed to load personnel output for production step:", error);
        if (!cancelled) setStepEntries([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingStepEntries(false);
      });

    return () => { cancelled = true; };
  }, [selectedJobOrderId, selectedStep, filterDate, filterSlot]);

  const selectedJobOrder = useMemo(
    () => jobOrders.find((order) => order.id === selectedJobOrderId) ?? null,
    [jobOrders, selectedJobOrderId],
  );

  // Derive Busiest Step (Overload) from filtered Firestore totals
  const overload = useMemo<Bottleneck | null>(() => {
    let best: Bottleneck | null = null;
    for (const step of FLAT_STEPS) {
      const total = totals[step.key] ?? 0;
      if (total > 0 && (best === null || total > best.total)) {
        best = {
          station: step.station,
          subProcess: step.subProcess,
          key: step.key,
          total,
        };
      }
    }
    return best;
  }, [totals]);

  // Calculate high-level stats for filtered view
  const orderTotal = useMemo(
    () => Object.values(totals).reduce((sum, v) => sum + v, 0),
    [totals],
  );
  const goodTotal = totals["Cosmetics::Good"] ?? 0;

  // Calculate target total quantity for selected Job Order
  const targetTotal = useMemo(() => {
    if (!selectedJobOrder) return 0;
    const size11 = Number(selectedJobOrder.size11kg || 0);
    const size22 = Number(selectedJobOrder.size22kg || 0);
    const size50 = Number(selectedJobOrder.size50kg || 0);
    const variantSum = size11 + size22 + size50;
    const cnf = Number(selectedJobOrder.cnf || 0);
    const cf = Number(selectedJobOrder.cf || 0);
    const cn = Number(selectedJobOrder.cn || selectedJobOrder.c || 0);
    const othersSum = selectedJobOrder.otherItems
      ? selectedJobOrder.otherItems.reduce((acc, item) => acc + Number(item.qty || 0), 0)
      : 0;
    return variantSum > 0 ? variantSum : (cnf + cf + cn + othersSum);
  }, [selectedJobOrder]);

  const completionPercent = useMemo(() => {
    if (targetTotal <= 0) return 0;
    return Math.min(100, Math.round((goodTotal / targetTotal) * 100));
  }, [goodTotal, targetTotal]);

  const toggleStep = (selection: StepSelection) => {
    if (selectedStep?.key === selection.key) {
      setSelectedStep(null);
    } else {
      setSelectedStep(selection);
    }
  };

  const handleOrderChange = (id: string) => {
    setSelectedJobOrderId(id);
    setSelectedStep(null);
  };

  const handleNewOrder = async (workOrderNumber: string, brandName: string) => {
    try {
      const rawJo = workOrderNumber.trim();
      const cleanJoNum = rawJo.toUpperCase().replace(/^(JO|WO)-?/, "");
      const created = await createJobOrder({
        joNumber: cleanJoNum || rawJo,
        workOrder: `WO-${cleanJoNum || rawJo}`,
        brand: brandName.trim() || "Standard",
        status: "Active",
      });
      setShowNewOrder(false);
      await loadJobOrders();
      setSelectedJobOrderId(created.id);
    } catch (err) {
      console.error("Failed to create Job Order in Firestore:", err);
    }
  };

  const openLogEntryModal = () => {
    setModalSelectedJoId(selectedJobOrderId || (jobOrders[0]?.id ?? ""));
    setIsLogEntryModalOpen(true);
  };

  const handleConfirmLogEntry = () => {
    if (modalSelectedJoId) {
      sessionStorage.setItem("activeMonitoringJoId", modalSelectedJoId);
    }
    setIsLogEntryModalOpen(false);
    window.location.hash = "#/entry";
  };

  return (
    <PageShell title="Production Monitoring Dashboard" breadcrumb={["CCB System", "Live Tracking", "Dashboard"]}>
      {/* ── Dashboard Widescreen Layout: Visual JO Flow (Left 75%) + 4 KPI Cards (Right 25%) ── */}
      <div className="mt-4 grid grid-cols-1 gap-6 items-start lg:grid-cols-12">
        {/* ── Left Main Column: Visual JO Flow Canvas (Generous Wide Size) ─────────── */}
        <div className="space-y-4 lg:col-span-8 xl:col-span-9">
          {showNewOrder && (
            <section className="rounded-[16px] border border-[#D2D2D7] bg-white p-6 shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
              <NewJobOrderForm
                onSubmit={handleNewOrder}
                onCancel={() => setShowNewOrder(false)}
              />
            </section>
          )}

          {/* Overload banner */}
          {overload && (
            <div className="flex items-center gap-2.5 rounded-[12px] border border-[#ff9f0a]/30 bg-[#ff9f0a]/08 px-4 py-3">
              <Zap className="h-4 w-4 shrink-0 text-[#ff9f0a]" fill="currentColor" />
              <p className="text-[13px] text-[#1D1D1F]">
                Busiest step:{" "}
                <span className="font-semibold">
                  {overload.station} / {overload.subProcess}
                </span>
                <span className="text-[#6E6E73]"> ({overload.total} cyl)</span>
              </p>
            </div>
          )}

          <section className="w-full rounded-[16px] border border-[#D2D2D7] bg-white shadow-[0_4px_24px_rgba(0,0,0,0.06)] overflow-hidden">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D2D2D7] px-3.5 py-3 sm:px-6 sm:py-4">
              {/* Left Title */}
              <div>
                <h2 className="text-[20px] sm:text-[24px] font-black tracking-tight text-[#1D1D1F] flex items-center gap-2">
                  <span>JO # {selectedJobOrder ? selectedJobOrder.id.replace(/^JO-/, "") : "___"}</span>
                  {selectedJobOrder && (
                    <span className="rounded-full bg-[#F5F5F7] border border-[#E5E5EA] px-2.5 py-0.5 text-[11px] sm:text-[12px] font-semibold text-[#1D1D1F]">
                      {selectedJobOrder.cylinderSize || "11 kg"}
                    </span>
                  )}
                </h2>
              </div>

              {/* Right Header Filter Toolbar: < Date > & Shift Dropdown */}
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
                {/* Date Navigator Controls: < date > */}
                <div className="flex items-center gap-1 rounded-[12px] border border-[#D2D2D7] bg-[#F5F5F7] p-1 flex-1 sm:flex-initial justify-between sm:justify-start">
                  <button
                    type="button"
                    onClick={handlePrevDate}
                    title="Previous Day"
                    className="grid h-8 w-8 place-items-center rounded-[8px] hover:bg-white hover:text-[#1D1D1F] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>

                  <input
                    type="date"
                    value={filterDate}
                    onChange={(e) => setFilterDate(e.target.value)}
                    className="h-8 border-0 bg-transparent px-1 text-[12px] sm:text-[13px] font-semibold text-[#1D1D1F] outline-none cursor-pointer text-center"
                  />

                  <button
                    type="button"
                    onClick={handleNextDate}
                    title="Next Day"
                    className="grid h-8 w-8 place-items-center rounded-[8px] hover:bg-white hover:text-[#1D1D1F] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>

                {/* Shift Time Dropdown */}
                <CustomSelect
                  value={filterSlot}
                  onChange={(val) => setFilterSlot(val)}
                  options={shiftOptions}
                  className="w-full sm:w-48"
                />
              </div>
              <p className="w-full text-right text-[10px] text-[#6E6E73]">
                {loadingTimeSlots
                  ? "Loading saved shifts…"
                  : savedTimeSlots.length === 0
                    ? "No shifts have saved output for this job order and date yet."
                    : "Shifts shown are based on saved output for this job order and date."}
              </p>
            </header>

            <div className="px-2 py-4 sm:px-6 sm:py-8">
              {selectedJobOrder ? (
                <>
                  <p className="mb-3 px-1 text-[12px] text-[#6E6E73]">
                    Click a process to see who logged its output.
                  </p>
                  <ProductionLanes
                    totals={totals}
                    goodTotals={totals}
                    overload={overload}
                    selected={selectedStep}
                    onSelectStep={toggleStep}
                  />
                </>
              ) : (
                <div className="grid min-h-[280px] place-items-center px-6 py-10 text-center">
                  <div className="max-w-sm">
                    <span className="mx-auto grid h-14 w-14 place-items-center rounded-[16px] bg-[#F5F5F7] border border-[#E5E5EA]">
                      <ClipboardList className="h-6 w-6 text-[#1D1D1F]" strokeWidth={1.5} />
                    </span>
                    <p className="mt-5 text-[15px] font-semibold tracking-[-0.01em] text-[#1D1D1F]">
                      No Job Order Selected
                    </p>
                    <p className="mt-2 text-[13px] leading-[1.5] text-[#6E6E73]">
                      Pick a Job Order from the cards on the right, or create a new one to start
                      tracking output across the production flow.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowNewOrder(true)}
                      className="btn-primary mt-6"
                    >
                      <Plus className="h-4 w-4" strokeWidth={1.5} />
                      Create Job Order
                    </button>
                  </div>
                </div>
              )}
            </div>

            {selectedStep && selectedJobOrder && (
              <div
                className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4"
                onClick={() => setSelectedStep(null)}
              >
                <section
                  role="dialog"
                  aria-modal="true"
                  aria-live="polite"
                  aria-label={`${selectedStep.subProcess} personnel output details`}
                  className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-[14px] border border-[#D2D2D7] bg-[#FBFBFC] p-4 shadow-2xl sm:p-5"
                  onClick={(event) => event.stopPropagation()}
                >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                      {selectedStep.station} · {selectedStep.subProcess}
                    </p>
                    <h3 className="mt-1 text-[17px] font-bold text-[#1D1D1F]">Personnel output</h3>
                    <p className="mt-1 text-[12px] text-[#6E6E73]">
                      {selectedJobOrder.id} · {filterDate} · {formatShiftLabel(filterSlot)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedStep(null)}
                    aria-label="Close process details"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[#6E6E73] hover:bg-white hover:text-[#1D1D1F]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 rounded-[10px] border border-[#E5E5EA] bg-white">
                  {loadingStepEntries ? (
                    <p className="p-4 text-[13px] text-[#6E6E73]">Loading personnel entries…</p>
                  ) : stepEntries.length > 0 ? (
                    <>
                      <div className="flex items-center justify-between border-b border-[#E5E5EA] px-4 py-3">
                        <span className="text-[12px] font-semibold text-[#6E6E73]">Process total for this shift</span>
                        <span className="text-[16px] font-bold tabular text-[#1D1D1F]">
                          {totals[selectedStep.key] ?? 0} cylinders
                        </span>
                      </div>
                      <ul className="divide-y divide-[#E5E5EA]">
                        {stepEntries.map((entry) => (
                          <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-3">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-medium text-[#1D1D1F]">
                                {entry.operatorName || "Unnamed operator"}
                              </p>
                              {filterSlot === "All" && (
                                <p className="mt-0.5 text-[11px] text-[#6E6E73]">
                                  {formatShiftLabel(entry.timeSlot)}
                                </p>
                              )}
                            </div>
                            <span className="shrink-0 rounded-full bg-[#F5F5F7] px-3 py-1 text-[12px] font-bold tabular text-[#1D1D1F]">
                              {entry.value} cylinders
                            </span>
                          </li>
                        ))}
                      </ul>
                      {stepEntries.reduce((sum, entry) => sum + Number(entry.value || 0), 0) < (totals[selectedStep.key] ?? 0) && (
                        <p className="border-t border-[#E5E5EA] px-4 py-3 text-[12px] leading-relaxed text-[#6E6E73]">
                          Some older output has no personnel details. The list above shows entries saved with names.
                        </p>
                      )}
                    </>
                  ) : (
                    <div className="px-4 py-4">
                      <p className="text-[13px] font-semibold text-[#1D1D1F]">No personnel entries for this shift.</p>
                      {(totals[selectedStep.key] ?? 0) > 0 && (
                        <p className="mt-1 text-[12px] leading-relaxed text-[#6E6E73]">
                          This process has existing production output, but its older records do not include a personnel breakdown.
                        </p>
                      )}
                    </div>
                  )}
                </div>
                </section>
              </div>
            )}
          </section>
        </div>

        {/* ── Right Sidebar: KPI Cards & Standalone Log Productivity Action ────── */}
        <div className="space-y-3.5 lg:col-span-4 xl:col-span-3">
          {/* Standalone Primary Action Button */}
          <button
            type="button"
            onClick={openLogEntryModal}
            className="h-11 w-full text-[14px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all rounded-[14px] bg-[#1D1D1F] hover:bg-black text-white shadow-xs"
          >
            <Plus className="h-4.5 w-4.5" strokeWidth={2} />
            <span>Log Productivity</span>
          </button>

          {/* Card 1: Job Order List */}
          <div className="flex flex-col justify-between rounded-[16px] border border-[#D2D2D7] bg-white p-4 shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Job Order List
                </span>
              </div>

              <CustomSelect
                value={selectedJobOrderId ?? ""}
                onChange={(val) => handleOrderChange(val)}
                options={jobOrders.map((order) => ({
                  value: order.id,
                  label: `${order.id}${order.brand && order.brand !== "Standard" && order.brand !== "Standard Brand" ? ` — ${order.brand}` : ""}`,
                }))}
                placeholder={loading ? "Loading Job Orders..." : "No Job Orders found"}
                disabled={loading || jobOrders.length === 0}
              />
            </div>
          </div>

          {/* Card 2: Work Orders */}
          <div className="flex flex-col justify-between rounded-[16px] border border-[#D2D2D7] bg-white p-4 shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Work Orders
                </span>
                <span className="rounded-full bg-[#F5F5F7] border border-[#E5E5EA] px-2.5 py-0.5 text-[11px] font-semibold text-[#1D1D1F]">
                  Total Cyl: {targetTotal}
                </span>
              </div>

              {selectedJobOrder ? (
                <div className="text-[12px] font-medium text-[#1D1D1F] space-y-2">
                  {/* Nested Breakdown per Tank Capacity */}
                  {(() => {
                    const v11 = selectedJobOrder.variants?.size11kg;
                    const v22 = selectedJobOrder.variants?.size22kg;
                    const v50 = selectedJobOrder.variants?.size50kg;
                    const hasVariants = Boolean(v11 || v22 || v50);

                    if (!hasVariants) {
                      return (
                        <div className="rounded-lg bg-[#F5F5F7] p-2 border border-[#E5E5EA]">
                          <span className="font-semibold text-[#1D1D1F] block text-[11px] mb-0.5">11 kg Variant</span>
                          <span className="text-[12px] font-semibold text-[#1D1D1F]">
                            CNF: {selectedJobOrder.cnf || 0} · CF: {selectedJobOrder.cf || 0} · CN: {selectedJobOrder.cn || selectedJobOrder.c || 0}
                          </span>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-1.5">
                        {v11 && (Number(v11.cnf || 0) > 0 || Number(v11.cf || 0) > 0 || Number(v11.cn || 0) > 0) && (
                          <div className="rounded-lg bg-[#F5F5F7] p-2 border border-[#E5E5EA]">
                            <span className="font-semibold text-[#1D1D1F] block text-[11px] mb-0.5">11 kg Variant</span>
                            <span className="text-[12px] font-semibold text-[#1D1D1F]">
                              CNF: {v11.cnf || 0} · CF: {v11.cf || 0} · CN: {v11.cn || 0}
                            </span>
                          </div>
                        )}
                        {v22 && (Number(v22.cnf || 0) > 0 || Number(v22.cf || 0) > 0 || Number(v22.cn || 0) > 0) && (
                          <div className="rounded-lg bg-[#F5F5F7] p-2 border border-[#E5E5EA]">
                            <span className="font-semibold text-[#1D1D1F] block text-[11px] mb-0.5">22 kg Variant</span>
                            <span className="text-[12px] font-semibold text-[#1D1D1F]">
                              CNF: {v22.cnf || 0} · CF: {v22.cf || 0} · CN: {v22.cn || 0}
                            </span>
                          </div>
                        )}
                        {v50 && (Number(v50.cnf || 0) > 0 || Number(v50.cf || 0) > 0 || Number(v50.cn || 0) > 0) && (
                          <div className="rounded-lg bg-[#F5F5F7] p-2 border border-[#E5E5EA]">
                            <span className="font-semibold text-[#1D1D1F] block text-[11px] mb-0.5">50 kg Variant</span>
                            <span className="text-[12px] font-semibold text-[#1D1D1F]">
                              CNF: {v50.cnf || 0} · CF: {v50.cf || 0} · CN: {v50.cn || 0}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {selectedJobOrder.otherItems && selectedJobOrder.otherItems.length > 0 && (
                    <p className="text-[11px] text-[#6E6E73] truncate pt-1 border-t border-[#E5E5EA]">
                      Others: {selectedJobOrder.otherItems.map((i) => `${i.label}: ${i.qty}`).join(", ")}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-[12px] text-[#6E6E73]">No order selected</p>
              )}
            </div>
          </div>

          {/* Card 3: Completion Progress */}
          <div className="flex flex-col justify-between rounded-[16px] border border-[#D2D2D7] bg-white p-4 shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Completion Rate
                </span>
                <span className="text-[18px] font-bold tabular tracking-tight text-[#1D1D1F]">
                  {completionPercent}%
                </span>
              </div>

              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#E5E5EA]">
                <div
                  className="h-full rounded-full bg-[#1D1D1F] transition-all duration-500"
                  style={{ width: `${completionPercent}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] font-medium text-[#6E6E73]">
                <strong>{goodTotal}</strong> of <strong>{targetTotal}</strong> finished cyl
              </p>
            </div>
          </div>

          {/* Card 4: Buffer & Rejects Storage */}
          <div className="flex flex-col justify-between rounded-[16px] border border-[#D2D2D7] bg-white p-4 shadow-[0_4px_24px_rgba(0,0,0,0.06)]">
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Buffer & Rejects
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 mt-1">
                <div className="rounded-[12px] border border-[#D2D2D7] bg-[#F5F5F7] p-2.5 text-center">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6E6E73]">
                    Buffer
                  </span>
                  <span className="text-[20px] font-bold tabular tracking-tight text-[#1D1D1F]">
                    {(totals["Others::Buffer"] ?? 0) + (totals["Cosmetics::Buffer"] ?? 0)}
                  </span>
                  <span className="block text-[9px] text-[#6E6E73] font-semibold">cylinders</span>
                </div>

                <div className="rounded-[12px] border border-[#D2D2D7] bg-[#F5F5F7] p-2.5 text-center">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6E6E73]">
                    Reject
                  </span>
                  <span className="text-[20px] font-bold tabular tracking-tight text-[#1D1D1F]">
                    {(totals["Others::Reject"] ?? 0) + (totals["Cosmetics::Reject"] ?? 0)}
                  </span>
                  <span className="block text-[9px] text-[#6E6E73] font-semibold">cylinders</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Confirm Job Order Modal for Log Entry ─────────────────────────── */}
      {isLogEntryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-[16px] bg-white p-6 shadow-2xl border border-[#D2D2D7]">
            <div className="flex items-center justify-between border-b border-[#D2D2D7] pb-4">
              <div>
                <h3 className="text-[18px] font-bold text-[#1D1D1F]">
                  Confirm Job Order for Monitoring
                </h3>
                <p className="mt-1 text-[13px] text-[#6E6E73]">
                  Select which Job Order saved in the database is about to have production monitoring.
                </p>
              </div>
              <button
                onClick={() => setIsLogEntryModalOpen(false)}
                className="rounded-full p-1 text-[#6E6E73] hover:bg-[#F5F5F7] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 max-h-72 overflow-y-auto pr-1">
              {jobOrders.length === 0 ? (
                <div className="p-6 text-center text-[#6E6E73] text-[13px]">
                  No Job Orders found in database. Please create a Job Order first.
                </div>
              ) : (
                jobOrders.map((jo) => {
                  const isSelected = modalSelectedJoId === jo.id;
                  return (
                    <div
                      key={jo.id}
                      onClick={() => setModalSelectedJoId(jo.id)}
                      className={cn(
                        "flex items-center justify-between p-3.5 rounded-[12px] border transition-all cursor-pointer",
                        isSelected
                          ? "border-[#1D1D1F] bg-[#F5F5F7] ring-2 ring-[#1D1D1F]/10"
                          : "border-[#D2D2D7] bg-white hover:border-[#1D1D1F]/50 hover:bg-[#F5F5F7]",
                      )}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[14px] text-[#1D1D1F]">{jo.id}</span>
                          {jo.brand && jo.brand !== "Standard" && jo.brand !== "Standard Brand" && (
                            <span className="font-semibold text-[13px] text-[#1D1D1F]">
                              — {jo.brand}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#6E6E73]">
                          <span>CNF: <strong className="text-[#1D1D1F]">{jo.cnf ?? 0}</strong></span>
                          <span>CF: <strong className="text-[#1D1D1F]">{jo.cf ?? 0}</strong></span>
                          <span>CN: <strong className="text-[#1D1D1F]">{jo.cn ?? jo.c ?? 0}</strong></span>
                          {jo.otherItems && jo.otherItems.length > 0 && (
                            <span>Others: <strong className="text-[#1D1D1F]">{jo.otherItems.map(i => `${i.label}:${i.qty}`).join(", ")}</strong></span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 pl-3">
                        {isSelected ? (
                          <span className="grid h-6 w-6 place-items-center rounded-full bg-[#1D1D1F] text-white">
                            <CheckCircle2 className="h-4 w-4" />
                          </span>
                        ) : (
                          <div className="h-5 w-5 rounded-full border border-[#D2D2D7]" />
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#D2D2D7] mt-4">
              <button
                type="button"
                onClick={() => setIsLogEntryModalOpen(false)}
                className="rounded-[10px] border border-[#D2D2D7] px-4 py-2 text-[13px] font-medium text-[#1D1D1F] hover:bg-[#F5F5F7] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmLogEntry}
                disabled={!modalSelectedJoId}
                className="inline-flex items-center gap-2 rounded-[10px] bg-[#1D1D1F] px-5 py-2 text-[13px] font-semibold text-white shadow-xs hover:bg-black disabled:opacity-50 cursor-pointer"
              >
                <span>Confirm & Start Monitoring</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </PageShell>
  );
}
