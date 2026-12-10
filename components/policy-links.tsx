import Link from "next/link";

export const PRIVACY_PATH = "/privacy";
export const TERMS_PATH = "/terms";
export const policyLinkClass = "font-medium text-pen underline decoration-pen/45 underline-offset-4 hover:decoration-current";

export function AccountPolicyNotice({ id }: { id: string }) {
  return (
    <p id={id} className="mt-5 text-sm leading-relaxed text-ink-2">
      By creating an account, you agree to the{" "}
      <Link href={TERMS_PATH} className={policyLinkClass}>Terms of Service</Link> and acknowledge the{" "}
      <Link href={PRIVACY_PATH} className={policyLinkClass}>Privacy Policy</Link>.
    </p>
  );
}
