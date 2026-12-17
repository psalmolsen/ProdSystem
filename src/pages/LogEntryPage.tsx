import { useState, useEffect, useMemo, useId } from "react";
import type { FormEvent } from "react";
import {
  CheckCircle2,
  Plus,
  ClipboardCheck,
  GaugeCircle,
  Wrench,
  PaintRoller,
  Paintbrush,
  Layers,
  RefreshCw,
  AlertCircle,
  X,
} from "lucide-react";
import { PageShell, Panel } from "@/components/app/page-shell";
import { STATIONS, TIME_SLOTS, EXTENDED_TIME_SLOTS } from "@/config/stations";
import { CustomSelect } from "@/components/ui/custom-select";
import type { StationId } from "@/types/tracker";
import type { JobOrder } from "@/types/jobOrder";
import type { TimeSlot as LegacyTimeSlot } from "@/config/stations";
import type { DepartmentName } from "@/constants/departments";
import type { TimeSlot } from "@/constants/timeSlots";
import { createJobOrder, getAllJobOrders } from "@/services/firestore/jobOrderService";
import { updateProductionValue } from "@/services/firestore/productionService";
import { cn } from "@/lib/utils";

// ── Dept tab config ────────────────────────────────────────────────────────────
const DEPT_TABS: {
  id: StationId;
  label: string;
  short: string;
  icon: typeof ClipboardCheck;
  color: string;
  activeBg: string;
  activeText: string;
  activeBorder: string;
}[] = [
  {
    id: "CTC1",
    label: "CTC 1",
    short: "CTC1",
    icon: ClipboardCheck,
    color: "#1D1D1F",
    activeBg: "rgba(29,29,31,0.08)",
    activeText: "#1D1D1F",
    activeBorder: "#1D1D1F",
  },
  {
    id: "CTC2",
    label: "CTC 2",
    short: "CTC2",
    icon: GaugeCircle,
    color: "#5856D6",
    activeBg: "rgba(88,86,214,0.10)",
    activeText: "#5856D6",
    activeBorder: "#5856D6",
  },
  {
    id: "Hotworks",
    label: "Hotworks",
    short: "HW",
    icon: Wrench,
    color: "#FF9500",
    activeBg: "rgba(255,149,0,0.10)",
    activeText: "#FF9500",
    activeBorder: "#FF9500",
  },
  {
    id: "Painting",
    label: "Painting",
    short: "PNT",
    icon: PaintRoller,
    color: "#34C759",
    activeBg: "rgba(52,199,89,0.10)",
    activeText: "#34C759",
    activeBorder: "#34C759",
  },
  {
    id: "Cosmetics",
    label: "Cosmetics",
    short: "CSM",
    icon: Paintbrush,
    color: "#FF375F",
    activeBg: "rgba(255,55,95,0.10)",
    activeText: "#FF375F",
    activeBorder: "#FF375F",
  },
  {
    id: "Others",
    label: "Others",
    short: "OTH",
    icon: Layers,
    color: "#8E8E93",
    activeBg: "rgba(142,142,147,0.10)",
    activeText: "#8E8E93",
    activeBorder: "#8E8E93",
  },
];

// ── Mapping Helpers ────────────────────────────────────────────────────────────
function mapTimeSlotToEngine(slot: string): TimeSlot {
  if (slot === "5pm-7pm") return "5-7";
  if (slot === "7pm-9pm") return "7-9";
  switch (slot) {
    case "6am–8am":
      return "6-8";
    case "8am–10am":
      return "8-10";
    case "11am–1pm":
      return "11-1";
    case "1pm–3pm":
      return "1-3";
    case "3pm–5pm":
      return "3-5";
    default:
      return "6-8";
  }
}

const TIME_SLOT_OPTIONS = [
  ...TIME_SLOTS.map((slot) => ({ value: slot, label: slot })),
  ...EXTENDED_TIME_SLOTS.map((slot) => ({
    value: slot,
    label: slot === "5pm-7pm" ? "5:00 PM – 7:00 PM" : "7:00 PM – 9:00 PM",
  })),
  { value: "custom", label: "Custom time range…" },
];

