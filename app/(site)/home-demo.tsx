"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/*
 * One person's library, and the resume it becomes for three quite different jobs. Switching jobs
 * re-highlights the same library and rebuilds the page: the whole idea of Resume Room in one place.
 * Pink is what AI picked, yellow what the person added, as in the app.
 */

type Line = { id: string; text: string; right?: string; sub?: boolean };
type Group = { name: string; lines: Line[] };

const LIBRARY: Group[] = [
  {
    name: "Experience",
    lines: [
      { id: "mkt", text: "Marketing Coordinator, Larch & Pine Outfitters", right: "2022 – Present" },
      { id: "mkt-news", sub: true, text: "Grew the email newsletter from 8,000 to 31,000 subscribers" },
      { id: "mkt-dash", sub: true, text: "Built a weekly sales dashboard in Looker Studio for 6 store managers" },
      { id: "mkt-events", sub: true, text: "Ran 14 in-store events with over 2,000 guests" },
      { id: "mkt-ads", sub: true, text: "Managed a $40,000 paid social budget across Meta and TikTok" },
      { id: "fest", text: "Events Assistant, Ridgeline Folk Festival", right: "2020 – 2022" },
      { id: "fest-vol", sub: true, text: "Scheduled 120 volunteers across 3 stages and 4 days" },
      { id: "fest-vendors", sub: true, text: "Negotiated 18 vendor contracts, 12% under budget" },
      { id: "fest-sql", sub: true, text: "Tracked ticket sales and attendance in SQL for the board" },
      { id: "cafe", text: "Barista, Analog Coffee", right: "2017 – 2020" },
      { id: "cafe-train", sub: true, text: "Trained 9 new staff on espresso and the till" },
    ],
  },
  {
    name: "Projects",
    lines: [
      { id: "bus", text: "Bus ridership study, open data", right: "2023" },
      { id: "bus-routes", sub: true, text: "Found 3 under-served routes with Python and pandas" },
      { id: "zine", text: "Darkroom, a quarterly photo zine", right: "2019 – 2021" },
      { id: "zine-issues", sub: true, text: "Edited and laid out 6 issues of 300 copies each" },
    ],
  },
  {
    name: "Skills",
    lines: [
      { id: "sk-data", text: "Data: SQL, Python, Looker Studio, Excel" },
      { id: "sk-mkt", text: "Marketing: Mailchimp, Meta Ads, Canva, copywriting" },
      { id: "sk-events", text: "Events: vendor contracts, volunteer scheduling, budgets" },
    ],
  },
  {
    name: "Education",
    lines: [{ id: "edu", text: "B.Comm. in Marketing, University of Calgary", right: "2016 – 2020" }],
  },
];

type By = "ai" | "you";
type Job = { role: string; company: string; picks: Record<string, By> };

const JOBS: Job[] = [
  {
    role: "Data analyst",
    company: "Bow Valley Transit",
    picks: {
      mkt: "ai", "mkt-dash": "ai", "mkt-news": "ai",
      fest: "ai", "fest-sql": "ai",
      bus: "you", "bus-routes": "you",
      "sk-data": "ai", edu: "ai",
    },
  },
  {
    role: "Event manager",
    company: "Prairie Lights Festival",
    picks: {
      mkt: "ai", "mkt-events": "ai", "mkt-ads": "ai",
      fest: "ai", "fest-vol": "ai", "fest-vendors": "ai", "fest-sql": "you",
      "sk-events": "ai", edu: "ai",
    },
  },
  {
    role: "Marketing lead",
    company: "Cedar Coffee Roasters",
    picks: {
      mkt: "ai", "mkt-news": "ai", "mkt-ads": "ai", "mkt-events": "ai",
      cafe: "you", "cafe-train": "you",
      zine: "ai", "zine-issues": "ai",
      "sk-mkt": "ai", edu: "ai",
    },
  },
];

