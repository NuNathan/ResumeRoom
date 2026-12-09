import { sessionIdentity } from "@convex-dev/auth/test";
import { sentEmails } from "@convex-dev/auth/components/email/test";
import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import { PASSWORD, backend, codeFromEmail, signUp, visitor } from "../helpers/convex";

describe("signing up", () => {
  test("sends one email, from the app's sender, linking to the validate-email page", async () => {
    const t = backend();
    const started = await visitor(t).mutation(api.auth.signUpWithEmailPassword, { email: "new@example.com", password: PASSWORD });
    expect(started.success).toBe(true);

    const mail = await sentEmails(t);
    expect(mail).toHaveLength(1);
    expect(mail[0].to).toEqual(["new@example.com"]);
    expect(mail[0].from).toBe("Longlist <auth@example.com>");
    expect(`${mail[0].html ?? ""} ${mail[0].text ?? ""}`).toContain("http://localhost:3000/validate-email?");
  });

  test("validating the email signs the person in and records how they signed up", async () => {
    const t = backend();
    const alice = await signUp(t, "alice@example.com", "Alice");
    expect(await alice.query(api.account.info, {})).toEqual({ signUpMethod: "emailPassword", email: "alice@example.com" });
  });

  test("the first visit creates a profile with the sign-up name and the verified email", async () => {
    const t = backend();
    const alice = await signUp(t, "alice@example.com", "  Alice Example  ");
    const lib = await alice.query(api.library.get, {});
    expect(lib?.profile).toMatchObject({ name: "Alice Example", email: "alice@example.com", headline: "", phone: "" });
    expect(lib?.items).toEqual([]);
  });

  test("a later first-visit call never overwrites the profile", async () => {
    const t = backend();
    const alice = await signUp(t, "alice@example.com", "Alice");
    await alice.mutation(api.account.saveProfile, { name: "Renamed", headline: "", email: "", phone: "", addresses: [] });
    await alice.mutation(api.account.ensureProfile, { name: "Alice" });
    expect((await alice.query(api.library.get, {}))?.profile?.name).toBe("Renamed");
  });

  test("a password that's too short is refused, and no email goes out", async () => {
    const t = backend();
    const r = await visitor(t).mutation(api.auth.signUpWithEmailPassword, { email: "x@example.com", password: "short" });
    expect(r).toMatchObject({ success: false, userError: { error: "PASSWORD_TOO_SHORT" } });
    expect(await sentEmails(t)).toHaveLength(0);
  });

  test("an address that's not an email is refused", async () => {
    const t = backend();
    const r = await visitor(t).mutation(api.auth.signUpWithEmailPassword, { email: "not-an-email", password: PASSWORD });
    expect(r).toMatchObject({ success: false, userError: { error: "INVALID_EMAIL" } });
  });

  test("an email that already has an account can't sign up again", async () => {
    const t = backend();
    await signUp(t, "alice@example.com");
    const r = await visitor(t).mutation(api.auth.signUpWithEmailPassword, { email: "alice@example.com", password: PASSWORD });
    expect(r).toMatchObject({ success: false, userError: { error: "EMAIL_TAKEN" } });
  });

  test("the link only works with the secret of the browser that started", async () => {
    const t = backend();
    const browser = visitor(t);
    await browser.mutation(api.auth.signUpWithEmailPassword, { email: "new@example.com", password: PASSWORD });
    const done = await browser.mutation(api.auth.completeSignUpWithEmailPassword, {
      emailCode: await codeFromEmail(t, "new@example.com"),
      browserSecret: "someone else's",
    });
    expect(done.status).toBe("error");
  });

  test("an account that never validated its email can't sign in", async () => {
    const t = backend();
    const browser = visitor(t);
    await browser.mutation(api.auth.signUpWithEmailPassword, { email: "new@example.com", password: PASSWORD });
    const r = await browser.mutation(api.auth.signInWithEmailPassword, { email: "new@example.com", password: PASSWORD });
    expect(r).toMatchObject({ status: "error", userError: { error: "USER_NOT_FOUND" } });
  });
});

