"use server";

import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { REPORT_REASONS, type ReportReason } from "@/db/schema";
import {
  aiStanding,
  findAccount,
  giveMonth,
  inUnits,
  setAiOff,
} from "@/lib/ai-balance";
import { createApiKey, revokeApiKey, setReadsNotes } from "@/lib/api-keys";
import { disconnectAssistant, setAssistantReadsNotes } from "@/lib/assistants";
import { auth, getUser, isAdmin, isModerator } from "@/lib/auth";
import { checkCaptcha } from "@/lib/captcha";
import { reviewCategory, suggestCategory } from "@/lib/categories";
import { approve, decline } from "@/lib/connect";
import { toggleVote } from "@/lib/contributions";
import { deleteAccount } from "@/lib/delete-account";
import {
  addDrafts,
  dismissDraft,
  moveToLibrary,
  saveOrDraft,
} from "@/lib/drafts";
import { confirmEmail } from "@/lib/email-change";
import {
  confirmOwnEmail,
  EmailNotConfirmed,
  requireConfirmed,
  sendConfirmLink,
} from "@/lib/email-confirmation";
import { toggleFollow } from "@/lib/follows";
import {
  proposeInstructions,
  setProjectInstructions,
  setUserInstructions,
} from "@/lib/instructions";
import { deleteNote, updateNote } from "@/lib/notes";
import { markAllRead } from "@/lib/notifications";
import { canResetByEmail } from "@/lib/password-reset";
import {
  changeDetails,
  changeEmail,
  changePassword,
  checkPassword,
} from "@/lib/profile";
import {
  createProject,
  deleteProject,
  projectIdFor,
  setArchived,
} from "@/lib/projects";
import { findsFor, type Related } from "@/lib/related";
import {
  allowSite,
  banSite,
  blockLink,
  blockReportedSite,
  dismissReports,
  reportItem,
  stopAllowing,
  unblockLink,
  unblockSite,
  withdrawReport,
} from "@/lib/reports";
import {
  deleteSave,
  describeAgain,
  parseSaveForm,
  saveItem,
  summariseSave,
  updateSave,
} from "@/lib/saves";
import { offerToShare, type ShareOffer, share, unshare } from "@/lib/sharing";
import { DangerousSite } from "@/lib/sites";
import { connect, disconnect, pull, push } from "@/lib/sync";
import {
  newBackupCodes,
  type Setup,
  setUp,
  signInWithCode,
  turnOff,
  turnOn,
} from "@/lib/two-factor";
import { LinkNeeded, type Suggestion } from "@/lib/unlinked";
import { fields, formList, localPath, UserError } from "@/lib/utils";

export type FormState = {
  message?: string;
  error?: string;
  // It went to Drafts, not the library.
  draft?: boolean;
  // Submitted values, so a failed form keeps what the user typed.
  values?: Record<string, string>;
  // The AI read it, but it needs a link: what to send back with one.
  ask?: { read: string; suggestion?: Suggestion };
  // It was saved, and they could share it too.
  shareOffer?: ShareOffer;
};

async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  return user;
}

/** Everything is rendered per request, so refresh all pages after a change. */
const refresh = () => revalidatePath("/", "layout");

const SECRETS = new Set(["password", "repeat-password", "key"]);

function failed(error: unknown, form?: FormData): FormState {
  const values = form
    ? Object.fromEntries(
        [...form.entries()]
          // Never send secrets back to the browser.
          .filter(([k]) => !SECRETS.has(k))
          .map(([k, v]) => [k, typeof v === "string" ? v : ""]),
      )
    : undefined;
  // It's in Drafts now, or marked there: show that.
  if (error instanceof DangerousSite) refresh();
  if (error instanceof UserError || error instanceof APIError) {
    return { error: error.message, values };
  }
  console.error(error);
  return { error: "Something went wrong. Try again.", values };
}

export async function saveAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const projectId = await projectIdFor(user.id, form.get("project"));
    const saved = await saveOrDraft(
      user.id,
      await parseSaveForm(form),
      projectId,
    );
    refresh();
    return {
      message: `Saved ${saved.title}.`,
      shareOffer: await offerToShare(user.id, saved.id),
    };
  } catch (error) {
    const state = failed(error, form);
    if (!(error instanceof LinkNeeded)) return state;
    const { read, suggestion } = error;
    return { ...state, ask: { read, suggestion } };
  }
}

