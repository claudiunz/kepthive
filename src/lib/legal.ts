// The terms and privacy policy of whoever runs this Kepthive. They're pages on
// their own site, not part of the code: each copy is run by someone else, who
// would otherwise show their users an agreement with the wrong people. Without
// them, nothing is shown.

/** A setting's web address, or null when it's empty or isn't one. */
function pageIn(setting: string | undefined) {
  const url = URL.parse(setting ?? "");
  return url && /^https?:$/.test(url.protocol) ? url.href : null;
}

export type LegalPages = { terms: string | null; privacy: string | null };

export const legalPages = (): LegalPages => ({
  terms: pageIn(process.env.TERMS_URL),
  privacy: pageIn(process.env.PRIVACY_URL),
});