function mapSubProcessToEngine(dept: StationId, subProc: string): string {
  if (dept === "CTC1" && subProc === "Sorting/Cleaning Valve") return "Sorting";
  if (dept === "Cosmetics" && subProc === "Tacking/Weighing") return "Tacking / Weighing";
  if (dept === "Cosmetics" && subProc === "TW/Warning/RQ") return "TW / Warning / RQ";
  return subProc;
}

// ── Types ──────────────────────────────────────────────────────────────────────
interface PersonnelRow {
  id: string;
  name: string;
  output: string;
}

interface ProcessRow {
  subProcess: string;
  personnel: PersonnelRow[];
}

interface FilledProcessEntry {
  subProcess: string;
  personnelName: string;
  output: string;
}

let personnelRowId = 0;
const createPersonnelRow = (): PersonnelRow => ({
  id: `person-${personnelRowId++}`,
  name: "",
  output: "",
});

interface FormErrors {
  jobOrder?: string;
  date?: string;
  timeSlot?: string;
  rows?: string;
}

function todayValue(): string {
  return new Date().toISOString().slice(0, 10);
}

// ── LogEntryPage ───────────────────────────────────────────────────────────────
export function LogEntryPage() {
  const uid = useId();

  // Firestore Job Orders state
  const [jobOrders, setJobOrders] = useState<JobOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  // Dept selection
  const [activeDeptId, setActiveDeptId] = useState<StationId>("CTC1");
  const activeDept = useMemo(
    () => DEPT_TABS.find((d) => d.id === activeDeptId) || DEPT_TABS[0],
    [activeDeptId],
  );

  // Header state
  const [selectedJoId, setSelectedJoId] = useState<string>("");
  const [joNumber, setJoNumber] = useState<string>("");
  const [workOrderCnf, setWorkOrderCnf] = useState<string>("");
  const [workOrderCf, setWorkOrderCf] = useState<string>("");
  const [workOrderC, setWorkOrderC] = useState<string>("");
  const [brandName, setBrandName] = useState<string>("");
  const [cylinderVariant, setCylinderVariant] = useState<string>("11 kg");
  const [date, setDate] = useState(todayValue());
  const [timeSlot, setTimeSlot] = useState<LegacyTimeSlot | "">("6am–8am");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);

  // Helper to select and populate JO details
  const selectAndConfirmJo = (jo: JobOrder) => {
    setSelectedJoId(jo.id);
    const digits = jo.workOrder.replace(/\D/g, "");
    setJoNumber(digits || jo.id);
    setBrandName(jo.brand || "");
    setCylinderVariant(jo.cylinderSize || "11 kg");
    setWorkOrderCnf(jo.cnf ? String(jo.cnf) : "");
    setWorkOrderCf(jo.cf ? String(jo.cf) : "");
    setWorkOrderC(jo.cn ? String(jo.cn) : (jo.c ? String(jo.c) : ""));
    sessionStorage.setItem("activeMonitoringJoId", jo.id);
  };

  // Load Job Orders directly from Firestore
  const loadJobOrders = async () => {
    setLoadingOrders(true);
    try {
      const orders = await getAllJobOrders();
      setJobOrders(orders);
      
      const storedJoId = sessionStorage.getItem("activeMonitoringJoId");
      if (storedJoId) {
        const found = orders.find((o) => o.id === storedJoId);
        if (found) {
          selectAndConfirmJo(found);
          return;
        }
      }

      if (orders.length > 0) {
        selectAndConfirmJo(orders[0]);
      }
    } catch (err) {
      console.error("Failed to load Job Orders from Firestore:", err);
    } finally {
      setLoadingOrders(false);
    }
  };

  useEffect(() => {
    loadJobOrders();
  }, []);

  // Auto-clear saved banner
  useEffect(() => {
    if (!savedMessage) return;
    const t = window.setTimeout(() => setSavedMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [savedMessage]);

  const handleJoNumberChange = (numStr: string) => {
    const cleanNum = numStr.replace(/\D/g, "");
    setJoNumber(cleanNum);
    if (!cleanNum) {
      setSelectedJoId("");
      return;
    }
    const matched = jobOrders.find((o) => {
      const digits = o.workOrder.replace(/\D/g, "");
      return digits === cleanNum || o.id === `JO-${cleanNum}` || o.id === cleanNum;
    });
    if (matched) {
      selectAndConfirmJo(matched);
    } else {
      setSelectedJoId("");
    }
  };

  // Process rows per department
  const [allDeptRows, setAllDeptRows] = useState<Record<StationId, ProcessRow[]>>(() => {
    const initial: Partial<Record<StationId, ProcessRow[]>> = {};
    for (const tab of DEPT_TABS) {
      const station = STATIONS.find((s) => s.id === tab.id);
      const subProcs = tab.id === "Others" ? ["Buffer", "Reject"] : (station?.subProcesses || []);
      initial[tab.id] = subProcs.map((sp) => ({
        subProcess: sp,
        personnel: [createPersonnelRow()],
      }));
    }
    return initial as Record<StationId, ProcessRow[]>;
  });

  const rows = allDeptRows[activeDeptId] || [];

  const isPersonFilled = (person: PersonnelRow) =>
    person.output.trim() !== "" && Number(person.output) > 0;

  const totalFilledCount = useMemo(() => {
    return DEPT_TABS.reduce((count, tab) =>
      count + (allDeptRows[tab.id] || []).reduce(
        (deptCount, row) => deptCount + row.personnel.filter(isPersonFilled).length,
        0,
      ), 0);
  }, [allDeptRows]);

  const updatePerson = (rowIndex: number, personId: string, field: keyof Omit<PersonnelRow, "id">, value: string) => {
    setAllDeptRows((prev) => ({
      ...prev,
      [activeDeptId]: prev[activeDeptId].map((row, i) =>
        i === rowIndex
          ? { ...row, personnel: row.personnel.map((person) => person.id === personId ? { ...person, [field]: value } : person) }
          : row,
      ),
    }));
  };

  const addPerson = (rowIndex: number) => {
    setAllDeptRows((prev) => ({
      ...prev,
      [activeDeptId]: prev[activeDeptId].map((row, i) =>
        i === rowIndex ? { ...row, personnel: [...row.personnel, createPersonnelRow()] } : row,
      ),
    }));
  };

  const removePerson = (rowIndex: number, personId: string) => {
    setAllDeptRows((prev) => ({
      ...prev,
      [activeDeptId]: prev[activeDeptId].map((row, i) =>
        i === rowIndex && row.personnel.length > 1
          ? { ...row, personnel: row.personnel.filter((person) => person.id !== personId) }
          : row,
      ),
    }));
  };

  // ── Submit to Firestore ────────────────────────────────────────────────────
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: FormErrors = {};

    let targetJoId = selectedJoId;
    if (!targetJoId && joNumber) {
      const existing = jobOrders.find(
        (o) => o.workOrder.replace(/\D/g, "") === joNumber,
      );
      if (existing) {
        targetJoId = existing.id;
      }
    }

    if (!targetJoId && !joNumber) next.jobOrder = "Enter a job order number.";
    if (!date) next.date = "Select a date.";
    if (!timeSlot) next.timeSlot = "Select a time slot.";
    let engineTimeSlot = "";
    if (timeSlot === "custom") {
      const toMinutes = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
      if (!customStart || !customEnd) {
        next.timeSlot = "Choose both a start and end time for the custom range.";
      } else if (toMinutes(customEnd) <= toMinutes(customStart)) {
        next.timeSlot = "The end time must be later than the start time.";
      } else {
        engineTimeSlot = `${customStart}-${customEnd}`;
      }
    } else if (timeSlot) {
      engineTimeSlot = mapTimeSlotToEngine(timeSlot);
    }

    // Gather filled rows across ALL departments
    let totalFilled = 0;
    const filledByDept: Record<StationId, FilledProcessEntry[]> = {} as Record<StationId, FilledProcessEntry[]>;

    for (const tab of DEPT_TABS) {
      const deptRows = allDeptRows[tab.id] || [];
      const filled = deptRows.flatMap((row) => row.personnel
        .filter(isPersonFilled)
        .map((person) => ({
          subProcess: row.subProcess,
          personnelName: person.name.trim(),
          output: person.output,
        })));
      filledByDept[tab.id] = filled;
      totalFilled += filled.length;
    }

    if (totalFilled === 0) {
      next.rows = "Enter at least one output count in any department.";
    } else if (DEPT_TABS.some((tab) =>
      (filledByDept[tab.id] || []).some((entry) => !entry.personnelName),
    )) {
      next.rows = "Enter a name for every person with an output count.";
    }

    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSubmitting(true);
    try {
      // 1. If Job Order does not exist in Firestore yet, create it!
      if (!targetJoId && joNumber) {
        const createdJo = await createJobOrder({
          workOrder: `WO-${joNumber}`,
          brand: brandName.trim() || "Standard",
          status: "Active",
        });
        targetJoId = createdJo.id;
        setSelectedJoId(createdJo.id);
        await loadJobOrders();
      }

      // 2. Save filled entries to Firestore under jobOrders/{joId}/production/{date}
      for (const tab of DEPT_TABS) {
        const filledEntries = filledByDept[tab.id] || [];
        for (const entry of filledEntries) {
          const parsedOut = Math.max(0, Math.round(Number(entry.output) || 0));
          const mappedProcess = mapSubProcessToEngine(tab.id, entry.subProcess);

          await updateProductionValue({
            jobOrderId: targetJoId,
            dateStr: date,
            department: tab.id as DepartmentName,
            processName: mappedProcess,
            timeSlot: engineTimeSlot,
            value: parsedOut,
            operatorName: entry.personnelName,
          });
        }
      }

      // 3. Reset output fields for all departments
      setAllDeptRows((prev) => {
        const updated = { ...prev };
        for (const station of STATIONS) {
          if (updated[station.id]) {
            updated[station.id] = updated[station.id].map((row) => ({
              ...row,
              personnel: row.personnel.map((person) => ({ ...person, output: "" })),
            }));
          }
        }
        return updated;
      });

      setSavedMessage(`Saved ${totalFilled} personnel output ${totalFilled === 1 ? "entry" : "entries"} successfully!`);
    } catch (err) {
      console.error("Failed to save entries to Firestore:", err);
      const msg = (err as Error).message;
      if (msg.includes("permission") || msg.includes("permissions")) {
        setErrors({
          rows: "Firestore Security Rules Error: Permission Denied. Please set 'allow read, write: if true;' in your Firebase Console → Firestore Database → Rules tab.",
        });
      } else {
        setErrors({ rows: `Firestore Save Error: ${msg}` });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageShell
      title="Log Entry"
      breadcrumb={["CCB", "Production", "Log Entry"]}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        {/* Saved Success Banner */}
        {savedMessage && (
          <div className="flex items-center gap-3 rounded-[12px] bg-[#DCFCE7] p-4 text-[14px] font-semibold text-[#16A34A] border border-[#BBF7D0]">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>{savedMessage}</span>
          </div>
        )}

        {/* ── Job details ──────────────────────────────────────────────────── */}
        <Panel title="Job Order & Shift Details">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Sub-card 1: Job Identification & Auto-loaded Info */}
            <div className="flex flex-col justify-between rounded-[14px] border border-[#E5E5EA] bg-[#FBFBFC] p-4.5">
              <div>
                <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                  Selected Job Order Details
                </p>
                <div className="space-y-3.5">
                  {/* Job Order Dropdown Choice */}
                  <div>
                    <label
                      htmlFor={`${uid}-jo-select`}
                      className="mb-1.5 block text-[12px] font-semibold text-[#1D1D1F]"
                    >
                      Select Active Job Order
                    </label>

                    {loadingOrders ? (
                      <div className="flex h-[42px] items-center gap-2 rounded-[12px] border border-[#D2D2D7] bg-[#F5F5F7] px-3 text-[13px] text-[#6E6E73]">
                        <RefreshCw className="h-4 w-4 animate-spin text-[#1D1D1F]" />
                        <span>Loading Job Orders...</span>
                      </div>
                    ) : (
                      <CustomSelect
                        value={selectedJoId}
                        onChange={(val) => {
                          const matched = jobOrders.find((o) => o.id === val);
                          if (matched) {
                            selectAndConfirmJo(matched);
                          }
                        }}
                        options={jobOrders.map((jo) => ({
                          value: jo.id,
                          label: `${jo.id}${jo.brand && jo.brand !== "Standard" && jo.brand !== "Standard Brand" ? ` — ${jo.brand}` : ""}`,
                        }))}
                        placeholder="Select a Job Order to log data..."
                      />
                    )}
                    {errors.jobOrder && (
                      <p className="mt-1 text-[12px] text-[#ff3b30]">{errors.jobOrder}</p>
                    )}
                  </div>

                  {/* Auto-loaded Details Badges */}
                  {selectedJoId && (
                    <div className="rounded-[12px] border border-[#D2D2D7] bg-white p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[12px] text-[#6E6E73]">Brand Name:</span>
                        <span className="text-[13px] font-bold text-[#1D1D1F]">{brandName || "Standard"}</span>
                      </div>
                      <div className="flex flex-col gap-1.5 pt-1.5 border-t border-[#E5E5EA]">
                        <span className="text-[12px] font-semibold text-[#6E6E73]">Breakdown by Tank Capacity:</span>
                        {(() => {
                          const jo = jobOrders.find((o) => o.id === selectedJoId);
                          if (!jo) return null;
                          const v11 = jo.variants?.size11kg;
                          const v22 = jo.variants?.size22kg;
                          const v50 = jo.variants?.size50kg;
                          const hasVariants = Boolean(v11 || v22 || v50);

                          if (!hasVariants) {
                            return (
                              <div className="text-[12px] font-medium text-[#1D1D1F]">
                                <span className="font-bold text-[#1D1D1F]">11kg:</span> CNF: {workOrderCnf || 0} · CF: {workOrderCf || 0} · CN: {workOrderC || 0}
                              </div>
                            );
                          }

                          return (
                            <div className="space-y-1 text-[12px]">
                              {v11 && (Number(v11.cnf || 0) > 0 || Number(v11.cf || 0) > 0 || Number(v11.cn || 0) > 0) && (
                                <div>
                                  <span className="font-bold text-[#1D1D1F]">11kg:</span> CNF: {v11.cnf || 0} · CF: {v11.cf || 0} · CN: {v11.cn || 0}
                                </div>
                              )}
                              {v22 && (Number(v22.cnf || 0) > 0 || Number(v22.cf || 0) > 0 || Number(v22.cn || 0) > 0) && (
                                <div>
                                  <span className="font-bold text-[#1D1D1F]">22kg:</span> CNF: {v22.cnf || 0} · CF: {v22.cf || 0} · CN: {v22.cn || 0}
                                </div>
                              )}
                              {v50 && (Number(v50.cnf || 0) > 0 || Number(v50.cf || 0) > 0 || Number(v50.cn || 0) > 0) && (
                                <div>
                                  <span className="font-bold text-[#1D1D1F]">50kg:</span> CNF: {v50.cnf || 0} · CF: {v50.cf || 0} · CN: {v50.cn || 0}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="flex items-center justify-between pt-1.5 border-t border-[#E5E5EA] text-[12px]">
                        <span className="text-[#6E6E73]">Quantities:</span>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#F5F5F7] px-2 py-0.5 text-[11px] font-semibold text-[#1D1D1F]">CNF: {workOrderCnf || 0}</span>
                          <span className="rounded bg-[#F5F5F7] px-2 py-0.5 text-[11px] font-semibold text-[#1D1D1F]">CF: {workOrderCf || 0}</span>
                          <span className="rounded bg-[#F5F5F7] px-2 py-0.5 text-[11px] font-semibold text-[#1D1D1F]">CN: {workOrderC || 0}</span>
                        </div>
                      </div>
                    </div>
                  )}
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
                      className={cn(
                        "h-[42px] w-full rounded-[12px] border border-[#D2D2D7] bg-white px-3 text-[14px] font-medium text-[#1D1D1F] outline-none transition-all focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10",
                        errors.date && "border-[#ff3b30]",
                      )}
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
                      onChange={(val) => setTimeSlot(val as LegacyTimeSlot)}
                      options={TIME_SLOT_OPTIONS}
                      placeholder="Select a shift slot or custom range..."
                    />
                    {timeSlot === "custom" && (
                      <div className="mt-3 grid grid-cols-2 gap-3">
                        <label className="text-[12px] font-medium text-[#1D1D1F]">
                          From
                          <input
                            type="time"
                            value={customStart}
                            onChange={(event) => setCustomStart(event.target.value)}
                            className="mt-1 h-[42px] w-full rounded-[12px] border border-[#D2D2D7] bg-white px-3 text-[14px] outline-none focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10"
                          />
                        </label>
                        <label className="text-[12px] font-medium text-[#1D1D1F]">
                          To
                          <input
                            type="time"
                            value={customEnd}
                            onChange={(event) => setCustomEnd(event.target.value)}
                            className="mt-1 h-[42px] w-full rounded-[12px] border border-[#D2D2D7] bg-white px-3 text-[14px] outline-none focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10"
                          />
                        </label>
                      </div>
                    )}
                    {errors.timeSlot && (
                      <p className="mt-1 text-[12px] text-[#ff3b30]">{errors.timeSlot}</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Panel>

        {/* ── Single combined Panel for Department & Process Log Entries ── */}
        <Panel
          title={`Department & Productivity Log (${activeDept.label})`}
          description="Select a department and enter output counts for each sub-process."
        >
          <div className="space-y-5">
            {/* Department Selection */}
            <div className="rounded-[14px] border border-[#E5E5EA] bg-[#FBFBFC] p-4.5">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                Select Department
              </p>
              <div className="flex flex-wrap gap-3">
                {DEPT_TABS.map((dept) => {
                  const isActive = activeDeptId === dept.id;
                  const Icon = dept.icon;

                  return (
                    <button
                      key={dept.id}
                      type="button"
                      onClick={() => {
                        setActiveDeptId(dept.id);
                        setSavedMessage(null);
                        setErrors({});
                      }}
                      className={cn(
                        "flex items-center gap-2.5 rounded-[12px] border px-4 py-3 text-[13px] font-semibold transition-all duration-200 cursor-pointer",
                        isActive
                          ? "border-[#1D1D1F] bg-[#1D1D1F] text-white shadow-xs"
                          : "border-[#E5E5EA] bg-white text-[#1D1D1F] hover:border-[#D2D2D7] hover:bg-[#F5F5F7]",
                      )}
                    >
                      <Icon
                        className={cn("h-4 w-4 shrink-0", isActive ? "text-white" : "text-[#6E6E73]")}
                        strokeWidth={isActive ? 2 : 1.75}
                      />
                      <span>{dept.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sub-Process Log Entries */}
            <div className="rounded-[14px] border border-[#E5E5EA] bg-[#FBFBFC] p-4.5">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.08em] text-[#6E6E73]">
                Process Log Entries ({activeDept.label})
              </p>
              <p className="mb-3 text-[12px] text-[#6E6E73]">
                Add one person and their output count for each worker on a process.
              </p>

              {errors.rows && (
                <div className="mb-4 rounded-[12px] border border-[#FFD0D0] bg-[#FFF2F2] p-3.5 text-[13px] text-[#DC2626]">
                  {errors.rows}
                </div>
              )}

              <div className="overflow-x-auto rounded-[12px] border border-[#D2D2D7] bg-white">
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#D2D2D7] bg-[#F5F5F7]/80 text-[11px] font-bold uppercase tracking-[0.05em] text-[#6E6E73]">
                      <th className="px-4 py-3 min-w-[220px]">Sub-Process</th>
                      <th className="px-4 py-3 min-w-[360px]">Personnel and output <span className="text-red-600">*</span></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D2D2D7]">
                    {rows.map((row, index) => {
                      const isFilled = row.personnel.some(isPersonFilled);
                      return (
                        <tr
                          key={row.subProcess}
                          className={cn(
                            "transition-colors",
                            isFilled ? "bg-[#F5F5F7]" : "hover:bg-[#F5F5F7]/40",
                          )}
                        >
                          <td className="px-4 py-3 font-semibold text-[#1D1D1F]">
                            <div className="flex items-center gap-2">
                              <span className="h-2 w-2 rounded-full bg-[#1D1D1F]" />
                              <span>{row.subProcess}</span>
                              {row.subProcess === "Good" && (
                                <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-bold text-[#6E6E73] border border-[#D2D2D7]">
                                  Passed Good
                                </span>
                              )}
                              {row.subProcess === "Buffer" && (
                                <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-bold text-[#6E6E73] border border-[#D2D2D7]">
                                  Buffer Tanks
                                </span>
                              )}
                              {row.subProcess === "Reject" && (
                                <span className="rounded-full bg-[#F5F5F7] px-2 py-0.5 text-[10px] font-bold text-[#6E6E73] border border-[#D2D2D7]">
                                  Reject Tanks
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2">
                            <div className="space-y-2">
                              {row.personnel.map((person, personIndex) => (
                                <div key={person.id} className="flex min-w-[340px] items-center gap-2">
                                  <span className="w-[62px] shrink-0 text-[11px] font-semibold text-[#6E6E73]">
                                    Person {personIndex + 1}
                                  </span>
                                  <input
                                    type="text"
                                    value={person.name}
                                    onChange={(e) => updatePerson(index, person.id, "name", e.target.value)}
                                    aria-label={`${row.subProcess} person ${personIndex + 1} name`}
                                    placeholder="Name"
                                    className="h-[38px] min-w-0 flex-1 rounded-[10px] border border-[#D2D2D7] bg-white px-3 text-[13px] font-medium text-[#1D1D1F] outline-none focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10"
                                  />
                                  <input
                                    type="text"
                                    inputMode="numeric"
                                    pattern="[0-9]*"
                                    value={person.output}
                                    onChange={(e) => updatePerson(index, person.id, "output", e.target.value.replace(/\D/g, ""))}
                                    aria-label={`${row.subProcess} person ${personIndex + 1} cylinder output`}
                                    placeholder="Cyl."
                                    className="h-[38px] w-[76px] shrink-0 rounded-[10px] border border-[#D2D2D7] bg-white px-2 text-center text-[13px] font-bold text-[#1D1D1F] outline-none focus:border-[#1D1D1F] focus:ring-2 focus:ring-[#1D1D1F]/10"
                                  />
                                  {row.personnel.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removePerson(index, person.id)}
                                      aria-label={`Remove person ${personIndex + 1} from ${row.subProcess}`}
                                      title="Remove person"
                                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[#6E6E73] hover:bg-red-50 hover:text-red-600"
                                    >
                                      <X className="h-4 w-4" />
                                    </button>
                                  )}
                                </div>
                              ))}
                              <button
                                type="button"
                                onClick={() => addPerson(index)}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-semibold text-[#1D1D1F] hover:bg-[#F5F5F7]"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Add person
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between pt-2 border-t border-[#D2D2D7]">
            <p className="text-[13px] text-[#6E6E73]">
              Personnel entries to save:{" "}
              <strong className="text-[#1D1D1F]">{totalFilledCount}</strong>
            </p>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-[12px] bg-[#1D1D1F] px-6 py-3 text-[14px] font-semibold text-white shadow-xs transition hover:bg-black disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  Saving to Cloud Firestore...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-5 w-5" />
                  Save All Log Entries
                </>
              )}
            </button>
          </div>
        </Panel>
      </form>
    </PageShell>
  );
}