/** Drops one or more links, or a note, in Drafts, to sort later. */
export async function draftAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const { added, known, dangerous, refused } = await addDrafts(user.id, form);
    refresh();
    const message = !added
      ? "Already in your nectar."
      : added === 1
        ? "Added to your nectar."
        : `Added ${added} links to your nectar.`;
    const rest = added && known ? ` ${known} already there.` : "";
    const warning = dangerous.length
      ? ` Careful: ${dangerous.join(", ")} was reported for malware or phishing.`
      : "";
    const left = refused.length
      ? ` Left out, as they can't be saved here: ${refused.join(", ")}.`
      : "";
    return { message: message + rest + warning + left, draft: true };
  } catch (error) {
    return failed(error, form);
  }
}

/**
 * Moves a draft to a project or the general library. unopened: a dangerous link
 * you move anyway.
 */
export async function moveToLibraryAction(
  id: string,
  unopened: boolean,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const projectId = await projectIdFor(user.id, form.get("project"));
    await moveToLibrary(user.id, id, projectId, unopened);
  } catch (error) {
    return failed(error, form);
  }
  refresh();
  return {};
}

export async function dismissDraftAction(id: string) {
  const user = await requireUser();
  await dismissDraft(user.id, id);
  refresh();
}

export async function saveItemAction(
  itemId: string,
  projectId: string | null = null,
) {
  const user = await requireUser();
  await saveItem(user.id, itemId, await projectIdFor(user.id, projectId));
  refresh();
}

/** What others kept alongside a project (null: general) or one saved item. */
export async function findsAction(
  scope: { projectId: string | null } | { itemId: string },
): Promise<{ items?: Related[]; error?: string }> {
  const user = await requireUser();
  try {
    return { items: await findsFor(user.id, scope) };
  } catch (error) {
    return failed(error);
  }
}

/** Saves a link someone else kept, into a project or the general library. */
export async function saveLinkAction(
  url: string,
  projectId: string | null,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const saved = await saveOrDraft(
      user.id,
      { url },
      await projectIdFor(user.id, projectId),
    );
    refresh();
    return { message: `Saved ${saved.title}.` };
  } catch (error) {
    return failed(error);
  }
}

export async function createProjectAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  let slug: string;
  try {
    slug = (await createProject(user.id, form)).slug;
  } catch (error) {
    return failed(error, form);
  }
  refresh();
  redirect(`/honey?jar=${slug}`);
}

export async function archiveProjectAction(id: string, archived: boolean) {
  const user = await requireUser();
  await setArchived(user.id, id, archived);
  refresh();
}

export async function deleteProjectAction(id: string) {
  const user = await requireUser();
  await deleteProject(user.id, id);
  refresh();
  redirect("/honey");
}

export async function updateSaveAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await updateSave(user.id, id, form);
    refresh();
    return { message: "Updated." };
  } catch (error) {
    return failed(error, form);
  }
}

export async function summariseAction(id: string): Promise<FormState> {
  const user = await requireUser();
  try {
    await summariseSave(user.id, id);
    refresh();
    return {};
  } catch (error) {
    return failed(error);
  }
}

/** Describes an item in your library again, with AI. */
export async function describeAgainAction(itemId: string): Promise<FormState> {
  const user = await requireUser();
  try {
    await describeAgain(user.id, itemId);
    refresh();
    return { message: "Updated." };
  } catch (error) {
    return failed(error);
  }
}

/** Turns the AI on or off for your account. */
export async function setAiOffAction(off: boolean) {
  const user = await requireUser();
  await setAiOff(user.id, off);
  refresh();
}

/** Gives someone a month of the plan. The form's reference makes it count once. */
export async function giveMonthAction(
  reference: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isAdmin(await requireUser()))
    return { error: "Only admins can do this." };
  try {
    const account = await findAccount(String(form.get("account") ?? ""));
    const given = await giveMonth(account.id, `manual:${reference}`);
    const { left } = await aiStanding(account.id);
    refresh();
    const now =
      left === null
        ? `${account.name} is an admin, so their AI has no limit anyway.`
        : `${account.name} has ${inUnits(left)} now.`;
    return {
      message: given ? `Done. ${now}` : `That was already given. ${now}`,
    };
  } catch (error) {
    return failed(error, form);
  }
}

/** Saves summary instructions for your account, or for one of your projects. */
export async function instructionsAction(
  projectId: string | null,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const text = form.get("instructions");
  if (projectId) await setProjectInstructions(user.id, projectId, text);
  else await setUserInstructions(user.id, text);
  refresh();
  return { message: "Saved." };
}

