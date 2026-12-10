import type { Metadata } from "next";
import Link from "next/link";
import { LICENSE_URL, PRIVACY_PATH, SOURCE_URL, TERMS_PATH, policyLinkClass } from "@/components/policy-links";
import { PolicyContact, PolicyDocument, operatorName, type PolicySection } from "../policy-document";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The terms for using Resume Room, including your content, AI features, and subscriptions.",
};

const contact = <a href="#contact" className={policyLinkClass}>contact us</a>;

const sections: PolicySection[] = [
  {
    id: "account",
    title: "Using Resume Room",
    content: (
      <>
        <p>
          These terms are an agreement between you and {operatorName} (“we” or “us”), the operator of Resume Room. Resume
          Room helps you organize career information, tailor application materials, and download resumes and cover letters.
        </p>
        <p>By creating an account or using the service, you agree to these terms and to our <Link href={PRIVACY_PATH} className={policyLinkClass}>Privacy Policy</Link>. If you don’t agree, don’t use Resume Room.</p>
        <p>You must be at least 16 years old. If you’re under the age of majority where you live, you need a parent’s or guardian’s permission. Give accurate account information, keep your sign-in details secure, and {contact} if you think someone has used your account. You’re responsible for what happens under your account.</p>
      </>
    ),
  },
  {
    id: "content",
    title: "Your content",
    content: (
      <>
        <p>You keep ownership of the content you add. You give us permission to store, copy, process, and display it only as needed to provide the service to you, including through our service providers when you use a feature. This permission ends when your content is deleted, except for copies kept as the Privacy Policy describes.</p>
        <p>Only add content you have the right to use, and don’t add other people’s personal information without their permission. You’re responsible for the accuracy of your content and of the materials you send to employers.</p>
      </>
    ),
  },
  {
    id: "ai-output",
    title: "AI suggestions",
    content: (
      <p>AI choices, job summaries, company research, and cover letters are generated automatically and may be inaccurate, incomplete, or out of date. Review and edit them before you use them, especially anything they say about your experience and qualifications. You decide what to send and to whom. We don’t guarantee an interview, a job offer, or any other hiring outcome.</p>
    ),
  },
  {
    id: "subscriptions",
    title: "Subscriptions, renewals, and refunds",
    content: (
      <>
        <p>Resume tools that don’t use AI are free. Paid plans include a number of AI applications each month. The price, any taxes, and what the plan includes are shown before you pay. Stripe processes payments.</p>
        <p>Plans renew automatically each month, charging the card on file, until you cancel. Your monthly allowance starts again at each renewal, and unused AI applications don’t carry over. An AI run that fails doesn’t count against your allowance.</p>
        <p>Moving to a bigger plan charges the difference for the rest of the month right away. Moving to a smaller plan takes effect at your next renewal. If we change the price of a plan, we’ll tell you before the change applies; the new price applies from your next renewal after that, and you can cancel before then.</p>
        <p>To cancel, open <Link href="/account#plan" className={policyLinkClass}>Account → Plan</Link> and choose <strong className="text-ink">Manage subscription</strong>. Cancelling stops future renewals; you keep your plan until the end of the period you’ve paid for.</p>
        <p>Payments aren’t refundable, including for partly used months or unused AI applications, except where the law requires a refund or we decide otherwise. If you’re charged twice for the same plan, we refund the extra charge. For billing questions or refund requests, {contact}.</p>
      </>
    ),
  },
  {
    id: "acceptable-use",
    title: "Acceptable use",
    content: (
      <>
        <p>Use the service lawfully and respect other people’s rights and privacy. Don’t:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>access or try to access other people’s accounts or data;</li>
          <li>get around billing, usage limits, or security measures;</li>
          <li>use bots, scraping, or other automated means to access the service, or overload it;</li>
          <li>resell or share access to the service or to your account;</li>
          <li>use it to create false, misleading, or fraudulent application materials, or to upload harmful or illegal content.</li>
        </ul>
      </>
    ),
  },
  {
    id: "termination",
    title: "Suspension and closing your account",
    content: (
      <>
        <p>You can stop using Resume Room at any time. To close your account and have your personal information deleted, {contact}. Cancel any paid plan first to stop renewals.</p>
        <p>We may suspend or close your account, with or without notice, if you break these terms, create a risk for us or other users, or if the law requires it. We may also stop offering Resume Room; if we do, we’ll give reasonable notice where we can, so you can download your materials, and refund any unused prepaid period.</p>
        <p>The sections on your content, AI suggestions, disclaimers, liability, indemnity, and governing law continue to apply after your account is closed.</p>
      </>
    ),
  },
  {
    id: "third-parties",
    title: "Other services",
    content: (
      <p>Resume Room relies on other companies’ services, such as Google sign-in and Stripe payments. Their own terms apply when you use them, and we aren’t responsible for them. Links to job postings or other websites are provided for your convenience, and we don’t control their content.</p>
    ),
  },
  {
    id: "disclaimers",
    title: "Disclaimers",
    content: (
      <p>
        To the fullest extent the law allows, Resume Room is provided “as is” and “as available”. We don’t promise that it
        will always be available, error-free, or secure, that AI output will be accurate, or that your materials will
        meet any employer’s requirements, and we disclaim all implied warranties and conditions, including of
        merchantability, fitness for a particular purpose, and non-infringement. Features may change over time. Keep
        your own copies of materials you need.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limitation of liability",
    content: (
      <>
        <p>To the fullest extent the law allows, we won’t be liable for any indirect, incidental, special, consequential, or punitive damages, or for lost profits, lost data, or lost job or business opportunities, arising from your use of Resume Room or from AI output, even if we were told they were possible.</p>
        <p>To the fullest extent the law allows, our total liability for any claim relating to Resume Room is limited to the greater of the amount you paid us in the 12 months before the claim arose and CAD $50.</p>
      </>
    ),
  },
  {
    id: "indemnity",
    title: "Indemnity",
    content: (
      <p>To the extent the law allows, you agree to compensate us for claims, losses, and reasonable costs (including legal fees) that arise from your content, your misuse of the service, or your breach of these terms.</p>
    ),
  },
  {
    id: "law",
    title: "Governing law and your rights",
    content: (
      <>
        <p>These terms are governed by the laws of the Province of Alberta and the federal laws of Canada that apply there. Disputes will be decided by the courts of Alberta, unless the law gives you the right to bring a claim where you live.</p>
        <p>Nothing in these terms limits rights you have as a consumer that can’t be limited or waived by agreement. If any part of these terms can’t be enforced, the rest still applies.</p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    content: (
      <p>We may update these terms. We’ll post the new version on this page and update the date above, and for significant changes we’ll tell you by email or in the app before they take effect. If you keep using Resume Room after changes take effect, the new terms apply; if you don’t agree, stop using the service and cancel any paid plan.</p>
    ),
  },
  {
    id: "source-code",
    title: "Source code and the Resume Room name",
    content: (
      <>
        <p>
          Resume Room’s source code is public on <a href={SOURCE_URL} className={policyLinkClass}>GitHub</a> under the{" "}
          <a href={LICENSE_URL} className={policyLinkClass}>Functional Source License (FSL-1.1-MIT)</a>. That license, not
          these terms, governs what you may do with the code: you may use, change, and share it for any purpose except
          offering a competing commercial product, and each version becomes available under the MIT license two years after
          it is published.
        </p>
        <p>These terms govern your use of the Resume Room service on this website. The code license doesn’t cover your content or anyone else’s, and it gives no right to use the Resume Room name or logo, which identify our service. A copy or fork of the code must use its own name.</p>
      </>
    ),
  },
  {
    id: "general",
    title: "General",
    content: (
      <p>These terms and the Privacy Policy are the whole agreement between you and us about the Resume Room service (the source code license, above, covers the code). If we don’t enforce a term right away, we can still enforce it later. You can’t transfer this agreement to someone else; we may transfer it to a new operator of Resume Room, who must honour it.</p>
    ),
  },
  {
    id: "contact",
    title: "Questions and support",
    content: <PolicyContact />,
  },
];

export default function TermsPage() {
  return (
    <PolicyDocument
      path={TERMS_PATH}
      summary="The terms for using Resume Room, including your content, AI features, and paid plans."
      sections={sections}
    />
  );
}