describe("signing in", () => {
  test("the right password gives a session that sees the same library", async () => {
    const t = backend();
    const first = await signUp(t, "alice@example.com", "Alice");
    await first.mutation(api.items.addMany, { items: [{ data: { kind: "skill", tags: [], name: "Go", group: "Languages" } }] });

    const r = await visitor(t).mutation(api.auth.signInWithEmailPassword, { email: "alice@example.com", password: PASSWORD });
    if (r.status !== "complete") throw new Error(JSON.stringify(r));
    const again = t.withIdentity(sessionIdentity(r.tokens));
    const lib = await again.query(api.library.get, {});
    expect(lib?.items.map((i) => ("name" in i ? i.name : ""))).toEqual(["Go"]);
  });

  test("a wrong password or an unknown email is refused", async () => {
    const t = backend();
    await signUp(t, "alice@example.com");
    const wrong = await visitor(t).mutation(api.auth.signInWithEmailPassword, { email: "alice@example.com", password: "not the password" });
    expect(wrong).toMatchObject({ status: "error", userError: { error: "INVALID_CREDENTIALS" } });
    const unknown = await visitor(t).mutation(api.auth.signInWithEmailPassword, { email: "nobody@example.com", password: PASSWORD });
    expect(unknown).toMatchObject({ status: "error", userError: { error: "USER_NOT_FOUND" } });
  });
});

describe("passwords", () => {
  test("changing it needs the current one, and the new one works afterwards", async () => {
    const t = backend();
    const alice = await signUp(t, "alice@example.com");
    const NEW = "a brand new long passphrase";

    const wrong = await alice.mutation(api.auth.changePassword, { currentPassword: "nope nope nope", newPassword: NEW });
    expect(wrong).toMatchObject({ success: false, userError: { error: "INVALID_CREDENTIALS" } });
    expect(await alice.mutation(api.auth.changePassword, { currentPassword: PASSWORD, newPassword: NEW })).toEqual({ success: true });

    const old = await visitor(t).mutation(api.auth.signInWithEmailPassword, { email: "alice@example.com", password: PASSWORD });
    expect(old.status).toBe("error");
    const next = await visitor(t).mutation(api.auth.signInWithEmailPassword, { email: "alice@example.com", password: NEW });
    expect(next.status).toBe("complete");
  });

  test("recovery by email sets a new password and signs in", async () => {
    const t = backend();
    await signUp(t, "alice@example.com");
    const browser = visitor(t);
    const started = await browser.mutation(api.auth.startPasswordRecovery, { email: "alice@example.com" });
    if (!started.success) throw new Error(JSON.stringify(started));

    const mail = (await sentEmails(t)).at(-1)!;
    expect(`${mail.html ?? ""} ${mail.text ?? ""}`).toContain("http://localhost:3000/reset-password?");
    const NEW = "recovered long passphrase";
    const done = await browser.mutation(api.auth.completePasswordRecovery, {
      emailCode: await codeFromEmail(t, "alice@example.com"),
      browserSecret: started.browserSecret,
      newPassword: NEW,
    });
    expect(done.status).toBe("complete");
    const r = await visitor(t).mutation(api.auth.signInWithEmailPassword, { email: "alice@example.com", password: NEW });
    expect(r.status).toBe("complete");
  });

  test("recovery for an email with no account says so", async () => {
    const t = backend();
    const r = await visitor(t).mutation(api.auth.startPasswordRecovery, { email: "nobody@example.com" });
    expect(r).toMatchObject({ success: false, userError: { error: "EMAIL_NOT_FOUND" } });
  });
});

describe("signed out", () => {
  test("queries return nothing", async () => {
    const t = backend();
    expect(await t.query(api.library.get, {})).toBeNull();
    expect(await t.query(api.resumes.list, {})).toBeNull();
    expect(await t.query(api.account.info, {})).toBeNull();
  });

  test("every change is refused", async () => {
    const t = backend();
    const refused = "Sign in to continue.";
    await expect(t.mutation(api.account.ensureProfile, {})).rejects.toThrow(refused);
    await expect(t.mutation(api.items.addMany, { items: [] })).rejects.toThrow(refused);
    await expect(
      t.mutation(api.resumes.create, { title: "x", target: { role: "", company: "", posting: "" } }),
    ).rejects.toThrow(refused);
    await expect(t.mutation(api.account.clearLibrary, {})).rejects.toThrow(refused);
    await expect(t.mutation(api.account.loadSample, {})).rejects.toThrow(refused);
  });
});