/** Instructions proposed by the AI from what you saved. */
export async function suggestInstructionsAction(
  projectId: string | null,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const text = await proposeInstructions(user.id, projectId);
    if (!text) return { error: "Save a few things first." };
    return { values: { instructions: text } };
  } catch (error) {
    return failed(error);
  }
}

export async function removeSaveAction(id: string) {
  const user = await requireUser();
  await deleteSave(user.id, id);
  refresh();
}

export async function updateNoteAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await updateNote(user.id, id, form);
    refresh();
    return { message: "Updated." };
  } catch (error) {
    return failed(error, form);
  }
}

export async function removeNoteAction(id: string) {
  const user = await requireUser();
  await deleteNote(user.id, id);
  refresh();
  redirect("/honey");
}

export async function contributeAction(
  itemId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await share(user.id, itemId, {
      ...fields(form),
      topics: formList(form, "topic"),
    });
    refresh();
    return { message: "Shared." };
  } catch (error) {
    return failed(error, form);
  }
}

export async function deleteContributionAction(id: string) {
  const user = await requireUser();
  await unshare(user.id, id);
  refresh();
}

/** For buttons that can't show an error: goes to the profile, about the email. */
async function askToConfirm(task: Promise<void>) {
  try {
    await task;
  } catch (error) {
    if (error instanceof EmailNotConfirmed) redirect("/profile");
    throw error;
  }
}

export async function voteAction(contributionId: string) {
  const user = await requireUser();
  await askToConfirm(toggleVote(user.id, contributionId));
  refresh();
}

export async function followAction(type: string, id: string) {
  const user = await requireUser();
  await askToConfirm(toggleFollow(user.id, type, id));
  refresh();
}

export async function suggestCategoryAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await suggestCategory(user.id, form);
    return { message: "Thanks! An admin will review your suggestion." };
  } catch (error) {
    return failed(error, form);
  }
}

export async function reviewCategoryAction(
  id: string,
  approve: boolean,
  form: FormData,
) {
  const user = await requireUser();
  if (!isModerator(user)) notFound();
  await reviewCategory(user.id, id, approve, String(form.get("reason") ?? ""));
  refresh();
}

const reasonSchema = z.enum(REPORT_REASONS);

/** Reports a link: it changes what you see and, if it's public, asks a moderator. */
export async function reportAction(
  itemId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const reason = reasonSchema.safeParse(form.get("reason"));
    if (!reason.success) throw new UserError("Choose what's wrong with it.");
    await reportItem(user.id, itemId, reason.data);
    refresh();
    return {};
  } catch (error) {
    return failed(error);
  }
}

export async function withdrawReportAction(itemId: string) {
  const user = await requireUser();
  await withdrawReport(user.id, itemId);
  refresh();
}

/** Blocks a reported link or its whole site for everyone, or leaves it as it is. */
export async function reviewReportAction(
  itemId: string,
  reason: ReportReason,
  verdict: "dismiss" | "block link" | "block site",
) {
  const user = await requireUser();
  if (!isModerator(user)) notFound();
  if (verdict === "block site")
    await blockReportedSite(user.id, itemId, reason);
  else if (verdict === "block link") await blockLink(itemId);
  else await dismissReports(itemId, reason);
  refresh();
}

/** Blocks a site by name, whether or not anyone reported it. */
export async function banSiteAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  if (!isModerator(user)) notFound();
  try {
    const blocked = await banSite(user.id, String(form.get("site") ?? ""));
    refresh();
    return { message: `Blocked ${blocked.join(", ")}.` };
  } catch (error) {
    return failed(error, form);
  }
}

export async function unblockSiteAction(host: string) {
  const user = await requireUser();
  if (!isModerator(user)) notFound();
  await unblockSite(host);
  refresh();
}

export async function unblockLinkAction(itemId: string) {
  if (!isModerator(await requireUser())) notFound();
  await unblockLink(itemId);
  refresh();
}

/** Lets a site through that's wrongly on the list of sites for adults. */
export async function allowSiteAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isModerator(await requireUser())) notFound();
  try {
    const host = await allowSite(String(form.get("site") ?? ""));
    refresh();
    return { message: `${host} is no longer treated as for adults.` };
  } catch (error) {
    return failed(error, form);
  }
}

export async function stopAllowingAction(host: string) {
  if (!isModerator(await requireUser())) notFound();
  await stopAllowing(host);
  refresh();
}

export async function markReadAction() {
  const user = await requireUser();
  await markAllRead(user.id);
  refresh();
}

/** Throws unless a form's captcha passed, when there is one. */
async function formCaptcha(form: FormData) {
  const from = await headers();
  await checkCaptcha(
    form.get("cf-turnstile-response"),
    from.get("cf-connecting-ip") ?? from.get("x-forwarded-for"),
  );
}

