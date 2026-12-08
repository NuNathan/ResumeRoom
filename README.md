# Longlist

Keep everything resume-worthy in one library, then pick the best of it for each job.
Next.js frontend, [Convex](https://convex.dev) backend, [Convex Auth](https://docs.convex.dev/auth/convex-auth/) for sign-in.

## Backend setup

The Convex deployment won't accept a push until these are set (`npx convex env set NAME value`):

| Variable | What it is |
| --- | --- |
| `RESEND_API_KEY` | Resend API key. Sign-up confirmation and password-reset emails go through Resend. |
| `SENDER_EMAIL` | From address. `onboarding@resend.dev` works with no domain setup, but Resend then only delivers to the email on your Resend account. To let anyone sign up, verify a domain in Resend and use an address on it. |
| `SENDER_NAME` | Optional. Defaults to "Longlist". |
| `SITE_URL` | Where the frontend is served. Emailed links point here. Defaults to `http://localhost:3000`. |

Production needs its own values (`npx convex env set --prod ...`), with `SITE_URL` set to the real domain.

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
