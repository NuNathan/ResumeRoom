import type { AppState, Bullet, Item, Profile, Resume } from "./types";

const T0 = Date.UTC(2026, 10, 2);
let n = 0;
const id = (p: string) => `${p}_${(++n).toString(36).padStart(3, "0")}`;
const b = (...texts: string[]): Bullet[] => texts.map((text) => ({ id: id("b"), text }));
const at = () => T0 + n * 1000;

export const SAMPLE_PROFILE: Profile = {
  name: "Jordan Reyes",
  headline: "Frontend engineer",
  email: "jordan.reyes@example.com",
  phone: "(503) 555-0148",
  addresses: [
    { id: "a_pdx", label: "Home", text: "Portland, OR" },
    { id: "a_sea", label: "Moving to Seattle", text: "Seattle, WA" },
  ],
  defaultAddressId: "a_pdx",
};

export function sampleItems(): Item[] {
  n = 0;
  return [
    {
      kind: "summary",
      id: id("i"),
      createdAt: at(),
      tags: ["frontend", "product"],
      label: "Product-minded frontend",
      text: "Frontend engineer with seven years of shipping product UI in React and TypeScript. I care about fast interfaces, accessible components, and working closely with design to get the details right.",
    },
    {
      kind: "summary",
      id: id("i"),
      createdAt: at(),
      tags: ["design systems", "platform"],
      label: "Design systems",
      text: "Engineer who builds the components other teams build with. Led a design system used by 40 engineers across four products, with a focus on accessibility, theming and documentation people actually read.",
    },
    {
      kind: "summary",
      id: id("i"),
      createdAt: at(),
      tags: ["leadership"],
      label: "Team lead",
      text: "Frontend lead who has grown two teams from three to eight people. I set technical direction, run hiring loops, and still ship code every week.",
    },

    {
      kind: "experience",
      id: id("i"),
      createdAt: at(),
      tags: ["react", "typescript", "design systems", "accessibility", "leadership"],
      role: "Senior Frontend Engineer",
      org: "Fieldnote",
      location: "Remote",
      start: "2022-03",
      end: null,
      bullets: b(
        "Lead a design system of 64 React components used by 40 engineers across four product teams",
        "Cut median page load on the editor from 3.1s to 1.2s by moving to streaming server rendering and splitting the bundle",
        "Brought the core app to WCAG 2.2 AA; ran the audit, fixed 212 issues, and added axe checks to CI",
        "Designed the theming API that let sales ship white-labeled workspaces without engineering help",
        "Mentor three engineers; two have since been promoted",
        "Run the frontend interview loop and rewrote the take-home to take under two hours",
      ),
    },
    {
      kind: "experience",
      id: id("i"),
      createdAt: at(),
      tags: ["react", "typescript", "graphql", "testing", "performance"],
      role: "Frontend Engineer",
      org: "Brightline Health",
      location: "Portland, OR",
      start: "2019-06",
      end: "2022-02",
      bullets: b(
        "Built the patient scheduling flow in React and GraphQL, used for 1.4M appointments a year",
        "Replaced a jQuery admin with a typed React app, removing 38k lines of legacy code",
        "Raised frontend test coverage from 22% to 81% with Testing Library and Playwright",
        "Added real-user performance monitoring and fixed the three slowest screens, each by more than half",
        "Paired with clinicians to redesign intake forms; completion rose 17%",
      ),
    },
    {
      kind: "experience",
      id: id("i"),
      createdAt: at(),
      tags: ["javascript", "vue", "css", "e-commerce"],
      role: "Web Developer",
      org: "Cascade Outdoor Co.",
      location: "Bend, OR",
      start: "2017-07",
      end: "2019-05",
      bullets: b(
        "Rebuilt the storefront product pages in Vue; mobile conversion rose 12%",
        "Wrote the shared CSS architecture and style guide for three marketing sites",
        "Built a size-finder quiz that cut apparel returns by 9%",
        "Automated image resizing for 6,000 product photos with a Node pipeline",
      ),
    },
    {
      kind: "experience",
      id: id("i"),
      createdAt: at(),
      tags: ["python", "data", "internship"],
      role: "Software Engineering Intern",
      org: "Oregon Climate Lab",
      location: "Corvallis, OR",
      start: "2016-06",
      end: "2016-09",
      bullets: b(
        "Built a D3 dashboard for daily snowpack readings from 140 stations",
        "Wrote Python scripts to clean and load 20 years of sensor data into Postgres",
      ),
    },

    {
      kind: "project",
      id: id("i"),
      createdAt: at(),
      tags: ["react", "typescript", "open source", "accessibility"],
      name: "Ledgerline",
      subtitle: "Open-source accessible data table for React",
      url: "https://github.com/jreyes/ledgerline",
      start: "2023-01",
      end: null,
      bullets: b(
        "Headless table with keyboard navigation, virtualization and screen reader support",
        "2.3k GitHub stars and 40k weekly npm downloads; 31 outside contributors",
      ),
    },
    {
      kind: "project",
      id: id("i"),
      createdAt: at(),
      tags: ["next.js", "typescript", "postgres", "side project"],
      name: "Tidepool",
      subtitle: "Shared grocery lists for households",
      url: "https://tidepool.app",
      start: "2021-04",
      end: "2022-10",
      bullets: b(
        "Built in Next.js and Postgres with real-time sync across devices",
        "Grew to 3,800 weekly active households with no paid marketing",
      ),
    },
    {
      kind: "project",
      id: id("i"),
      createdAt: at(),
      tags: ["webgl", "javascript", "creative coding"],
      name: "Snowline",
      subtitle: "Interactive map of Cascade snowpack",
      url: "https://snowline.jreyes.dev",
      start: "2020-11",
      end: "2021-01",
      bullets: b("WebGL map of 140 sensor stations with 20 years of history, featured by the Oregonian"),
    },
    {
      kind: "project",
      id: id("i"),
      createdAt: at(),
      tags: ["css", "design systems", "talk"],
      name: "Fluid type scale generator",
      subtitle: "Small tool for clamp()-based type scales",
      url: "https://type.jreyes.dev",
      start: "2022-08",
      end: "2022-08",
      bullets: b("Used by around 9k designers a month; linked from the Smashing Magazine newsletter"),
    },
    {
      kind: "project",
      id: id("i"),
      createdAt: at(),
      tags: ["go", "cli", "developer tools"],
      name: "shipnote",
      subtitle: "CLI that writes release notes from commits",
      url: "https://github.com/jreyes/shipnote",
      start: "2024-02",
      end: "2024-03",
      bullets: b("Go CLI that groups commits by label and drafts release notes in Markdown"),
    },

    ...skills(),

    {
      kind: "education",
      id: id("i"),
      createdAt: at(),
      tags: ["computer science"],
      school: "Oregon State University",
      degree: "B.S. Computer Science",
      location: "Corvallis, OR",
      start: "2013-09",
      end: "2017-06",
      bullets: b("Minor in Graphic Design", "Teaching assistant for Intro to Web Development"),
    },
    {
      kind: "education",
      id: id("i"),
      createdAt: at(),
      tags: ["accessibility"],
      school: "Deque University",
      degree: "Web Accessibility Specialist course",
      start: "2023-02",
      end: "2023-05",
      bullets: b(),
    },

    {
      kind: "certification",
      id: id("i"),
      createdAt: at(),
      tags: ["accessibility"],
      name: "Certified Professional in Web Accessibility (CPWA)",
      issuer: "IAAP",
      date: "2023-08",
    },
    {
      kind: "certification",
      id: id("i"),
      createdAt: at(),
      tags: ["aws", "cloud"],
      name: "AWS Certified Cloud Practitioner",
      issuer: "Amazon Web Services",
      date: "2021-03",
    },

    {
      kind: "achievement",
      id: id("i"),
      createdAt: at(),
      tags: ["talk", "design systems"],
      title: "Speaker, “Components that don’t fight you”",
      issuer: "CascadiaJS",
      date: "2024-06",
      detail: "Talk on API design for design-system components",
    },
    {
      kind: "achievement",
      id: id("i"),
      createdAt: at(),
      tags: ["writing", "performance"],
      title: "“Streaming the editor” on the Fieldnote engineering blog",
      issuer: "Fieldnote",
      date: "2023-04",
      detail: "Most-read post of the year on the engineering blog",
    },
    {
      kind: "achievement",
      id: id("i"),
      createdAt: at(),
      tags: ["hackathon"],
      title: "First place, Civic Hack PDX",
      date: "2018-10",
      detail: "Transit delay notifier built in 36 hours",
    },

    {
      kind: "volunteering",
      id: id("i"),
      createdAt: at(),
      tags: ["mentoring", "teaching"],
      role: "Mentor",
      org: "Code Oregon",
      location: "Portland, OR",
      start: "2020-01",
      end: null,
      bullets: b("Mentor career changers through a 16-week web development program; 14 mentees hired"),
    },

    {
      kind: "link",
      id: id("i"),
      createdAt: at(),
      tags: [],
      label: "Portfolio",
      url: "https://jreyes.dev",
    },
    {
      kind: "link",
      id: id("i"),
      createdAt: at(),
      tags: [],
      label: "GitHub",
      url: "https://github.com/jreyes",
    },
    {
      kind: "link",
      id: id("i"),
      createdAt: at(),
      tags: [],
      label: "LinkedIn",
      url: "https://linkedin.com/in/jordanreyes",
    },
  ];
}