export async function authenticate(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const password = String(form.get("password"));
  const next = localPath(form.get("next"));
  let needsCode = false;
  try {
    if (form.get("mode") === "sign-up") {
      const name = String(form.get("name"));
      const email = String(form.get("email"));
      const username = String(form.get("username"));
      if (form.get("repeat-password") !== password)
        throw new UserError("The two passwords aren't the same.");
      await formCaptcha(form);
      await auth.api.signUpEmail({ body: { name, email, password, username } });
    } else {
      // Sign in with an email or a username.
      const login = String(form.get("login")).trim();
      // Where it comes from, to limit wrong passwords (see guessing.ts).
      const from = await headers();
      const answer = login.includes("@")
        ? await auth.api.signInEmail({
            body: { email: login, password },
            headers: from,
          })
        : await auth.api.signInUsername({
            body: { username: login, password },
            headers: from,
          });
      needsCode = answer !== null && "twoFactorRedirect" in answer;
    }
  } catch (error) {
    const state = failed(error, form);
    if (/username is already taken/i.test(state.error ?? ""))
      state.error = "That username is taken. If it's yours, sign in instead.";
    if (/user already exists/i.test(state.error ?? ""))
      state.error =
        "That email already has an account here. If it's yours, sign in, or use “Forgot password?” to get in.";
    return state;
  }
  redirect(needsCode ? `/sign-in/code?next=${encodeURIComponent(next)}` : next);
}

/** The second step of signing in, for accounts with two-factor sign-in on. */
export async function signInCodeAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    await signInWithCode(form.get("code"), form.get("kind") === "backup");
  } catch (error) {
    return failed(error);
  }
  redirect(localPath(form.get("next")));
}

/** Emails a link to set a new password. */
export async function requestResetAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    if (!canResetByEmail())
      throw new UserError("This Kepthive can't send emails.");
    await formCaptcha(form);
    const email = String(form.get("email")).trim();
    await auth.api.requestPasswordReset({ body: { email } });
  } catch (error) {
    return failed(error, form);
  }
  // The same answer for every email, so it doesn't tell who has an account.
  return {
    message:
      "If that email has an account here, a link is on its way. Not there in a few minutes? Check your spam folder.",
  };
}

/** Sets a new password with the token from an emailed link. */
export async function resetPasswordAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    await auth.api.resetPassword({
      body: {
        token: String(form.get("token")),
        newPassword: String(form.get("password")),
      },
    });
  } catch (error) {
    if (error instanceof APIError && error.body?.code === "INVALID_TOKEN")
      return { error: "This link has expired or was already used." };
    return failed(error);
  }
  redirect("/sign-in?reset=done");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

export type TwoFactorState = {
  error?: string;
  setup?: Setup;
  backupCodes?: string[];
};

/** Starts turning on two-factor sign-in: what to add to the app. */
export async function setUpTwoFactorAction(
  _: TwoFactorState,
  form: FormData,
): Promise<TwoFactorState> {
  await requireUser();
  try {
    return { setup: await setUp(form.get("password")) };
  } catch (error) {
    return failed(error);
  }
}

/** Turns on two-factor sign-in, with a first code from the app. */
export async function turnOnTwoFactorAction(
  _: TwoFactorState,
  form: FormData,
): Promise<TwoFactorState> {
  const user = await requireUser();
  try {
    await turnOn(user, form.get("code"));
  } catch (error) {
    return failed(error);
  }
  redirect("/settings");
}

export async function turnOffTwoFactorAction(
  _: TwoFactorState,
  form: FormData,
): Promise<TwoFactorState> {
  await requireUser();
  try {
    await turnOff(form.get("password"), form.get("code"));
  } catch (error) {
    return failed(error);
  }
  redirect("/settings");
}

/** Replaces the backup codes. The new ones come back once. */
export async function newBackupCodesAction(
  _: TwoFactorState,
  form: FormData,
): Promise<TwoFactorState> {
  await requireUser();
  try {
    const backupCodes = await newBackupCodes(
      form.get("password"),
      form.get("code"),
    );
    refresh();
    return { backupCodes };
  } catch (error) {
    return failed(error);
  }
}

/** Changes your name and username. */
export async function detailsAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  await requireUser();
  try {
    await changeDetails(form.get("name"), form.get("username"));
  } catch (error) {
    return failed(error, form);
  }
  refresh();
  return { message: "Saved." };
}

