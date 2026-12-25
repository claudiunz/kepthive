import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SubmitButton } from "@/components/submit-button";
import { getUser, isModerator } from "@/lib/auth";
import { blockedSites, pendingReports } from "@/lib/reports";
import { isPlatform } from "@/lib/urls";
import { reviewReportAction, unblockSiteAction } from "../../actions";

export const metadata: Metadata = { title: "Reported links" };

type Report = Awaited<ReturnType<typeof pendingReports>>[number];

function ReportCard({ report: { item, people, onSite } }: { report: Report }) {
  return (
    <li className="card">
      <p className="label">
        Reported by {people} {people === 1 ? "person" : "people"}
      </p>
      <Link
        href={`/items/${item.id}`}
        className="mt-1 block font-medium hover:underline"
      >
        {item.title}
      </Link>
      {/* Not a link, so it isn't opened by accident. */}
      <p className="muted break-all">{item.url}</p>
      <p className="mt-2 text-sm">
        Blocking {item.domain} hides{" "}
        {onSite === 1 ? "this link" : `all ${onSite} shared links on it`} and
        warns everyone who saved something there.
      </p>
      {isPlatform(item.domain) && (
        <p className="mt-1 text-sm text-red-600">
          Many different people publish on {item.domain}. A block covers all of
          them, not only this link.
        </p>
      )}
      <div className="mt-3 flex gap-3">
        <form action={reviewReportAction.bind(null, item.id, false)}>
          <SubmitButton pending="…" className="button-outline">
            Dismiss
          </SubmitButton>
        </form>
        <form action={reviewReportAction.bind(null, item.id, true)}>
          <SubmitButton pending="Blocking…" className="button">
            Block site
          </SubmitButton>
        </form>
      </div>
    </li>
  );
}

async function Reports() {
  if (!isModerator(await getUser())) notFound();
  const [pending, blocked] = await Promise.all([
    pendingReports(),
    blockedSites(),
  ]);

  return (
    <>
      {pending.length === 0 ? (
        <p className="muted">No reports to review.</p>
      ) : (
        <ul className="space-y-3">
          {pending.map((report) => (
            <ReportCard key={report.item.id} report={report} />
          ))}
        </ul>
      )}

      {blocked.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-medium">Blocked sites</h2>
          <ul className="space-y-2">
            {blocked.map(({ host, blockedAt }) => (
              <li
                key={host}
                className="card flex items-center justify-between gap-4 text-sm"
              >
                <span className="min-w-0 break-all">
                  {host}{" "}
                  <span className="muted">
                    since {blockedAt?.toLocaleDateString("en")}
                  </span>
                </span>
                <form action={unblockSiteAction.bind(null, host)}>
                  <SubmitButton pending="…" className="muted underline">
                    Unblock
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function AdminReportsPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Reported links</h1>
      <p className="muted mb-6">
        Public links people reported as dangerous. Until you block the site,
        only they see a warning. Links in someone's private library never show
        here.
      </p>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Reports />
      </Suspense>
    </>
  );
}
