import type { ContributionKind, ItemType, SaveStatus } from "@/db/schema";

export const STATUS_LABELS: Record<SaveStatus, string> = {
  later: "To try",
  done: "Tried",
  kept: "Worth keeping",
  dropped: "Not for me",
};

/** What kind of thing it is. Nothing for "other", which says nothing. */
export const typeLabel = (type: ItemType) => (type === "other" ? null : type);

export const KIND_LABELS: Record<ContributionKind, string> = {
  pick: "kept",
  review: "reviewed",
  tip: "shared a tip on",
  guide: "wrote a guide for",
};

/** How long the reason on a pick can be: one line. */
export const MAX_PICK_NOTE = 280;