function skills(): Item[] {
  const groups: Record<string, string[]> = {
    Languages: ["TypeScript", "JavaScript", "HTML", "CSS", "Python", "Go", "SQL"],
    Frameworks: ["React", "Next.js", "Vue", "Node.js", "GraphQL", "Tailwind CSS"],
    Tools: ["Playwright", "Testing Library", "Storybook", "Figma", "Vite", "Postgres", "AWS", "WebGL", "D3"],
    Practices: [
      "Accessibility",
      "Design systems",
      "Performance",
      "Server rendering",
      "Mentoring",
      "Technical interviewing",
    ],
  };
  return Object.entries(groups).flatMap(([group, names]) =>
    names.map((name) => ({
      kind: "skill" as const,
      id: id("i"),
      createdAt: at(),
      tags: [name.toLowerCase()],
      name,
      group,
    })),
  );
}

export const SAMPLE_POSTING = `Linear is hiring a Senior Frontend Engineer to work on our design system and core app.

You will:
- Build and maintain React components used across the product
- Push performance: we care about every millisecond of interaction latency
- Raise the bar on accessibility and keyboard support
- Work closely with designers in Figma

You have:
- 5+ years building production web apps in TypeScript and React
- Experience with design systems and component API design
- Strong CSS skills
- Experience testing UI with Playwright or similar`;

