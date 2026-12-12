import type { Status } from "@/db/schema";

export const STATUS_LABELS: Record<Status, string> = {
  to_try: "To try",
  tried: "Tried",
  kept: "Kept",
  dropped: "Dropped",
};
