import { withdrawReportAction } from "@/app/actions";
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

/** The same on a link you reported yourself. Only you see this one. */
export function ReportedNotice({ itemId }: { itemId: string }) {
  return (
    <div role="note" className={BOX}>
      <p className="font-medium text-red-600">
        You reported this link as dangerous.
      </p>
      <p className="mt-1 text-ink-2">
        Only you see this warning, and you can't share the link. If someone
        shared it publicly, a moderator will review it.
      </p>
      <form action={withdrawReportAction.bind(null, itemId)} className="mt-1">
        <SubmitButton pending="…" className="underline">
          It's not dangerous
        </SubmitButton>
      </form>
    </div>
  );
}
