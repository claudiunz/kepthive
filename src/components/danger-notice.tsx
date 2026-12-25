/** A warning on something you saved whose site is, or leads to, a dangerous one. */
export function DangerNotice({ host }: { host: string }) {
  return (
    <div
      role="note"
      className="border-l-[3px] border-red-600 bg-paper-2 px-3 py-2 text-sm"
    >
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
