export const JOB_ORDER_STATUSES = [
  "Pending",
  "Ongoing",
  "Finished",
  "Delivered",
  "Active",
  "Completed",
  "Cancelled",
] as const;

export type JobOrderStatus = (typeof JOB_ORDER_STATUSES)[number];