function sampleResumes(items: Item[]): Resume[] {
  const find = (pred: (i: Item) => boolean) => items.find(pred)!.id;
  const picks: Resume["picks"] = {};
  const you = (iid: string, bullets?: number[]) => {
    const item = items.find((i) => i.id === iid)!;
    picks[iid] = {
      by: "you",
      bullets: bullets && "bullets" in item ? bullets.map((n) => item.bullets[n].id) : undefined,
    };
  };
  you(find((i) => i.kind === "summary" && i.label === "Design systems"));
  for (const i of items) {
    if (i.kind === "experience" && i.org === "Fieldnote") you(i.id, [0, 1, 2, 3]);
    if (i.kind === "experience" && i.org === "Brightline Health") you(i.id, [0, 2, 3]);
    if (i.kind === "experience" && i.org === "Cascade Outdoor Co.") you(i.id, [0, 1]);
    if (i.kind === "link" && i.label !== "LinkedIn") you(i.id);
    if (i.kind === "education" && i.school.startsWith("Oregon")) you(i.id, []);
    if (i.kind === "project" && (i.name === "Ledgerline" || i.name === "Fluid type scale generator")) you(i.id);
    if (i.kind === "skill" && ["Languages", "Frameworks"].includes(i.group) && !["Go", "Python", "Vue"].includes(i.name))
      you(i.id);
    if (i.kind === "skill" && ["Accessibility", "Design systems", "Storybook", "Playwright", "Figma"].includes(i.name))
      you(i.id);
    if (i.kind === "certification" && i.issuer === "IAAP") you(i.id);
  }
  return [
    {
      id: "r_linear",
      title: "Linear, design systems",
      target: { role: "Senior Frontend Engineer", company: "Linear", posting: SAMPLE_POSTING },
      picks,
      template: "classic",
      paper: "letter",
      createdAt: T0 - 86400_000 * 3,
      updatedAt: T0 - 86400_000 * 2,
    },
    {
      id: "r_general",
      title: "General frontend",
      target: { role: "Frontend Engineer", company: "", posting: "" },
      picks: Object.fromEntries(
        items
          .filter((i) => ["experience", "education", "link"].includes(i.kind) || (i.kind === "skill" && i.group !== "Practices"))
          .map((i) => [i.id, { by: "you" as const }]),
      ),
      template: "modern",
      paper: "letter",
      createdAt: T0 - 86400_000 * 40,
      updatedAt: T0 - 86400_000 * 21,
    },
  ];
}

