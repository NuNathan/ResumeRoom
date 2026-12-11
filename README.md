# Resume Room

Keep everything resume-worthy in one library, then pick the best of it for each job.
Next.js frontend, [Convex](https://convex.dev) backend, [Convex Auth](https://docs.convex.dev/auth/convex-auth/) for sign-in.

## Public policies

`/privacy` and `/terms` are public. Both need two settings in the Next.js environment, and a production build
stops without them (development shows a placeholder):

- `LEGAL_OPERATOR_NAME`: who operates Resume Room, as the other party to the terms and the privacy contact. Your
  full legal name, or your business's registered name.
- `SUPPORT_EMAIL`: the public inbox for privacy, account, and billing requests.

Use `.env.local` for local development and the frontend host's environment settings for production, then redeploy
after changes. The terms are governed by Alberta law. After changing either page, update the date in
`app/(policies)/policy-document.tsx`.

## Public site and search

The signed-out pages live in `app/(site)`: the home page, `/templates`, `/cover-letters`, `/import` and `/pricing`.
`lib/site.ts` lists them once, and the sitemap, `robots.txt`, the footer and canonical URLs all read from
it, so add a new public page there. Each page sets its metadata with `pageMeta()` from `lib/metadata.ts`.

- `NEXT_PUBLIC_SITE_URL`: the site's address, like `https://resumeroom.app`, with no trailing slash. Canonical
  URLs, the sitemap and link-preview images are built on it. A production build stops without it (on Vercel the
  production domain is used if it's unset); development falls back to `http://localhost:3000`. Use the same
  address as Convex's `SITE_URL`.

Link previews are drawn by `lib/og.tsx`, in Mona Sans read from `assets/fonts`. Each page's preview is served at
`/og/<page>`, with its title in `OG_TITLES`. The pages describe how the product works, so when a feature changes,
check `app/(site)` for claims about it.

## License

The code is under the [Functional Source License, Version 1.1, MIT Future License](LICENSE.md) (`FSL-1.1-MIT`).
In plain words:

- **You can** use, copy, change and share it for anything except a competing commercial product: run it yourself,
  learn from it, use it at work, build something different on it, or help a client set it up.
- **You can't** offer it, or something substantially like it, as a paid or otherwise commercial service that
  competes with Resume Room.
- **Two years after** each version is published, that version is also available under the plain MIT license, with
  no restriction at all.
- **The name and logo aren't licensed.** "Resume Room" and its logo identify this project; a copy or fork must use
  its own name.

Copyright 2026 Nathan Campbell. Contributions are accepted under the same license.

Not covered by that license: the fonts in `public/fonts` (IBM Plex Sans and Source Serif 4) and `assets/fonts`
(Mona Sans) are under the SIL Open Font License 1.1, with their licenses next to them; the npm packages keep their
own licenses.

## Backend setup

The Convex deployment won't accept a push until these are set (`npx convex env set NAME value`):

| Variable | What it is |
| --- | --- |
| `RESEND_API_KEY` | Resend API key. Sign-up confirmation and password-reset emails go through Resend. |
| `SENDER_EMAIL` | From address. `onboarding@resend.dev` works with no domain setup, but Resend then only delivers to the email on your Resend account. To let anyone sign up, verify a domain in Resend and use an address on it. |
| `SENDER_NAME` | Optional. Defaults to "Resume Room". |
| `SITE_URL` | Where the frontend is served. Emailed links point here. Defaults to `http://localhost:3000`. |
| `AUTH_GOOGLE_CLIENT_ID`, `AUTH_GOOGLE_CLIENT_SECRET` | The Google OAuth client for "Continue with Google" (see [Google sign-in](#google-sign-in)). |
| `GEMINI_API_KEY` | Optional. A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). Turns on reading job links and researching companies. |
| `ANTHROPIC_API_KEY` | Optional. A Claude API key from [platform.claude.com](https://platform.claude.com). Turns on AI picks and AI cover letters. Without it, "Let AI choose" falls back to keyword matching in the browser, and the cover letter offers only the template. |
| `STRIPE_SECRET_KEY` | Optional. A Stripe secret key (`sk_test_...` while testing). Turns on buying AI applications. Without it, the account page says they aren't on sale yet. |
| `STRIPE_WEBHOOK_SECRET` | Optional. The signing secret (`whsec_...`) of the Stripe webhook below. Without it, Stripe's news about payments is refused; purchases are still added when people come back from checkout. |

Production needs its own values (`npx convex env set --prod ...`), with `SITE_URL` set to the real domain.

## Google sign-in

"Continue with Google" is on the sign-in and create-account pages, next to email and password.

1. In Google Cloud, under Google Auth Platform, set up the consent screen (audience External; scopes `openid`,
   `userinfo.email`, `userinfo.profile`, which need no Google review). Then create a **Web application** client with
   the redirect URI `https://<deployment>.convex.site/oauth/google/callback`. Leave JavaScript origins empty.
2. `npx convex env set AUTH_GOOGLE_CLIENT_ID ...` and `npx convex env set AUTH_GOOGLE_CLIENT_SECRET ...`.
3. While the app is in Testing in Google, only the test users listed there can sign in. Publish it under Audience
   when launching. A production deployment has its own `.convex.site` address, so add its redirect URI too.

Google sends the browser to the component's callback, which sends it back to the page it started from: only
`SITE_URL` and `http://localhost:3000` are allowed (`allowedRedirectOrigins` in `convex/auth.ts`).

**One account per email.** A Google account whose email Google has verified, matching an address someone verified
by signing up with email, signs into that account (`users.createUser`). Otherwise it's a new account, which takes
its name and email from Google and has no password. The other way round, an email sign-up on an address a Google
account has verified is refused before any account is made or email sent, and the person is pointed to Google
(`convex/emailAccounts.ts`, which the sign-up form calls instead of Convex Auth's sign-up directly). Sign-in and
"Forgot your password?" also say an address signs in with Google, rather than "no account". An address Google hasn't
verified never blocks anything. These lookups are limited per IP, so they can't be used to list who has an account.

## AI

Four agents, each a separate model call. They run as Convex actions (`convex/aiRun.ts`); prompts, schemas and model
names are in `convex/aiPrompt.ts`, and which steps a run needs is decided in `convex/aiPlan.ts`.

| Agent | Model | Job |
| --- | --- | --- |
| Job reader | `gemini-3.1-flash-lite` | Reads the post from its link (URL context) or the pasted text. Stores a summary on the resume (`jobSummary`), and fills in the role and company. |
| Company researcher | `gemini-3.1-flash-lite` | Searches the web (Google Search grounding) and stores a summary with sources (`companyResearch`). |
| Resume picker | `claude-haiku-5-5` | Picks items and single lines from the library to fit the resume's page limit (1 to 3 pages), from the job summary and research. It only chooses; it never rewrites your text. Your own picks always stay. |
| Letter writer | `claude-sonnet-5-5` | Writes the cover letter from the picks, the job summary, the research and anything you ask it to mention. Written alongside the picks, it works from the whole library instead. |

- **Reading a link.** A new resume made with only a job link is read straight away; the job details also have a
  "Read job post" button. Pasted post text wins over the link.
- **Reading and researching together.** The researcher starts as soon as there's a company: at once if one was
  typed, or else the moment the reader writes the company down. The reader's answer streams with the company near
  the front (`propertyOrdering`), so research runs while the rest of the post is summarized.
- **Company names.** A company you typed is kept unless the post clearly names a different one (`sameCompany`
  ignores case, legal suffixes like "Inc." and initials). If it changes, the resume says so and you can change it back.
- **Watching it work.** Haiku and Sonnet stream. Every 400 ms the action saves what it has so far (a summary
  of the model's thinking, and the picks or the letter as they come in) to the `aiLive` table, which the page reads
  only while a run is going. Picks appear on the resume as they're chosen; the letter appears word by word. The
  thinking shown is a summary Claude writes of its reasoning, at no extra cost.
- **Resume and letter together.** With "Also write the cover letter" ticked, Haiku and Sonnet start at the same
  time, after any reading. The picks are saved as soon as they're in (`savePicks`), so the page fits them while the
  letter is still being written; the letter follows (`saveLetter`). If only the letter fails, the picks stay and the
  run says why (`letterError`). Undo takes back both.
- **Pages.** The preview draws each page as its own sheet, breaking where the PDF does (`lib/pages.ts`): never inside
  a job, project or skills group (only one taller than a whole page breaks, between its lines), and never with a
  section heading last on a page.
- **Fit.** The agents can't see the page, so `convex/aiFit.ts` works out how much fits from the template's type sizes,
  the paper and the fonts' measured character widths. The picker gets the lines a page holds and what each item and
  line takes, and plans where pages end so nothing is cut in two. The letter writer gets the words that fit on one page. Pages past the resume's limit are outlined in red,
  and after an AI run the page drops its weakest picks until it fits.
- **Style.** Haiku also gets Compact's figures (unless the resume is Compact already) and answers `style`: "keep", or
  "compact" when that saves a page or the strongest case for the job won't fit otherwise. Its sums can be off, so the
  server checks its picks with the same figures (`resumeLines`, `pagesFor`) and switches when Compact saves a page.
  `tests/import/page-estimate.test.tsx` holds that estimate to the page count of the rendered PDF. The page switches as soon as it says so; undo puts
  the old style back. The cover letter has its own style (`letterTemplate`, the resume's until set), and Sonnet is
  fitted to that one.
- **Size.** Each resume has a size (`lib/size.ts`): text, line spacing and margins as shares of its style's own,
  applied the same way by the preview (CSS variables in `app/globals.css`), the PDF and `aiFit.ts`. With "Fit to the
  pages" on (the default), the preview aims for the page count the resume is closest to, within its limit, and finds
  the largest size between the tightest and loosest fit (text 94–106%, spacing 90–110%, margins 80–120%) that still
  fits, leaving half a line spare at each page's foot. The fitted size is saved, so downloads and thumbnails match;
  saving only that doesn't move the resume up the list. Moving a slider (wider ranges) turns fitting off. With
  fitting on, Haiku plans at the designed size, and the Compact check compares both styles at their tightest.
- **Yours and the AI's.** A run replaces the AI's earlier picks and keeps yours. Ownership is per line: a line you
  tick under an AI pick is stored in the pick's `yours`, highlighted as yours, and kept through later runs (Haiku is
  told about it). If a run leaves that item out, it stays with just your lines, as your pick (`withYourLines` in
  `lib/pick.ts`). Trimming to fit the page never drops your lines.
- **Reuse.** A summary or research is redone only when the post or company changes, so picks and letters don't pay for
  reading again. A link that couldn't be read is tried again on the next run.
- **Limits.** Each person gets 15 runs at once and 40 a day (`convex/ai.ts`). If Sonnet declines a request, the API
  retries it on its default fallback model; Haiku has no fallback. A run still going after 12 minutes has died
  (Convex stops actions at 10): it's ended as failed, so another can start (`RUN_TIMEOUT` in `convex/aiPlan.ts`).
- Some job sites (LinkedIn, Indeed) block automated readers. With nothing else to go on, a run stops there and asks
  for the post's text, rather than picking or writing from the job title alone.
- **Picks and letter together.** If the picks fail, the letter being written alongside is stopped and not saved.
- **Prompt caching.** Claude caches the start of a prompt, and a request that starts the same way reads it back at a
  tenth of the price or less. So the prompts put what changes least first (`pickPrompt` and `letterPrompt` in
  `convex/aiPrompt.ts`, breakpoints in `convex/aiRun.ts`):
  - **Haiku (picks):** its instructions and your library, kept for an hour, so applying to several jobs in a sitting
    reads them back; then the job and company, kept for 5 minutes, for picking again.
  - **Sonnet (letters):** the job and company, then the resume, kept for 5 minutes, for rewrites. Its instructions
    alone are under the 512 tokens needed to cache.
  - The run log's cache columns show whether it's working. The Gemini prompts are mostly the job post itself, which
    differs every time, so there's nothing to cache there.
- **Run log.** Every run gets a row in `aiRunLogs` (task, plan, the job as it was, status, time taken, and totals),
  and every model call one in `aiCallLogs` (agent, model asked for and model that answered, tokens in and out,
  thinking, cache reads and writes, Gemini searches and pages read, time to first token, time taken, and an
  estimated cost). Look in the dashboard's Data tab, or run `npx convex run aiLog:recent '{"limit": 5}'` (also
  takes `userId` or `resumeId`). Costs are estimates from the list prices in `convex/aiCost.ts`. What a run found
  isn't copied: it stays on the resume its `resumeId` points to.

## Payments

AI is pay as you go, through Stripe; everything else is free. People buy packs of AI applications, each a one-time
payment with no subscription. The packs are in `PACKS` in `convex/packs.ts`: Starter $5 CAD for 50 AI applications,
Plus $10 for 100, Pro $20 for 200. Packs add up and never expire.

**Setup** (once per deployment, test mode first):

1. `npx convex env set STRIPE_SECRET_KEY sk_test_...`
2. `npx convex run billing:setupStripe` creates a product and one-time price for each pack and saves the price ids
   in the `packs` table. Running it again reuses what's there. After changing `PACKS`, run it again: a changed price
   or size makes a new Stripe price and archives the old one (each price carries its pack and size in its metadata,
   so a checkout on an old price still adds the right amount). Each product gets the tax code for software as a
   service for personal use (`txcd_10103000`), which Stripe needs when Managed Payments is on (the default for new
   accounts).
3. In Stripe, at dashboard.stripe.com/test/webhooks (Workbench → Webhooks), add the endpoint
   `https://<deployment>.convex.site/stripe/webhook` with the events `checkout.session.completed`,
   `checkout.session.async_payment_succeeded` and `charge.refunded`. Then
   `npx convex env set STRIPE_WEBHOOK_SECRET whsec_...` with its signing secret.

**What counts.** "Let AI choose" uses 1, and its letter, written at the same time or afterwards from the Cover
letter tab, is included. Every other letter, and every rewrite, uses 1. Reading a job post on its own is free, but
only for people who have bought a pack. A run that fails gives its use back.

**State.** Each person's `billing` row holds their balance (`credits`), what they've bought in all
(`creditsBought`) and their Stripe customer. Each paid checkout is a row in `purchases`, keyed by its Checkout
Session id. A purchase is added when Stripe's webhook reports the checkout paid, and also by the account page on
the way back from checkout (`confirmCheckout`), so a late webhook doesn't hold it up. Both read the checkout fresh
from Stripe and call `addPurchase`, which adds each checkout once, however often it's reported. People can buy as
often as they like; two checkouts paid in two tabs are two packs.

**Refunds.** Refund a payment from Stripe's dashboard; the `charge.refunded` webhook takes back the AI
applications it bought (in proportion for a partial refund), as far as they haven't been used. The account page
lists purchases with Stripe's receipt links.

**Unlimited and goodwill.** `npx convex run billing:setUnlimited '{"userId": "...", "unlimited": true, "note": "why"}'`
gives an account unlimited AI without paying. It also skips the 40-a-day limit. The flag is on the `users` row, so it needs
no purchase; whatever the person bought stays for if it's taken away.
`npx convex run billing:giveCredits '{"userId": "...", "credits": 10}'` adds AI applications without a payment
(a negative number takes some away).

## Data model

Resumes store only what they're for and what they pick; their text comes from the library when
shown, so editing the library changes every resume that uses it (the app warns before saving).
See `convex/schema.ts`.

---

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