export function HomeDemo() {
  const [job, setJob] = useState(0);
  // The strokes draw in once, when the demo comes into view. After the first switch, the
  // highlighter's own transition takes over.
  const [arrived, setArrived] = useState(false);
  const [seen, setSeen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const picks = JOBS[job].picks;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      const t = setTimeout(() => setSeen(true), 0);
      return () => clearTimeout(t);
    }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  let order = 0;
  const stagger = new Map<string, number>();
  for (const g of LIBRARY) for (const l of g.lines) if (picks[l.id]) stagger.set(l.id, order++);

  return (
    <div ref={ref} className={arrived ? "" : "home-intro"} data-seen={seen || undefined}>
      <fieldset>
        <legend className="text-sm text-ink-2">Pick a job to apply for:</legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {JOBS.map((j, i) => (
            <button
              key={j.role}
              type="button"
              aria-pressed={i === job}
              onClick={() => {
                setJob(i);
                setArrived(true);
              }}
              className={`rounded-control border px-3.5 py-2 text-left transition-colors ${
                i === job
                  ? "border-pen bg-sheet shadow-paper"
                  : "border-rule-strong/70 hover:border-ink-3 hover:bg-sheet/60"
              }`}
            >
              <span className={`block text-sm font-semibold ${i === job ? "text-pen" : "text-ink"}`}>{j.role}</span>
              <span className="block text-xs text-ink-2">{j.company}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <div className="mt-6 grid items-start gap-6 md:grid-cols-[minmax(0,34rem)_auto] lg:gap-0">
        {/* The library */}
        <section aria-label="Sam's library" className="relative z-0 rounded-paper bg-sheet px-5 py-5 shadow-paper sm:px-7 sm:py-6">
          <h3 className="font-semibold">Sam&apos;s library</h3>
          {LIBRARY.map((g) => (
            <div key={g.name} className="mt-4">
              <p className="mb-1 text-xs font-semibold text-ink-3">{g.name}</p>
              <ul className="space-y-1 text-sm">
                {g.lines.map((l) => (
                  <li key={l.id} className={l.sub ? "pl-4 text-ink-2" : "font-medium"}>
                    <span
                      className="hl"
                      data-on={!!picks[l.id]}
                      data-by={picks[l.id] === "ai" ? "ai" : undefined}
                      style={{ "--i": stagger.get(l.id) ?? 0 } as CSSProperties}
                    >
                      {l.text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 border-t border-rule pt-3 text-xs text-ink-2">
            <span className="flex items-center gap-1.5">
              <span className="swatch" data-by="ai" /> AI picked for this job
            </span>
            <span className="flex items-center gap-1.5">
              <span className="swatch" /> Sam added
            </span>
          </div>
        </section>

        {/* The page it becomes */}
        <div className="flex justify-center md:block">
          <Resume key={job} job={JOBS[job]} />
        </div>
      </div>
    </div>
  );
}

function Resume({ job }: { job: Job }) {
  const on = (id: string) => !!job.picks[id];
  const sections = LIBRARY.map((g) => ({
    name: g.name,
    lines: g.lines.filter((l) => on(l.id)),
  })).filter((s) => s.lines.length);

  return (
    <article
      aria-label={`Sam's resume for ${job.role} at ${job.company}`}
      className="home-page relative z-10 aspect-[8.5/11] w-[17.5rem] rounded-paper bg-sheet px-5 py-6 font-[family-name:var(--font-resume-serif)] text-[7.2px] leading-[1.45] text-[#1d1d1f] shadow-float sm:w-[19rem] sm:text-[7.8px] md:mt-12 md:-ml-8 md:rotate-[1.5deg] lg:w-[25rem] lg:px-7 lg:py-8 lg:text-[9.8px]"
    >
      <p className="text-center text-[1.95em] leading-none font-semibold">Sam Okafor</p>
      <p className="mt-1.5 text-center text-[#555]">sam.okafor@example.com | 403-555-0142 | linkedin.com/in/samokafor</p>
      {sections.map((s) => (
        <Section key={s.name} title={s.name}>
          {s.lines.map((l) =>
            s.name === "Skills" ? (
              <p key={l.id}>
                <b>{l.text.split(": ")[0]}:</b> {l.text.split(": ")[1]}
              </p>
            ) : l.sub ? (
              <p key={l.id} className="pl-2 -indent-1.5">• {l.text}</p>
            ) : (
              <p key={l.id} className="mt-1 flex justify-between gap-2 font-bold first:mt-0">
                <span>{l.text}</span>
                <span className="shrink-0 font-normal">{l.right}</span>
              </p>
            ),
          )}
        </Section>
      ))}
    </article>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-3">
      <p className="border-b-[0.5px] border-[#1d1d1f] pb-px text-[1.05em] font-bold tracking-[0.06em] uppercase">{title}</p>
      <div className="mt-1 space-y-[1.5px]">{children}</div>
    </div>
  );
}
