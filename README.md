# Resume Room

Keep everything resume-worthy in one library, then pick the best of it for each job.
Next.js frontend, [Convex](https://convex.dev) backend, [Convex Auth](https://docs.convex.dev/auth/convex-auth/) for sign-in.

## Backend setup

The Convex deployment won't accept a push until these are set (`npx convex env set NAME value`):

| Variable | What it is |
| --- | --- |
| `RESEND_API_KEY` | Resend API key. Sign-up confirmation and password-reset emails go through Resend. |
| `SENDER_EMAIL` | From address. `onboarding@resend.dev` works with no domain setup, but Resend then only delivers to the email on your Resend account. To let anyone sign up, verify a domain in Resend and use an address on it. |
| `SENDER_NAME` | Optional. Defaults to "Resume Room". |
| `SITE_URL` | Where the frontend is served. Emailed links point here. Defaults to `http://localhost:3000`. |
| `GEMINI_API_KEY` | Optional. A Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey). Turns on reading job links and researching companies. |
| `ANTHROPIC_API_KEY` | Optional. A Claude API key from [platform.claude.com](https://platform.claude.com). Turns on AI picks and AI cover letters. Without it, "Let AI choose" falls back to keyword matching in the browser, and the cover letter offers only the template. |

Production needs its own values (`npx convex env set --prod ...`), with `SITE_URL` set to the real domain.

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
- **Run log.** Every run gets a row in `aiRunLogs` (task, plan, the job as it was, status, time taken, and totals),
  and every model call one in `aiCallLogs` (agent, model asked for and model that answered, tokens in and out,
  thinking, cache reads and writes, Gemini searches and pages read, time to first token, time taken, and an
  estimated cost). Look in the dashboard's Data tab, or run `npx convex run aiLog:recent '{"limit": 5}'` (also
  takes `userId` or `resumeId`). Costs are estimates from the list prices in `convex/aiCost.ts`. What a run found
  isn't copied: it stays on the resume its `resumeId` points to.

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