/** Changes your email, or emails a link to confirm the new one. */
export async function emailAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const message = await changeEmail(
      user,
      form.get("email"),
      form.get("password"),
    );
    refresh();
    return { message };
  } catch (error) {
    return failed(error, form);
  }
}

/** Uses the link that was sent to a new email. Works without signing in. */
export async function confirmEmailAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  try {
    await confirmEmail(String(form.get("token")));
  } catch (error) {
    return failed(error);
  }
  return { message: "Your email is changed. Sign in with it from now on." };
}

/** Emails another link to confirm the email of whoever is signed in. */
export async function sendConfirmLinkAction(): Promise<FormState> {
  const user = await requireUser();
  try {
    await sendConfirmLink(user);
  } catch (error) {
    return failed(error);
  }
  return {
    message: `We sent a link to ${user.email}. Not there in a few minutes? Check your spam folder.`,
  };
}

/** Uses a link that confirms the email of whoever is signed in. */
export async function confirmOwnEmailAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await confirmOwnEmail(user, String(form.get("token")));
  } catch (error) {
    return failed(error);
  }
  refresh();
  return {};
}

export async function passwordAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await changePassword(
      user.id,
      form.get("password"),
      form.get("new-password"),
    );
  } catch (error) {
    // Without the form, so no password goes back to the browser.
    return failed(error);
  }
  // This device has a new session now, which only a new request sees.
  redirect("/profile?password=changed");
}

/** Deletes your account and everything in it, for good. */
export async function deleteAccountAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await deleteAccount(user, form.get("password"), form.get("code"));
  } catch (error) {
    return failed(error);
  }
  // The session is gone already. This clears its cookies.
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in?deleted=done");
}

/**
 * Creates an API key. The key comes back once, in `values.key`. It needs the
 * password, as a key keeps working after signing out and needs no code.
 */
export async function createApiKeyAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await requireConfirmed(user.id);
    await checkPassword(form.get("password"));
    const key = await createApiKey(
      user.id,
      form.get("name"),
      form.get("access"),
    );
    refresh();
    return { values: { key } };
  } catch (error) {
    return failed(error, form);
  }
}

export async function revokeApiKeyAction(id: string) {
  const user = await requireUser();
  await revokeApiKey(user.id, id);
  refresh();
}

export async function setReadsNotesAction(id: string, readsNotes: boolean) {
  const user = await requireUser();
  await setReadsNotes(user.id, id, readsNotes);
  refresh();
}

/** Answers an assistant that wants to connect, and goes back to it. */
export async function connectAction(
  query: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  let back: string;
  try {
    back =
      form.get("answer") === "allow"
        ? await approve(query, {
            access: form.get("access"),
            notes: form.get("notes") === "on",
            password: form.get("password"),
          })
        : await decline(query);
  } catch (error) {
    return failed(error, form);
  }
  redirect(back);
}

export async function disconnectAssistantAction(clientId: string) {
  const user = await requireUser();
  await disconnectAssistant(user.id, clientId);
  refresh();
}

export async function setAssistantReadsNotesAction(
  clientId: string,
  readsNotes: boolean,
) {
  const user = await requireUser();
  await setAssistantReadsNotes(user.id, clientId, readsNotes);
  refresh();
}

/** Connects to your account on the hub, after checking the key there. */
export async function connectSyncAction(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    await connect(user.id, form);
    refresh();
    return { message: "Connected." };
  } catch (error) {
    return failed(error, form);
  }
}

export async function disconnectSyncAction() {
  const user = await requireUser();
  await disconnect(user.id);
  refresh();
}

/** Sends one save, or everything that changed when no id is given. */
export async function sendAction(saveId: string | null): Promise<FormState> {
  const user = await requireUser();
  try {
    const {
      sent,
      failed: notSent,
      error,
    } = await push(user.id, saveId ? [saveId] : undefined);
    refresh();
    if (notSent)
      return { error: `Sent ${sent}. ${notSent} couldn't be sent: ${error}` };
    return { message: sent ? `Sent ${sent}.` : "Nothing new to send." };
  } catch (error) {
    return failed(error);
  }
}

/** Copies what's new in your account on the hub to here. */
export async function receiveAction(): Promise<FormState> {
  const user = await requireUser();
  try {
    const { received, failed: refused, error } = await pull(user.id);
    refresh();
    if (refused)
      return {
        error: `Got ${received}. ${refused} couldn't be added: ${error}`,
      };
    return {
      message: received
        ? `Got ${received} new or changed.`
        : "Nothing new to get.",
    };
  } catch (error) {
    return failed(error);
  }
}
