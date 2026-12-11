import type { ReactNode } from "react";

/*
 * Small pictures for the home page, drawn from the same desk, paper and highlighter as the app and
 * the demo at the top. Each one shows what the text next to it says, so they're hidden from screen
 * readers: the text already says it.
 */

const serif = "font-[family-name:var(--font-resume-serif)]";
const plex = "font-[family-name:var(--font-resume-sans)]";

function Sheet({ className = "", children }: { className?: string; children?: ReactNode }) {
  return <div className={`rounded-paper bg-sheet shadow-paper ${className}`}>{children}</div>;
}

/** Grey bars standing in for lines of text too small to read. */
function Bars({ widths, className = "h-[3px] bg-ink/15" }: { widths: number[]; className?: string }) {
  return (
    <>
      {widths.map((w, i) => (
        <span key={i} className={`block rounded-full ${className}`} style={{ width: `${w}%` }} />
      ))}
    </>
  );
}

/* ------------------------------------------------------------ How it works */

/** 1. A resume file dropped onto the library it fills. */
export function StepLibrary() {
  const groups: [string, string[]][] = [
    ["Experience", ["Marketing Coordinator, Larch & Pine", "Events Assistant, Ridgeline Folk Festival", "Barista, Analog Coffee"]],
    ["Projects", ["Bus ridership study", "Darkroom, a quarterly photo zine"]],
  ];
  return (
    <div aria-hidden="true" className="relative h-44 select-none">
      <Sheet className="absolute top-0 right-0 bottom-3 left-12 overflow-hidden py-3 pr-4 pl-14 text-[10.5px] leading-[1.5]">
        <p className="text-[11.5px] font-semibold">Sam&apos;s library</p>
        {groups.map(([name, lines]) => (
          <div key={name} className="mt-1.5">
            <p className="text-[9.5px] font-semibold text-ink-3">{name}</p>
            {lines.map((l) => (
              <p key={l} className="truncate font-medium">{l}</p>
            ))}
          </div>
        ))}
      </Sheet>
      {/* The file, mid-drop */}
      <div className="absolute bottom-0 left-0 w-[5.5rem] -rotate-6">
        <Sheet className="relative aspect-[8.5/11] px-2.5 pt-4 shadow-float">
          <span className="absolute top-0 right-0 size-4 rounded-bl-[3px] bg-desk-2" />
          <span className="block h-[4px] w-1/2 rounded-full bg-ink/40" />
          <span className="mt-2 block space-y-[5px]">
            <Bars widths={[90, 75, 85, 60, 80, 70]} />
          </span>
          <span className="absolute bottom-2 left-2.5 rounded-[3px] bg-pen px-1 text-[8.5px] leading-[1.5] font-bold text-white">PDF</span>
        </Sheet>
      </div>
    </div>
  );
}

/** 2. A job link, and the library lines picked for it. */
export function StepPick() {
  const lines: [string, "ai" | "you" | null][] = [
    ["Built a weekly sales dashboard in Looker Studio", "ai"],
    ["Ran 14 in-store events with over 2,000 guests", null],
    ["Tracked ticket sales and attendance in SQL", "ai"],
    ["Found 3 under-served routes with Python", "you"],
    ["Data: SQL, Python, Looker Studio, Excel", "ai"],
  ];
  return (
    <div aria-hidden="true" className="relative h-44 select-none">
      <Sheet className="absolute top-9 right-0 bottom-3 left-5 overflow-hidden px-4 pt-4 pb-3 text-[10.5px] leading-[1.75]">
        <ul>
          {lines.map(([text, by]) => (
            <li key={text} className="truncate text-ink-2">
              <span className="hl" data-on={!!by} data-by={by === "ai" ? "ai" : undefined}>{text}</span>
            </li>
          ))}
        </ul>
      </Sheet>
      <div className="absolute top-0 right-6 left-0 flex h-9 items-center gap-2 rounded-control border border-pen bg-sheet px-3 text-[11px] shadow-paper">
        <svg viewBox="0 0 16 16" className="size-3.5 shrink-0 text-pen" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
          <path d="M6.5 9.5l3-3M7 4.5l1.2-1.2a2.6 2.6 0 013.6 3.6L10.5 8M9 11.5l-1.2 1.2a2.6 2.6 0 01-3.6-3.6L5.5 8" />
        </svg>
        <span className="truncate text-ink">bowvalleytransit.ca/careers/data-analyst</span>
      </div>
    </div>
  );
}

