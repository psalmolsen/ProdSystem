import {
  collection,
  getDoc,
  getDocs,
  runTransaction,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "@/firebase/firebase";
import {
  canEditProduction,
  createProductionTemplate,
  recalculateSummary,
  validateDepartment,
  validateProcess,
  validateProductionValue,
  validateTimeSlot,
} from "@/engine/productionEngine";
import { DEPARTMENTS, DepartmentName } from "@/constants/departments";
import { PROCESSES_BY_DEPARTMENT } from "@/constants/processes";
import type { TimeSlot } from "@/constants/timeSlots";
import type {
  ProductionDayDocument,
  ProductionEntry,
  ProductionSummary,
  UpdateProductionValueParams,
} from "@/types/production";
import { formatTimestamp, getProductionDocRef } from "@/utils";

/**
 * Checks if a production document for a given day exists in Firestore.
 */
export async function productionDocumentExists(
  jobOrderId: string,
  dateStr: string,
): Promise<boolean> {
  const docRef = getProductionDocRef(jobOrderId, dateStr);
  const snap = await getDoc(docRef);
  return snap.exists();
}

/**
 * Creates a new daily production document using Production Engine template & metadata.
 */
export async function createProductionDay(
  jobOrderId: string,
  dateStr: string,
  operatorName: string = "System Operator",
): Promise<ProductionDayDocument> {
  const docRef = getProductionDocRef(jobOrderId, dateStr);
  const template = createProductionTemplate();
  const initialSummary = recalculateSummary(template);

  const payload = {
    date: dateStr,
    jobOrderId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastUpdatedBy: operatorName,
    isCompleted: false,
    isLocked: false,
    summary: initialSummary,
    ...template,
  };

  await setDoc(docRef, payload);

  return {
    id: dateStr,
    date: dateStr,
    jobOrderId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    lastUpdatedBy: operatorName,
    isCompleted: false,
    isLocked: false,
    summary: initialSummary,
    ...template,
  };
}

/**
 * Fetches a single production day document from Firestore.
 */
export async function getProductionDay(
  jobOrderId: string,
  dateStr: string,
): Promise<ProductionDayDocument | null> {
  const docRef = getProductionDocRef(jobOrderId, dateStr);
  const snap = await getDoc(docRef);
  if (!snap.exists()) return null;

  const raw = snap.data();
  return {
    ...raw,
    id: snap.id,
    date: raw.date || snap.id,
    jobOrderId: raw.jobOrderId || jobOrderId,
    createdAt: formatTimestamp(raw.createdAt),
    updatedAt: formatTimestamp(raw.updatedAt),
    lastUpdatedBy: raw.lastUpdatedBy || "System Operator",
    isCompleted: Boolean(raw.isCompleted),
    isLocked: Boolean(raw.isLocked),
    summary: (raw.summary as ProductionSummary) || { totalGood: 0, completionPercent: 0 },
  } as ProductionDayDocument;
}

/**
 * Lazy Creation: Fetches today's production document if it exists, or creates it automatically.
 */
export async function getOrCreateProductionDay(
  jobOrderId: string,
  dateStr: string,
  operatorName: string = "System Operator",
): Promise<ProductionDayDocument> {
  const existing = await getProductionDay(jobOrderId, dateStr);
  if (existing) return existing;
  return await createProductionDay(jobOrderId, dateStr, operatorName);
}

/**
 * Aggregates step totals for a Job Order across production documents in Firestore.
 * Supports filtering by specific dateStr and/or specific timeSlot.
 * Returns step totals mapped to step keys like "CTC1::Sorting/Cleaning Valve", "Cosmetics::Good".
 */
export async function getJobOrderProductionStepTotals(
  jobOrderId: string,
  options?: {
    dateStr?: string;
    timeSlot?: string;
  },
): Promise<Record<string, number>> {
  const totals: Record<string, number> = {};

  // Initialize all flat step keys to 0
  DEPARTMENTS.forEach((dept) => {
    PROCESSES_BY_DEPARTMENT[dept].forEach((proc) => {
      let legacyKey = proc;
      if (dept === "CTC1" && proc === "Sorting") legacyKey = "Sorting/Cleaning Valve";
      if (dept === "Cosmetics" && proc === "Tacking / Weighing") legacyKey = "Tacking/Weighing";
      if (dept === "Cosmetics" && proc === "TW / Warning / RQ") legacyKey = "TW/Warning/RQ";

      const key = `${dept}::${legacyKey}`;
      totals[key] = 0;
    });
  });

  let docsData: Array<Record<string, unknown>> = [];

  if (options?.dateStr && options.dateStr !== "All") {
    const docSnap = await getDoc(getProductionDocRef(jobOrderId, options.dateStr));
    if (docSnap.exists()) {
      docsData = [docSnap.data()];
    }
  } else {
    const colRef = collection(db, "jobOrders", jobOrderId, "production");
    const snap = await getDocs(colRef);
    docsData = snap.docs.map((d) => d.data());
  }

  docsData.forEach((data) => {
    DEPARTMENTS.forEach((dept) => {
      const deptMatrix = data[dept] as Record<string, Record<string, number>> | undefined;
      if (deptMatrix) {
        Object.keys(deptMatrix).forEach((proc) => {
          let legacyKey = proc;
          if (dept === "CTC1" && proc === "Sorting") legacyKey = "Sorting/Cleaning Valve";
          if (dept === "Cosmetics" && proc === "Tacking / Weighing") legacyKey = "Tacking/Weighing";
          if (dept === "Cosmetics" && proc === "TW / Warning / RQ") legacyKey = "TW/Warning/RQ";

          const key = `${dept}::${legacyKey}`;
          const slots = deptMatrix[proc];
          if (slots) {
            if (options?.timeSlot && options.timeSlot !== "All") {
              const val = slots[options.timeSlot];
              if (typeof val === "number" && !isNaN(val)) {
                totals[key] = (totals[key] || 0) + val;
              }
            } else {
              Object.values(slots).forEach((val) => {
                if (typeof val === "number" && !isNaN(val)) {
                  totals[key] = (totals[key] || 0) + val;
                }
              });
            }
          }
        });
      }
    });
  });

  return totals;
}

/** Returns the saved personnel output totals for one process and shift. */
export async function getProductionEntriesForStep(params: {
  jobOrderId: string;
  dateStr: string;
  department: DepartmentName;
  processName: string;
  timeSlot: string;
}): Promise<ProductionEntry[]> {
  const { jobOrderId, dateStr, department, processName, timeSlot } = params;
  if (!dateStr || dateStr === "All") return [];

  const snap = await getDoc(getProductionDocRef(jobOrderId, dateStr));
  if (!snap.exists()) return [];

  const raw = snap.data();
  const byProcess = raw.personnelOutput?.[department]?.[processName] ?? {};
  const slots: Array<[string, Array<{ operatorName: string; value: number }>]> =
    timeSlot === "All"
      ? Object.entries(byProcess) as Array<[string, Array<{ operatorName: string; value: number }>]>
      : [[timeSlot, byProcess[timeSlot] || []]];
  return slots.flatMap(([slot, entries]) =>
    entries.map((entry, index) => ({
      id: `${department}-${processName}-${slot}-${entry.operatorName}-${index}`,
      jobOrderId,
      dateStr,
      department,
      processName,
      timeSlot: slot as TimeSlot,
      operatorName: entry.operatorName,
      value: entry.value,
    })),
  );
}

/** Lists non-empty slot keys so the dashboard can review custom time ranges. */
export async function getProductionTimeSlotsForDate(
  jobOrderId: string,
  dateStr: string,
): Promise<string[]> {
  const snap = await getDoc(getProductionDocRef(jobOrderId, dateStr));
  if (!snap.exists()) return [];

  const found = new Set<string>();
  const data = snap.data();
  DEPARTMENTS.forEach((department) => {
    const processes = data[department] as Record<string, Record<string, number>> | undefined;
    Object.values(processes || {}).forEach((slots) => {
      Object.entries(slots || {}).forEach(([slot, value]) => {
        if (typeof value === "number" && value > 0) found.add(slot);
      });
    });
  });
  return [...found];
}

/**
 * Adds a production submission to its time slot and personnel total atomically.
 * Validates inputs and updates summary metrics via Production Engine.
 */
export async function updateProductionValue(
  params: UpdateProductionValueParams,
): Promise<void> {
  const { jobOrderId, dateStr, department, processName, timeSlot, value, operatorName = "System Operator" } = params;

  // 1. Delegate validation to Production Engine
  validateDepartment(department);
  validateProcess(department, processName);
  validateTimeSlot(timeSlot);
  validateProductionValue(value);

  const docRef = getProductionDocRef(jobOrderId, dateStr);

  await runTransaction(db, async (transaction) => {
    const snap = await transaction.get(docRef);
    const template = createProductionTemplate();
    const current = snap.exists()
      ? snap.data() as Record<string, any>
      : {
          ...template,
          date: dateStr,
          jobOrderId,
          createdAt: serverTimestamp(),
          isCompleted: false,
          isLocked: false,
        };

    if (!canEditProduction(current as ProductionDayDocument)) {
      throw new Error(`Production day document for date ${dateStr} is locked or completed.`);
    }

    const deptObj = { ...((current[department] as Record<string, Record<string, number>>) || {}) };
    const slotValues = { ...(deptObj[processName] || {}) };
    const nextValue = (Number(slotValues[timeSlot]) || 0) + value;
    slotValues[timeSlot] = nextValue;
    deptObj[processName] = slotValues;

    const personnelOutput = { ...(current.personnelOutput || {}) };
    const personnelByDepartment = { ...(personnelOutput[department] || {}) };
    const personnelByProcess = { ...(personnelByDepartment[processName] || {}) };
    const slotEntries = [...(personnelByProcess[timeSlot] || [])] as Array<{ operatorName: string; value: number }>;
    const normalizedName = operatorName.trim() || "Operator";
    const existingPerson = slotEntries.find((entry) => entry.operatorName === normalizedName);
    if (existingPerson) {
      existingPerson.value += value;
    } else {
      slotEntries.push({ operatorName: normalizedName, value });
    }
    personnelByProcess[timeSlot] = slotEntries;
    personnelByDepartment[processName] = personnelByProcess;
    personnelOutput[department] = personnelByDepartment;

    const updatedMatrix = { ...template, ...current, [department]: deptObj };
    const updatedSummary = recalculateSummary(
      updatedMatrix,
      department,
      processName,
      timeSlot,
      new Date().toISOString(),
    );

    transaction.set(docRef, {
      ...current,
      [department]: deptObj,
      personnelOutput,
      date: dateStr,
      jobOrderId,
      createdAt: current.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastUpdatedBy: operatorName,
      isCompleted: Boolean(current.isCompleted),
      isLocked: Boolean(current.isLocked),
      summary: updatedSummary,
    });
  });
}
