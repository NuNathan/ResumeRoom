import type { Metadata } from "next";
import Link from "next/link";
import { pageMeta } from "@/lib/metadata";
import { PRIVACY_PATH, policyLinkClass } from "@/components/policy-links";
import { PolicyContact, PolicyDocument, operatorName, type PolicySection } from "../policy-document";

export const metadata: Metadata = pageMeta({
  title: "Privacy Policy",
  description: "How Resume Room handles your account, resume content, AI requests, and billing information.",
  path: PRIVACY_PATH,
});

const sections: PolicySection[] = [
  {
    id: "information",
    title: "Information we collect",
    content: (
      <>
        <p>
          {operatorName} operates Resume Room and is responsible for the personal information described here. We collect
          only what we need to provide the service.
        </p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="text-ink">Account and profile.</strong> Your name, email address, a securely hashed password if you sign up with email, and any contact details you add to your profile. If you use Google sign-in, we receive the basic Google account information described in <a href="#google-user-data" className={policyLinkClass}>Information from your Google account</a>.</li>
          <li><strong className="text-ink">Career and application content.</strong> The experience, education, skills, and other items you save, along with your resumes, cover letters, job descriptions, job links, and company details.</li>
          <li><strong className="text-ink">Billing and usage.</strong> What you’ve bought (the pack, amount, date and Stripe’s receipt link), your Stripe customer and payment identifiers, and how many AI applications you have left. We don’t receive or store your full card number.</li>
          <li><strong className="text-ink">Technical information.</strong> Your IP address and basic browser details, used to keep you signed in, protect accounts, and limit repeated attempts. We also keep service records such as errors and AI usage to run and troubleshoot the service.</li>
        </ul>
        <p>Resume imports are read in your browser. The original file stays on your device; only the items you choose to save are stored in your account.</p>
      </>
    ),
  },
  {
    id: "google-user-data",
    title: "Information from your Google account",
    content: (
      <>
        <p>
          <strong className="text-ink">What we access.</strong> If you choose “Continue with Google”, Google shares only
          your basic profile with Resume Room, through the <code>openid</code>, <code>email</code>, and <code>profile</code>{" "}
          permissions: your Google account ID, your name, your email address, and whether Google has verified that
          address. Google may also include your profile picture, which we don’t store. We don’t request or receive access
          to Gmail, Google Drive, Contacts, Calendar, or any other Google data, and we never receive your Google password.
        </p>
        <p><strong className="text-ink">How we use it.</strong> We use this information only to sign you in and run your account:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li>your Google account ID recognizes you when you sign in again;</li>
          <li>your verified email address connects Google sign-in to an existing Resume Room account with the same address, and stops a second, separate account being made with a password on it;</li>
          <li>your name and email address fill in your Resume Room profile when you first sign in. You can change them in your profile; they appear on the resumes and cover letters you create.</li>
        </ul>
        <p>
          <strong className="text-ink">Storage and protection.</strong> We store this information with your account in our
          database, hosted by Convex, protected by encrypted connections and by checks that let each account reach only its
          own data.
        </p>
        <p>
          <strong className="text-ink">Sharing.</strong> We don’t sell information from your Google account, use it for
          advertising, or transfer it to data brokers or anyone else, except as needed to provide features you use: when you
          ask AI to write a cover letter, the name on your profile is sent to Anthropic with the request (see{" "}
          <a href="#ai" className={policyLinkClass}>When you use AI</a>). We may also disclose it when the law requires.
        </p>
        <p>
          <strong className="text-ink">No AI training.</strong> We don’t use information from your Google account to
          develop, improve, or train artificial intelligence or machine learning models, and our AI providers don’t use it
          to train theirs. Resume Room’s AI works only with text and never creates or edits images: we never use Google APIs or
          information from your Google account to create AI-generated intimate imagery of anyone (non-consensual
          intimate imagery, or NCII).
        </p>
        <p>
          <strong className="text-ink">Retention and deletion.</strong> We keep this information while your account is
          open. To delete it, <a href="#contact" className={policyLinkClass}>ask us to close your account</a>: we delete
          your account, including the information from Google, within 30 days of confirming the request, apart from copies
          in backups, which are overwritten soon after. You can also remove Resume Room’s access at any time at{" "}
          <a href="https://myaccount.google.com/connections" className={policyLinkClass}>myaccount.google.com/connections</a>;
          that stops future sign-ins with Google but doesn’t delete what we already hold.
        </p>
        <p>
          Resume Room’s use and transfer of information received from Google APIs adheres to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" className={policyLinkClass}>
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </>
    ),
  },
  {
    id: "use-and-sharing",
    title: "How we use and share information",
    content: (
      <>
        <p>We use your information to sign you in, save and sync your work, provide the features you ask for, process your purchases, answer your requests, and keep the service reliable and secure.</p>
        <p>We don’t sell your personal information, and we don’t use it for advertising. We share it only with the service providers that run parts of Resume Room for us, and only as needed for that work:</p>
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="text-ink">Convex</strong> and our website host run the app and store your account and content.</li>
          <li><strong className="text-ink">Resend</strong> sends verification and password-reset emails.</li>
          <li><strong className="text-ink">Google</strong> handles Google sign-in when you choose it.</li>
          <li><strong className="text-ink">Stripe</strong> handles checkout, payments, and invoices. We give Stripe your name and email address to set up your billing account.</li>
          <li><strong className="text-ink">Anthropic</strong> and <strong className="text-ink">Google Gemini</strong> process AI requests, as described below.</li>
        </ul>
        <p>We may also disclose information when required by law, to protect the rights and safety of our users or the service, or to address fraud, abuse, or security incidents. If Resume Room is sold or transferred, your information may move to the new operator, who must protect it as this policy describes.</p>
      </>
    ),
  },
  {
    id: "ai",
    title: "When you use AI",
    content: (
      <>
        <p>When you ask AI to choose resume content or write a cover letter, the relevant items from your library, your resume, and the job details are sent to Anthropic. Cover-letter requests include your name. When you give a job link or ask for company research, we send the link, job description, or company details to Google Gemini, which may search the web to read the posting and research the employer.</p>
        <p>These providers process the content to produce a response. Under their terms for paid business use, they don’t use it to train their models, and they may keep it for a limited time for safety and abuse monitoring.</p>
        <p>We save the AI results you can use in the app and keep records such as the job title, company, run status, and model usage. AI is optional: you can build resumes and choose content yourself, and nothing is sent to an AI provider unless you start an AI feature.</p>
      </>
    ),
  },
  {
    id: "storage-location",
    title: "Where your information is stored",
    content: (
      <>
        <p>Our service providers store and process personal information outside Canada, mainly in the United States. While it is there, it is subject to the laws of that country, and authorities there may be able to access it.</p>
        <p>To ask how our service providers outside Canada collect, use, or store your information, <a href="#contact" className={policyLinkClass}>contact our privacy contact</a>.</p>
      </>
    ),
  },
  {
    id: "security",
    title: "How we protect information",
    content: (
      <p>We use reasonable safeguards, including encrypted connections, hashed passwords, checks that let each account reach only its own data, and access by us only when needed to run and support the service. No service can be completely secure, so we can’t guarantee the security of information you send us. If a breach creates a real risk of significant harm to you, we’ll notify you and the authorities as the law requires.</p>
    ),
  },
  {
    id: "browser-storage",
    title: "Cookies and browser storage",
    content: (
      <p>We use a cookie to keep you signed in. Your browser also stores a few short-lived values: your name between starting email sign-up and setting up your profile, and a value that links an email confirmation or Google sign-in to the browser that started it. We don’t use advertising or analytics cookies.</p>
    ),
  },
  {
    id: "children",
    title: "Children",
    content: (
      <p>Resume Room isn’t meant for anyone under 16, and we don’t knowingly collect personal information from them. If you believe a child under 16 has given us personal information, <a href="#contact" className={policyLinkClass}>contact us</a> and we’ll delete it.</p>
    ),
  },
  {
    id: "your-choices",
    title: "Your choices and data retention",
    content: (
      <>
        <p>You can edit your profile, update your library, and download your resumes and cover letters at any time. In <Link href="/account" className={policyLinkClass}>Account</Link>, you can delete your library and resumes; your account and profile stay when you use that option. To close your account and delete your personal information, <a href="#contact" className={policyLinkClass}>contact us</a>; we do it within 30 days of confirming the request.</p>
        <p>You can ask to see the personal information we hold about you, ask us to correct it, or withdraw your consent to how we use it. Withdrawing consent may mean we can no longer provide some or all of the service. We may need to confirm the request is yours, and we’ll respond within the time the law allows (in Alberta, generally 45 days).</p>
        <p>We keep information while your account is open and afterwards only as long as needed to handle billing, resolve disputes, keep the service secure, and meet legal and tax obligations. Deleted information may remain in backups for a limited time before it is overwritten.</p>
        <p>If you’re not satisfied with how we handle a privacy concern, you can contact the Office of the Information and Privacy Commissioner of Alberta.</p>
      </>
    ),
  },
  {
    id: "contact",
    title: "Privacy questions and requests",
    content: (
      <>
        <p>Our privacy contact is {operatorName}, who can answer questions about this policy, including about our service providers outside Canada.</p>
        <PolicyContact />
        <p>We’ll post changes to this policy on this page and update the date above. If we make a significant change, we’ll tell you by email or in the app before it takes effect.</p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <PolicyDocument
      path={PRIVACY_PATH}
      summary="How Resume Room handles your account information and career content, and what you can control."
      sections={sections}
    />
  );
}