/** 3. The same resume in each of the three styles. */
export function StepDownload() {
  return (
    <div aria-hidden="true" className="flex h-44 items-end justify-center gap-3 select-none sm:gap-4">
      <MiniPage label="Classic" className="-rotate-3">
        <p className={`${serif} text-center text-[8px] leading-none font-semibold`}>Sam Okafor</p>
        <span className="mx-auto mt-1 block h-[2px] w-3/4 rounded-full bg-ink/20" />
        <MiniSection rule="border-ink/60" widths={[85, 70, 78]} />
        <MiniSection rule="border-ink/60" widths={[80, 66]} />
        <MiniSection rule="border-ink/60" widths={[72]} />
      </MiniPage>
      <MiniPage label="Modern" className="mb-3">
        <p className={`${plex} text-[8.5px] leading-none font-bold`}>Sam Okafor</p>
        <span className="mt-1 block h-[2px] w-2/3 rounded-full bg-ink/20" />
        <MiniSection rule="border-pen/70" widths={[88, 72, 80]} />
        <MiniSection rule="border-pen/70" widths={[76, 62]} />
        <MiniSection rule="border-pen/70" widths={[70]} />
      </MiniPage>
      <MiniPage label="Compact" className="rotate-3">
        <p className={`${plex} text-[7px] leading-none font-bold`}>Sam Okafor</p>
        <span className="mt-[3px] block h-[2px] w-2/3 rounded-full bg-ink/20" />
        <MiniSection tight rule="border-ink/60" widths={[90, 76, 84, 70]} />
        <MiniSection tight rule="border-ink/60" widths={[82, 68, 74]} />
        <MiniSection tight rule="border-ink/60" widths={[78, 64]} />
        <MiniSection tight rule="border-ink/60" widths={[70]} />
      </MiniPage>
    </div>
  );
}

function MiniPage({ label, className = "", children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <div className="flex w-[30%] max-w-[6.5rem] flex-col items-center gap-2">
      <Sheet className={`aspect-[8.5/11] w-full overflow-hidden px-2 py-2.5 ${className}`}>{children}</Sheet>
      <span className="text-xs text-ink-2">{label}</span>
    </div>
  );
}

function MiniSection({ widths, rule, tight }: { widths: number[]; rule: string; tight?: boolean }) {
  return (
    <div className={tight ? "mt-1.5" : "mt-2.5"}>
      <span className={`block w-1/3 border-b ${rule} pb-[2px]`}>
        <span className="block h-[2px] w-2/3 rounded-full bg-ink/45" />
      </span>
      <span className={`mt-1 block ${tight ? "space-y-[2px]" : "space-y-[3px]"}`}>
        <Bars widths={widths} className="h-[2px] bg-ink/15" />
      </span>
    </div>
  );
}

/* ---------------------------------------------------------- Word for word */

/*
 * Sam's library beside the resume it made, with a pink line from each picked line to the same
 * words on the page. On wide screens every row is the same height, so the lines can be drawn
 * from fixed positions; on narrow ones the two sheets stack and the lines are left out.
 */
const ROW = 30; // px, one row on wide screens (xl and up)
const TOP = 20; // px, the sheets' top padding
const GAP = 64; // px, the space the lines cross

const JOB = "Marketing Coordinator, Larch & Pine Outfitters";
const BULLETS = [
  { text: "Grew the email newsletter from 8,000 to 31,000 subscribers", picked: true },
  { text: "Built a weekly sales dashboard for 6 store managers", picked: false },
  { text: "Ran 14 in-store events with over 2,000 guests", picked: true },
  { text: "Managed a $40,000 paid social budget across Meta and TikTok", picked: true },
];
// Library row -> resume row, counting the section label as row 0 on both.
const LINKS: [number, number][] = [[1, 1]];
{
  let onPage = 2;
  BULLETS.forEach((b, i) => b.picked && LINKS.push([i + 2, onPage++]));
}
const rowY = (i: number) => TOP + i * ROW + ROW / 2;
const row = "xl:h-[30px] xl:truncate xl:leading-[30px]";

