import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SubmitButton } from "@/components/submit-button";
import type { LinkProblem } from "@/db/schema";
import { getUser, isModerator } from "@/lib/auth";
import {
  allowedSites,
  blockedLinks,
  blockedSites,
  pendingReports,
} from "@/lib/reports";
import { addressesOf, isPlatform } from "@/lib/urls";
import {
  allowSiteAction,
  banSiteAction,
  reviewReportAction,
  stopAllowingAction,
  unblockLinkAction,
  unblockSiteAction,
} from "../../actions";
import { SiteForm } from "./site-form";

export const metadata: Metadata = { title: "Reported links" };

type Report = Awaited<ReturnType<typeof pendingReports>>[number];

const REASONS: Record<LinkProblem, string> = {
  dangerous: "malware or phishing",
  adult: "not suitable for people under 18",
  banned: "not allowed here",
};

function ReportCard({
  report: { item, reason, people, onSite },
}: {
  report: Report;
}) {
  const review = reviewReportAction.bind(null, item.id, reason);
  return (
    <li className="card">
      <p className="label">
        Reported as {REASONS[reason]} by {people}{" "}
        {people === 1 ? "person" : "people"}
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
        Blocking {addressesOf(item.domain).join(", ")} hides{" "}
        {onSite === 1 ? "this link" : `all ${onSite} shared links on it`}
        {reason === "adult"
          ? ", and nobody can save anything there."
          : " and warns everyone who saved something there."}
      </p>
      {isPlatform(item.domain) && (
        <p className="mt-1 text-sm text-red-600">
          Many different people publish on {item.domain}. A block covers all of
          them, not only this link.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        <form action={review.bind(null, "dismiss")}>
          <SubmitButton pending="…" className="button-outline">
            Dismiss
          </SubmitButton>
        </form>
        {reason === "adult" && (
          <form action={review.bind(null, "block link")}>
            <SubmitButton pending="Blocking…" className="button-outline">
              Block this link
            </SubmitButton>
          </form>
        )}
        <form action={review.bind(null, "block site")}>
          <SubmitButton pending="Blocking…" className="button">
            Block site
          </SubmitButton>
        </form>
      </div>
    </li>
  );
}

/** What was decided about a site or link, with a button to undo it. */
function Decided({
  what,
  detail,
  undo,
  label,
}: {
  what: string;
  detail: string;
  undo: () => Promise<void>;
  label: string;
}) {
  return (
    <li className="card flex items-center justify-between gap-4 text-sm">
      <span className="min-w-0 break-all">
        {what} <span className="muted">{detail}</span>
      </span>
      <form action={undo}>
        <SubmitButton pending="…" className="muted underline">
          {label}
        </SubmitButton>
      </form>
    </li>
  );
}

const since = (date: Date | null) => `since ${date?.toLocaleDateString("en")}`;

async function Reports() {
  if (!isModerator(await getUser())) notFound();
  const [pending, sites, links, allowed] = await Promise.all([
    pendingReports(),
    blockedSites(),
    blockedLinks(),
    allowedSites(),
  ]);

  return (
    <>
      {pending.length === 0 ? (
        <p className="muted">No reports to review.</p>
      ) : (
        <ul className="space-y-3">
          {pending.map((report) => (
            <ReportCard
              key={`${report.item.id} ${report.reason}`}
              report={report}
            />
          ))}
        </ul>
      )}

      <section className="mt-10">
        <h2 className="mb-1 font-medium">Blocked sites</h2>
        <p className="muted mb-3">
          Nobody can save or share anything on a site you block here, or sync it
          from another Kepthive. It covers all that's under it, such as
          old.example.com for example.com.
        </p>
        <SiteForm
          action={banSiteAction}
          label="Block site"
          pending="Blocking…"
        />
        {sites.length > 0 && (
          <ul className="mt-3 space-y-2">
            {sites.map(({ host, blockedAt, blockedFor }) => (
              <Decided
                key={host}
                what={host}
                detail={`${REASONS[blockedFor]}, ${since(blockedAt)}`}
                undo={unblockSiteAction.bind(null, host)}
                label="Unblock"
              />
            ))}
          </ul>
        )}
      </section>

      {links.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 font-medium">Blocked links</h2>
          <ul className="space-y-2">
            {links.map(({ id, url, adultAt }) => (
              <Decided
                key={id}
                what={url}
                detail={since(adultAt)}
                undo={unblockLinkAction.bind(null, id)}
                label="Unblock"
              />
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        <h2 className="mb-1 font-medium">Allowed sites</h2>
        <p className="muted mb-3">
          The list of sites for adults, or a page's own label, is sometimes
          wrong. Allow a site here to let people save and share it.
        </p>
        <SiteForm
          action={allowSiteAction}
          label="Allow site"
          pending="Allowing…"
        />
        {allowed.length > 0 && (
          <ul className="mt-3 space-y-2">
            {allowed.map(({ host, allowedAt }) => (
              <Decided
                key={host}
                what={host}
                detail={since(allowedAt)}
                undo={stopAllowingAction.bind(null, host)}
                label="Stop allowing"
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export default function AdminReportsPage() {
  return (
    <>
      <h1 className="mb-2 text-2xl font-semibold">Reported links</h1>
      <p className="muted mb-6">
        Public links people reported as dangerous, or as not suitable for people
        under 18. Until you block one, only they see a notice on it. Links in
        someone's private honey never show here.
      </p>
      <Suspense fallback={<p className="muted">Loading…</p>}>
        <Reports />
      </Suspense>
    </>
  );
}
