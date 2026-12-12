"use server";

import { APIError } from "better-auth/api";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, getUser } from "@/lib/auth";
import {
  createSave,
  deleteSave,
  parseSaveForm,
  UserError,
  updateSave,
} from "@/lib/saves";

export type FormState = {
  message?: string;
  error?: string;
  // Submitted values, so a failed form keeps what the user typed.
  values?: Record<string, string>;
};

async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  return user;
}

function toFormState(error: unknown): FormState {
  if (error instanceof UserError || error instanceof APIError) {
    return { error: error.message };
  }
  console.error(error);
  return { error: "Something went wrong. Try again." };
}

export async function saveTool(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const user = await requireUser();
  try {
    const tool = await createSave(user.id, await parseSaveForm(form));
    revalidatePath("/library");
    return { message: `Saved ${tool.name}.` };
  } catch (error) {
    const values = {
      url: String(form.get("url") ?? ""),
      text: String(form.get("text") ?? ""),
    };
    return { ...toFormState(error), values };
  }
}

export async function reviewTool(id: string, form: FormData) {
  const user = await requireUser();
  await updateSave(user.id, id, form);
  revalidatePath("/library");
}

export async function removeTool(id: string) {
  const user = await requireUser();
  await deleteSave(user.id, id);
  revalidatePath("/library");
}

export async function authenticate(
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const email = String(form.get("email"));
  const password = String(form.get("password"));
  try {
    if (form.get("mode") === "sign-up") {
      const name = String(form.get("name"));
      await auth.api.signUpEmail({ body: { name, email, password } });
    } else {
      await auth.api.signInEmail({ body: { email, password } });
    }
  } catch (error) {
    return toFormState(error);
  }
  redirect("/library");
}

export async function signOut() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}
