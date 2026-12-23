const DAY = 24 * 60 * 60 * 1000;

/** How long something has waited: "today", "yesterday", "3 weeks ago". */
export function waited(since: Date) {
  const days = Math.floor((Date.now() - since.getTime()) / DAY);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (days < 14) return format.format(-days, "day");
  if (days < 60) return format.format(-Math.floor(days / 7), "week");
  return format.format(-Math.floor(days / 30), "month");
}
