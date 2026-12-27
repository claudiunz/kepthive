import { withdrawReportAction } from "@/app/actions";
import type { ReportReason } from "@/db/schema";
import type { Refusal } from "@/lib/sites";
import { SubmitButton } from "./submit-button";

const BOX = "border-l-[3px] border-red-600 bg-paper-2 px-3 py-2 text-sm";

/** A warning on something you saved whose site is, or leads to, a dangerous one. */
export function DangerNotice({ host }: { host: string }) {
  return (
    <div role="note" className={BOX}>
      <p className="font-medium text-red-600">
        Dangerous link: <span className="break-all">{host}</span> was reported
        for malware or phishing.
      </p>
      <p className="mt-1 text-ink-2">
        Kepthive won't open it, describe it or share it. These reports are
        sometimes wrong, and are checked again regularly.
      </p>
    </div>
  );
}

/** On something you saved before it was refused here. */
export function RefusedNotice({ why }: { why: Refusal }) {
  return (
    <div role="note" className={BOX}>
      <p className="font-medium text-red-600">
        {why === "adult"
          ? "This link is for adults only."
          : "This site isn't allowed here anymore."}
      </p>
      <p className="mt-1 text-ink-2">
        It's still in your honey because you saved it before that was known or
        decided. It can't be shared, and once you remove it, it can't be saved
        again.
      </p>
    </div>
  );
}

/** On a link you reported yourself. Only you see this one. */
export function ReportedNotice({
  itemId,
  reason,
}: {
  itemId: string;
  reason: ReportReason;
}) {
  const adult = reason === "adult";
  return (
    <div role="note" className={BOX}>
      <p className="font-medium text-red-600">
        You reported this link as{" "}
        {adult ? "not suitable for people under 18" : "dangerous"}.
      </p>
      <p className="mt-1 text-ink-2">
        Only you see this warning, and you can't share the link. If someone
        shared it publicly, a moderator will review it.
      </p>
      <form action={withdrawReportAction.bind(null, itemId)} className="mt-1">
        <SubmitButton pending="…" className="underline">
          {adult ? "It's suitable" : "It's not dangerous"}
        </SubmitButton>
      </form>
    </div>
  );
}