export function WordForWord() {
  const height = TOP * 2 + ROW * (BULLETS.length + 2);
  return (
    <div aria-hidden="true" className="rounded-panel bg-desk px-4 py-7 select-none sm:px-8 xl:py-9">
      <div className="flex flex-col gap-3 xl:grid xl:grid-cols-[minmax(0,1fr)_64px_minmax(0,1fr)] xl:gap-x-0 xl:gap-y-3">
        <p className="text-sm text-ink-2 xl:col-start-1 xl:row-start-1">Sam&apos;s library</p>
        <Sheet className="px-5 py-5 text-[13px] leading-[1.5] xl:text-[12.5px] xl:col-start-1 xl:row-start-2 xl:py-0" >
          <div className="xl:py-5">
            <p className={`text-xs font-semibold text-ink-3 ${row}`}>Experience</p>
            <p className={`mt-1 font-medium xl:mt-0 ${row}`}>
              <span className="hl" data-on="true" data-by="ai">{JOB}</span>
            </p>
            {BULLETS.map((b) => (
              <p key={b.text} className={`mt-1 pl-4 text-ink-2 xl:mt-0 ${row}`}>
                <span className="hl" data-on={b.picked} data-by={b.picked ? "ai" : undefined}>{b.text}</span>
              </p>
            ))}
          </div>
        </Sheet>

        <svg
          viewBox={`0 0 ${GAP} ${height}`}
          width={GAP}
          height={height}
          className="hidden xl:col-start-2 xl:row-start-2 xl:block"
          fill="none"
        >
          {LINKS.map(([from, to]) => {
            const [a, b] = [rowY(from), rowY(to)];
            return (
              <g key={from} className="text-hl-ai">
                <path d={`M0 ${a}C${GAP / 2} ${a} ${GAP / 2} ${b} ${GAP} ${b}`} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
                <circle cx="1" cy={a} r="3.5" fill="currentColor" />
                <circle cx={GAP - 1} cy={b} r="3.5" fill="currentColor" />
              </g>
            );
          })}
        </svg>

        <p className="mt-5 text-sm text-ink-2 xl:col-start-3 xl:row-start-1 xl:mt-0">Sam&apos;s resume for Cedar Coffee Roasters</p>
        <Sheet className={`${serif} px-5 py-5 text-[13px] leading-[1.5] xl:text-[12.5px] text-[#1d1d1f] xl:col-start-3 xl:row-start-2 xl:py-0`}>
          <div className="xl:py-5">
            <p className={`flex items-end ${row}`}>
              <span className="w-full border-b-[0.5px] border-[#1d1d1f] pb-0.5 text-[0.95em] leading-tight font-bold tracking-[0.06em] uppercase">Experience</span>
            </p>
            <p className={`mt-1 flex justify-between gap-3 font-bold xl:mt-0 xl:overflow-hidden ${row.replace("xl:truncate ", "")}`}>
              <span className="xl:truncate">{JOB}</span>
              <span className="shrink-0 font-normal">2022 – Present</span>
            </p>
            {BULLETS.filter((b) => b.picked).map((b) => (
              <p key={b.text} className={`pl-3 -indent-2 ${row}`}>• {b.text}</p>
            ))}
          </div>
        </Sheet>
      </div>
    </div>
  );
}

/* --------------------------------------------------------- What we keep */

/** What Google sign-in shares with Resume Room, and what stays out of reach. */
export function GoogleShares() {
  const gets = ["Your name", "Your email address", "Your Google account ID"];
  const not = ["Gmail", "Drive", "Anything else in your Google account"];
  return (
    <div aria-hidden="true" className="max-w-[30rem]">
      <p className="text-xs text-ink-3">Continuing with Google</p>
      <Sheet className="mt-2 grid gap-6 px-6 py-5 text-sm sm:grid-cols-2">
        <div>
          <p className="font-semibold">Resume Room gets</p>
          <ul className="mt-3 space-y-2 text-ink-2">
            {gets.map((g) => (
              <li key={g} className="flex items-start gap-2.5">
                <svg viewBox="0 0 16 16" aria-hidden="true" className="mt-[3px] size-3.5 shrink-0 text-pen" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 8.5l3.2 3L13 4.5" />
                </svg>
                {g}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="font-semibold">It can&apos;t see</p>
          <ul className="mt-3 space-y-2 text-ink-3">
            {not.map((n) => (
              <li key={n} className="flex items-start gap-2.5">
                <svg viewBox="0 0 16 16" aria-hidden="true" className="mt-[3px] size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
                {n}
              </li>
            ))}
          </ul>
        </div>
      </Sheet>
    </div>
  );
}
