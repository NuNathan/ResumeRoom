"use client";

import { useEffect, useState } from "react";

type Line = { text: string; pick?: { order: number; by: "you" | "ai" }; sub?: boolean };

const LIBRARY: { group: string; lines: Line[] }[] = [
  {
    group: "Experience",
    lines: [
      { text: "Senior Frontend Engineer, Fieldnote", pick: { order: 0, by: "you" } },
      { text: "Led a design system for 40 engineers", sub: true, pick: { order: 1, by: "you" } },
      { text: "Ran the frontend interview loop", sub: true },
      { text: "Cut editor load time from 3.1s to 1.2s", sub: true, pick: { order: 2, by: "ai" } },
      { text: "Frontend Engineer, Brightline Health", pick: { order: 3, by: "you" } },
      { text: "Raised test coverage from 22% to 81%", sub: true, pick: { order: 4, by: "ai" } },
      { text: "Web Developer, Cascade Outdoor Co." },
      { text: "Engineering Intern, Oregon Climate Lab" },
    ],
  },
  {
    group: "Projects",
    lines: [
      { text: "Ledgerline, accessible React data table", pick: { order: 5, by: "ai" } },
      { text: "Tidepool, shared grocery lists" },
    ],
  },
  {
    group: "Skills",
    lines: [
      { text: "TypeScript, React, CSS, Playwright", pick: { order: 6, by: "you" } },
      { text: "Go, Python, Vue, D3, Postgres" },
    ],
  },
  {
    group: "Education",
    lines: [
      { text: "B.S. Computer Science, Oregon State", pick: { order: 7, by: "you" } },
    ],
  },
];

const STEPS = 8;

export function AuthDemo() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const t = setTimeout(() => setStep(STEPS), 0);
      return () => clearTimeout(t);
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    for (let i = 1; i <= STEPS; i++) timers.push(setTimeout(() => setStep(i), 700 + i * 480));
    return () => timers.forEach(clearTimeout);
  }, []);

  const on = (l: Line) => !!l.pick && step > l.pick.order;
  const shown = (order: number) => step > order;

  return (
    <aside
      aria-label="How Resume Room works"
      className="relative hidden overflow-hidden bg-desk px-14 py-16 lg:flex lg:flex-col xl:px-20"
    >
      <h2 className="display max-w-[14ch] text-5xl xl:text-7xl">Keep everything. Send the best of it.</h2>
      <p className="mt-6 max-w-[46ch] text-lg text-ink-2">
        Put every job, project and skill you have in one library. For each application, highlight what fits, or let AI
        pick, and download a one-page PDF.
      </p>

      <div className="relative mt-10 flex flex-1 items-start gap-0" aria-hidden="true">
        {/* The library */}
        <div className="w-[21rem] shrink-0 rounded-paper bg-sheet px-6 py-5 shadow-paper">
          {LIBRARY.map((g) => (
            <div key={g.group} className="mt-3 first:mt-0">
              <p className="mb-1 text-xs font-semibold text-ink-3">{g.group}</p>
              <ul className="space-y-[3px] text-sm">
                {g.lines.map((l) => (
                  <li key={l.text} className={l.sub ? "pl-3.5 text-ink-2" : "font-medium"}>
                    <span className="hl" data-on={on(l)} data-by={l.pick?.by}>
                      {l.text}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="mt-4 flex gap-4 border-t border-rule pt-3 text-xs text-ink-2">
            <span className="flex items-center gap-1.5">
              <span className="swatch" /> You picked
            </span>
            <span className="flex items-center gap-1.5">
              <span className="swatch" data-by="ai" /> AI picked
            </span>
          </div>
        </div>

        {/* The page it becomes */}
        <div
          className="-ml-8 mt-16 aspect-[8.5/11] w-[15.5rem] shrink-0 rotate-[1.5deg] rounded-paper bg-sheet px-5 py-5 font-[family-name:var(--font-resume-serif)] text-[6.8px] leading-[1.45] text-[#1d1d1f] shadow-float xl:w-[17rem] xl:text-[7.4px]"
        >
          <p className="text-center text-[13px] font-semibold leading-none xl:text-[14px]">Jordan Reyes</p>
          <p className="mt-1 text-center text-[#555]">jordan.reyes@example.com | Portland, OR | jreyes.dev</p>

          <Section title="Experience" show={shown(0)}>
            <Entry show={shown(0)} left="Senior Frontend Engineer, Fieldnote" right="2022 – Present" />
            <Bullet show={shown(1)}>Led a design system of 64 components used by 40 engineers</Bullet>
            <Bullet show={shown(2)}>Cut median editor load from 3.1s to 1.2s with streaming SSR</Bullet>
            <Entry show={shown(3)} left="Frontend Engineer, Brightline Health" right="2019 – 2022" />
            <Bullet show={shown(4)}>Raised frontend test coverage from 22% to 81%</Bullet>
            <Bullet show={shown(4)}>Built the scheduling flow used for 1.4M appointments a year</Bullet>
          </Section>
          <Section title="Projects" show={shown(5)}>
            <Entry show={shown(5)} left="Ledgerline" right="2023 – Present" />
            <Bullet show={shown(5)}>Accessible headless data table, 2.3k stars on GitHub</Bullet>
            <Bullet show={shown(5)}>40k weekly npm downloads and 31 outside contributors</Bullet>
          </Section>
          <Section title="Skills" show={shown(6)}>
            <p className={fade(shown(6))}>
              <b>Languages:</b> TypeScript, CSS
            </p>
            <p className={fade(shown(6))}>
              <b>Tools:</b> React, Playwright, Storybook
            </p>
          </Section>
          <Section title="Education" show={shown(7)}>
            <Entry show={shown(7)} left="B.S. Computer Science, Oregon State" right="2013 – 2017" />
          </Section>
        </div>
      </div>
    </aside>
  );
}

const fade = (show: boolean) =>
  `transition-[opacity,transform] duration-300 ${show ? "opacity-100 translate-y-0" : "opacity-0 translate-y-0.5"}`;

function Section({ title, show, children }: { title: string; show: boolean; children: React.ReactNode }) {
  return (
    <div className={`mt-2.5 ${fade(show)}`}>
      <p className="border-b-[0.5px] border-[#1d1d1f] pb-px text-[1.05em] font-bold tracking-[0.06em] uppercase">
        {title}
      </p>
      <div className="mt-1 space-y-[1px]">{children}</div>
    </div>
  );
}

function Entry({ left, right, show }: { left: string; right: string; show: boolean }) {
  return (
    <p className={`mt-1 flex justify-between font-bold ${fade(show)}`}>
      <span>{left}</span>
      <span className="font-normal">{right}</span>
    </p>
  );
}

function Bullet({ children, show }: { children: React.ReactNode; show: boolean }) {
  return <p className={`pl-2 -indent-1.5 ${fade(show)}`}>• {children}</p>;
}
