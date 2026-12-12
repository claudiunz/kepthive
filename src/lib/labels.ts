import type { ContributionKind, SaveStatus } from "@/db/schema";

export const STATUS_LABELS: Record<SaveStatus, string> = {
  later: "Later",
  done: "Done",
  kept: "Kept",
  dropped: "Dropped",
};

export const KIND_LABELS: Record<ContributionKind, string> = {
  pick: "kept",
  review: "reviewed",
  tip: "shared a tip on",
  guide: "wrote a guide for",
};