export function sampleState(session: AppState["session"]): AppState {
  const items = sampleItems();
  return {
    version: 1,
    session,
    profile: { ...SAMPLE_PROFILE, addresses: SAMPLE_PROFILE.addresses.map((a) => ({ ...a })) },
    items,
    resumes: sampleResumes(items),
    defaultResumeId: "r_general",
  };
}

export function emptyState(session: NonNullable<AppState["session"]>): AppState {
  return {
    version: 1,
    session,
    profile: { name: session.name, headline: "", email: session.email, phone: "", addresses: [] },
    items: [],
    resumes: [],
  };
}

/** What the mock resume import "finds". Some overlap with the sample library on purpose. */
export function extractedFromUpload(): Item[] {
  const now = Date.now();
  let k = 0;
  const xid = () => `i_imp${now.toString(36)}${k++}`;
  const xb = (...t: string[]) => t.map((text) => ({ id: xid(), text }));
  return [
    {
      kind: "experience",
      id: xid(),
      createdAt: now,
      tags: ["react", "typescript"],
      role: "Senior Frontend Engineer",
      org: "Fieldnote",
      location: "Remote",
      start: "2022-03",
      end: null,
      bullets: xb("Lead a design system of 64 React components used by 40 engineers across four product teams"),
    },
    {
      kind: "experience",
      id: xid(),
      createdAt: now,
      tags: ["contract", "react"],
      role: "Contract Frontend Developer",
      org: "Northwind Studio",
      location: "Remote",
      start: "2019-01",
      end: "2019-05",
      bullets: xb(
        "Built marketing sites for four clients in React and Contentful",
        "Set up visual regression tests with Chromatic",
      ),
    },
    {
      kind: "project",
      id: xid(),
      createdAt: now,
      tags: ["react native", "mobile"],
      name: "Trailhead",
      subtitle: "Offline trail maps for iOS and Android",
      url: "https://github.com/jreyes/trailhead",
      start: "2018-05",
      end: "2018-09",
      bullets: xb("React Native app with offline vector tiles; 4.7 stars from 900 ratings"),
    },
    {
      kind: "skill",
      id: xid(),
      createdAt: now,
      tags: ["react native"],
      name: "React Native",
      group: "Frameworks",
    },
    { kind: "skill", id: xid(), createdAt: now, tags: ["contentful"], name: "Contentful", group: "Tools" },
    { kind: "skill", id: xid(), createdAt: now, tags: ["typescript"], name: "TypeScript", group: "Languages" },
    { kind: "skill", id: xid(), createdAt: now, tags: ["chromatic"], name: "Chromatic", group: "Tools" },
    {
      kind: "achievement",
      id: xid(),
      createdAt: now,
      tags: ["writing"],
      title: "“Forms people finish” in A List Apart",
      date: "2021-09",
      detail: "Article on intake form design in healthcare",
    },
    {
      kind: "link",
      id: xid(),
      createdAt: now,
      tags: [],
      label: "Dribbble",
      url: "https://dribbble.com/jreyes",
    },
  ];
}
