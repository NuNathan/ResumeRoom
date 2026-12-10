import type { Bullet, Item, ItemKind, ItemOf } from "../types";
import { addWorkMode, workMode } from "../format";

/*
 * Turns the text of a resume into library items, with rules rather than a model.
 *
 *   1. Find section headings ("Experience", "Skills", ...) by name and by look.
 *   2. Inside each section, split entries at date ranges and bullet points.
 *   3. Split each entry's title line into its parts (role, company, place, dates).
 *
 * Input is lines of text. Extraction from PDF and Word files (./extract.ts) adds what it
 * knows about each line's look, which makes headings and wrapped bullets easier to spot.
 * Pasted text works too, with less to go on.
 */

export type Line = {
  text: string;
  /** Font size relative to the body text: 1 is body size. */
  size?: number;
  bold?: boolean;
  /** Left edge in points from the column's left edge, when known (PDF). */
  x?: number;
  /** A blank line or a larger gap came before this one. */
  gapBefore?: boolean;
};

export type Contact = { name?: string; headline?: string; email?: string; phone?: string; location?: string };

export type Parsed = { items: Item[]; contact: Contact };

type Section = ItemKind | "contact" | "ignore";

/* ---------------------------------------------------------------- headings */

const HEADINGS: [Section, string[]][] = [
  [
    "experience",
    [
      "experience",
      "work experience",
      "professional experience",
      "relevant experience",
      "employment",
      "employment history",
      "work history",
      "career history",
      "professional background",
      "career",
      "experience highlights",
      "industry experience",
      "technical experience",
    ],
  ],
  ["education", ["education", "academic background", "education and training", "academics", "education & training", "training"]],
  [
    "skill",
    [
      "skills",
      "technical skills",
      "core skills",
      "key skills",
      "core competencies",
      "competencies",
      "technologies",
      "tools",
      "skills and tools",
      "skills & tools",
      "tools and technologies",
      "tools & technologies",
      "areas of expertise",
      "expertise",
      "tech stack",
      "technical proficiencies",
      "proficiencies",
      "skills and interests",
      "skills & interests",
      "languages",
      "programming languages",
    ],
  ],
  [
    "project",
    ["projects", "personal projects", "side projects", "selected projects", "open source", "key projects", "academic projects", "project experience", "portfolio"],
  ],
  [
    "certification",
    ["certifications", "certificates", "certification", "licenses", "licenses and certifications", "licenses & certifications", "certifications and licenses", "certifications & licenses", "courses", "coursework", "professional development"],
  ],
  [
    "achievement",
    [
      "awards",
      "honors",
      "honors and awards",
      "honors & awards",
      "awards and honors",
      "awards & honors",
      "achievements",
      "accomplishments",
      "awards and publications",
      "awards & publications",
      "publications",
      "talks",
      "speaking",
      "presentations",
      "awards and recognition",
      "awards & recognition",
      "recognition",
    ],
  ],
  [
    "volunteering",
    ["volunteer", "volunteering", "volunteer experience", "volunteer work", "community", "community involvement", "community service", "leadership and volunteering", "leadership & volunteering", "leadership", "activities", "extracurricular activities"],
  ],
  ["summary", ["summary", "profile", "professional summary", "career summary", "about", "about me", "objective", "career objective", "overview", "professional profile", "personal statement", "summary of qualifications", "qualifications"]],
  ["link", ["links", "online", "profiles", "online profiles", "social", "web"]],
  ["contact", ["contact", "contact information", "contact info", "contact details", "personal details", "personal information"]],
  ["ignore", ["references", "interests", "hobbies", "hobbies and interests", "hobbies & interests", "additional information", "other", "personal", "references available upon request"]],
];

const HEADING_LOOKUP = new Map<string, Section>(HEADINGS.flatMap(([s, names]) => names.map((n) => [n, s] as const)));

/** "W O R K  E X P E R I E N C E" -> "WORK EXPERIENCE". */
function unspace(text: string): string {
  if (!/^(?:\S ){3,}\S(?: {2,}(?:\S ){1,}\S)*$/.test(text)) return text;
  return text
    .split(/ {2,}/)
    .map((w) => w.replace(/ /g, ""))
    .join(" ");
}

function headingKey(text: string): string {
  return unspace(text.trim())
    .toLowerCase()
    .replace(/[:：.\-–—_*#|]+$/g, "")
    .replace(/^[\s#*•·|]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Headings we don't know by name ("Selected Work Experience"), by the words in them. */
const KEYWORDS: [Section, RegExp][] = [
  ["volunteering", /\bvolunteer/],
  ["project", /\bprojects?\b|\bportfolio\b/],
  ["certification", /\bcertific|\blicen[sc]es?\b/],
  ["achievement", /\bawards?\b|\bhonou?rs?\b|\bachievements?\b|\bpublications?\b/],
  ["education", /\beducation\b|\bacademic/],
  ["skill", /\bskills?\b|\btechnologies\b|\btools\b|\bcompetenc/],
  ["experience", /\bexperience\b|\bemployment\b|\bwork\b|\bcareer\b/],
  ["summary", /\bsummary\b|\bprofile\b|\babout me\b/],
];
const sectionByKeyword = (key: string) => KEYWORDS.find(([, re]) => re.test(key))?.[0] ?? null;

const CAPITALS = /^[^a-z]*[A-Z][^a-z]*$/;

/**
 * Set apart from body text. With styling: bigger, or bold and in capitals or on its own.
 * Plain text: in capitals, or ending in a colon. ("Experience Designer" is a job title.)
 */
const looksLoud = (line: Line, styled: boolean) =>
  styled
    ? (line.size ?? 1) > 1.12 || (!!line.bold && CAPITALS.test(line.text)) || (!!line.bold && !!line.gapBefore && line.text.length < 40)
    : CAPITALS.test(line.text) || /:\s*$/.test(line.text);

/** A heading we don't recognise ("Highlights"), in a document with styling to judge by. */
const unknownHeading = (line: Line) =>
  (line.size ?? 1) > 1.12 && !!line.gapBefore && line.text.length <= 40 && !/\d/.test(line.text) && !BULLET.test(line.text);

function sectionOf(line: Line, bodySizeKnown: boolean): Section | null {
  const key = headingKey(line.text);
  if (!key || key.length > 40 || key.split(" ").length > 5) return null;
  const known = HEADING_LOOKUP.get(key) ?? (looksLoud(line, bodySizeKnown) ? sectionByKeyword(key) : null);
  if (!known) return null;
  // A line that is only a heading word: accept when it looks like a heading, or when we
  // have no styling to go on (plain text). "Leadership" or "Training" in plain body text
  // would be a sentence, not a short standalone line, so this stays safe.
  const looksLikeHeading =
    line.bold || (line.size ?? 1) > 1.08 || /^[^a-z]+$/.test(unspace(line.text)) || /:\s*$/.test(line.text);
  return looksLikeHeading || !bodySizeKnown ? known : null;
}

/* ---------------------------------------------------------------- dates */

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12,
};
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|spring|summer|fall|autumn|winter)\.?`;
const YEAR = String.raw`(?:19[5-9]\d|20\d\d)`;
const DATE = String.raw`(?:${MONTH},?\s*(?:${YEAR}|'\d\d)|(?:0?[1-9]|1[0-2])\s*[/.]\s*${YEAR}|${YEAR}\s*[/.-]\s*(?:0[1-9]|1[0-2])(?!\d)|${YEAR})`;
const NOW = String.raw`(?:present|current|currently|now|today|ongoing|to date|date)`;
const RANGE = new RegExp(String.raw`(${DATE})\s*(?:-|–|—|−|~|to|until|through|thru)\s*(${DATE}|${NOW})`, "i");
const SINGLE = new RegExp(String.raw`(?<![\d/.])(${DATE})(?![\d/]|[.,]\d)`, "gi");
const EXPECTED = new RegExp(String.raw`\b(?:expected|anticipated|exp\.?)\s*(${DATE})`, "i");

/** "Mar 2021" -> "2021-03"; "2019" -> "2019". */
export function toMonth(raw: string): string | undefined {
  const s = raw.toLowerCase().replace(/\./g, "").trim();
  let m = s.match(/^([a-z]+),?\s*(\d{4}|'\d\d)$/);
  if (m) {
    const month = MONTHS[m[1].slice(0, m[1].startsWith("sept") ? 4 : 3)] ?? MONTHS[m[1]];
    const year = m[2].startsWith("'") ? `20${m[2].slice(1)}` : m[2];
    return month ? `${year}-${String(month).padStart(2, "0")}` : year;
  }
  m = s.match(/^(\d{1,2})\s*\/\s*(\d{4})$/) ?? s.match(/^(\d{1,2})\s*\.\s*(\d{4})$/);
  if (m) return `${m[2]}-${m[1].padStart(2, "0")}`;
  m = s.match(/^(\d{4})\s*[/.-]\s*(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}`;
  m = s.match(/^(\d{4})$/);
  return m ? m[1] : undefined;
}

type Dates = { start?: string; end?: string | null; matched: string[] };

/** The date range (or single date) in a line, and the text that matched. */
export function findDates(text: string): Dates | null {
  const r = text.match(RANGE);
  if (r) {
    const end = new RegExp(`^${NOW}$`, "i").test(r[2].trim()) ? null : toMonth(r[2]);
    return { start: toMonth(r[1]), end, matched: [r[0]] };
  }
  const expected = text.match(EXPECTED);
  if (expected) return { end: toMonth(expected[1]), matched: [expected[0]] };
  const singles = [...text.matchAll(SINGLE)];
  if (singles.length) {
    const last = singles[singles.length - 1];
    return { end: toMonth(last[1]), matched: singles.map((m) => m[0]) };
  }
  return null;
}

/* ---------------------------------------------------------------- contact */

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]?\d{3,4}[\s.-]?\d{3,4}(?!\d)/;
const URL_RE =
  /\b(?:https?:\/\/)?(?:www\.)?(?:[a-z0-9-]+\.)+(?:com|dev|io|me|net|org|co|app|ai|design|site|page|xyz|tech|blog|codes|us|uk|ca|de)(?:\/[^\s|,;)]*)?/gi;
const US_STATES =
  "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC|ON|QC|BC|AB|MB|NS|NB|SK";
const COUNTRIES =
  "USA|US|United States|Canada|UK|United Kingdom|England|Scotland|Ireland|Germany|France|Spain|Portugal|Italy|Netherlands|Belgium|Sweden|Norway|Denmark|Finland|Poland|Switzerland|Austria|India|Australia|New Zealand|Singapore|Japan|Brazil|Mexico|Argentina|Nigeria|Kenya|South Africa|Philippines|Israel";
const CITY = String.raw`[A-Z][A-Za-zÀ-ÿ.'’-]+(?:\s[A-Z][A-Za-zÀ-ÿ.'’-]+){0,3}`;
const LOCATION = new RegExp(
  String.raw`^(?:${CITY},\s*(?:${US_STATES}|${COUNTRIES})(?:\s+\d{5}(?:-\d{4})?)?(?:,\s*(?:${COUNTRIES}))?|Remote|Hybrid|On-?site|Remote\s*\(.*\))$`,
);
/** A bare place name, accepted only where a place is expected (after the company). */
const BARE_CITY = new RegExp(String.raw`^${CITY}$`);
const TRAILING_LOCATION = new RegExp(String.raw`(?:,|\s[-–—|]|\s)\s*(${CITY},\s*(?:${US_STATES}|${COUNTRIES})|Remote|Hybrid)\s*$`);

export function isLocation(text: string): boolean {
  return LOCATION.test(text.trim()) || workMode(text) !== null;
}

/** "Acme Corp - remote": how the job is worked, written after the company. */
const TRAILING_MODE = /(?:,|\s[-–—|])\s*((?:fully\s+)?(?:remote|hybrid|on-?site))\s*$/i;

function urlsIn(text: string): string[] {
  const withoutEmails = text.replace(new RegExp(EMAIL.source, "g"), " ");
  return [...withoutEmails.matchAll(URL_RE)].map((m) => m[0].replace(/[.)]+$/, ""));
}

function linkLabel(url: string): string {
  const host = url.replace(/^https?:\/\//, "").replace(/^www\./, "").toLowerCase();
  if (host.startsWith("linkedin.")) return "LinkedIn";
  if (host.startsWith("github.")) return "GitHub";
  if (host.startsWith("gitlab.")) return "GitLab";
  if (host.startsWith("behance.")) return "Behance";
  if (host.startsWith("dribbble.")) return "Dribbble";
  if (host.startsWith("medium.")) return "Medium";
  if (host.startsWith("x.com") || host.startsWith("twitter.")) return "X";
  if (host.startsWith("stackoverflow.")) return "Stack Overflow";
  return "Website";
}

const withScheme = (url: string) => (/^https?:\/\//i.test(url) ? url : `https://${url}`);

/* ---------------------------------------------------------------- splitting titles */

/** Splits a title line on the separators people put between role, company, place and dates. */
function segments(text: string): string[] {
  return text
    .split(/\s+[|·•‧◦▪]\s+|\s+[–—]\s+|\s+-\s+|\t+|\s{3,}| \| |\|/)
    .map((s) => s.trim().replace(/^[,;:]\s*|[,;:]\s*$/g, ""))
    .filter(Boolean);
}

const ROLE_WORDS =
  /\b(engineer|engineering|developer|programmer|manager|designer|design|intern|internship|analyst|lead|director|consultant|specialist|coordinator|assistant|associate|scientist|architect|administrator|officer|head|founder|co-?founder|owner|technician|teacher|tutor|instructor|professor|nurse|vp|vice president|president|researcher|research|writer|editor|representative|agent|sales|marketing|recruiter|accountant|attorney|counsel|chef|cook|server|barista|cashier|clerk|supervisor|staff|principal|senior|sr\.?|junior|jr\.?|fellow|volunteer|mentor|organizer|member|chair|captain|advisor|strategist|producer|artist|operator|driver|therapist|associate|trainee|apprentice|contractor|freelance|freelancer|cto|ceo|coo|cfo|pm|sde|swe|qa|devops|sre)\b/i;
const ORG_WORDS =
  /\b(inc|llc|ltd|limited|corp|corporation|co|company|gmbh|plc|group|labs?|studio|studios|technologies|technology|systems|solutions|software|partners|agency|bank|hospital|clinic|health|foundation|institute|university|college|school|academy|association|society|club|council|department|government|city of|county|state of|nonprofit|non-profit|church|center|centre|team)\b\.?/i;
const DEGREE_WORDS =
  /\b(b\.?\s?s\.?|b\.?\s?a\.?|b\.?\s?sc\.?|b\.?\s?eng\.?|b\.?\s?f\.?\s?a\.?|m\.?\s?s\.?|m\.?\s?a\.?|m\.?\s?sc\.?|m\.?\s?eng\.?|mba|m\.?\s?b\.?\s?a\.?|ph\.?\s?d\.?|j\.?\s?d\.?|m\.?\s?d\.?|bachelor'?s?|master'?s?|doctor(?:ate)?|associate'?s?|diploma|certificate|degree|minor|major|a\.?\s?a\.?|a\.?\s?s\.?|ged|high school diploma|bootcamp|nanodegree)\b|\bin\s+[A-Z]/i;
const SCHOOL_WORDS = /\b(university|college|school|institute|academy|polytechnic|conservatory|bootcamp|seminary)\b|\bU\.?\s?of\b/i;

/** Picks which of two parts is the role. Returns [role, org]. */
function roleAndOrg(a: string, b: string, roleRe: RegExp, orgRe: RegExp): [string, string] {
  const score = (s: string) => (roleRe.test(s) ? 2 : 0) - (orgRe.test(s) ? 2 : 0);
  return score(b) > score(a) ? [b, a] : [a, b];
}

/** LinkedIn adds how long each job lasted: "· 4 yrs 11 mos". */
const DURATION = /^[·•\s]*(?:(?:less than )?\d+\+?\s*(?:yrs?|years?|mos?|months?)\.?\s*)+$/i;

type Head = { parts: string[]; dates: Dates | null; location?: string; url?: string };

/** Pulls dates, a place and a link out of an entry's title lines; returns what's left as parts. */
function parseHead(lines: string[]): Head {
  let dates: Dates | null = null;
  let location: string | undefined;
  // How the job is worked, kept apart so it goes after the place: "Toronto, ON · Remote".
  let mode: string | undefined;
  let url: string | undefined;
  const parts: string[] = [];
  for (const line of lines) {
    let text = line;
    if (!dates) {
      const d = findDates(text);
      if (d) {
        dates = d;
        for (const m of d.matched) text = text.replace(m, " | ");
        // "(2019 – 2021)" leaves empty brackets behind.
        text = text.replace(/[([]\s*\|[\s|,;]*[)\]]/g, " | ");
      }
    }
    const urls = urlsIn(text);
    if (urls.length && !url) url = urls[0];
    for (const u of urls) text = text.replace(u, " | ");
    text = text.replace(/[([]\s*\|[\s|,;]*[)\]]/g, " | ");
    for (let seg of segments(text)) {
      seg = unwrap(seg);
      if (!seg || /^[-–—|,]+$/.test(seg) || DURATION.test(seg)) continue;
      const worked = workMode(seg);
      if (worked) {
        mode ??= worked;
        continue;
      }
      const trailingMode = seg.match(TRAILING_MODE);
      if (trailingMode && trailingMode.index! > 0) {
        mode ??= workMode(trailingMode[1]) ?? undefined;
        seg = seg.slice(0, trailingMode.index).trim();
      }
      if (!location && isLocation(seg)) {
        location = seg;
        continue;
      }
      if (!location) {
        const trailing = seg.match(TRAILING_LOCATION);
        if (trailing && trailing.index! > 0) {
          location = trailing[1];
          seg = seg.slice(0, trailing.index).replace(/[,\s-–—|]+$/, "");
        }
      }
      parts.push(seg);
    }
  }
  return { parts, dates, location: mode ? addWorkMode(location, mode) : location, url };
}

/**
 * Takes off a bracket a split left behind, "(2019" or "Remote)", or one around the whole part,
 * "(Remote)". A pair inside stays: "Bachelor of Science (First Class Honours)".
 */
function unwrap(seg: string): string {
  const count = (c: string) => seg.split(c).length - 1;
  const [open, close] = [count("("), count(")")];
  if (open === 1 && close === 1 && seg.startsWith("(") && seg.endsWith(")")) return seg.slice(1, -1).trim();
  if (open > close) seg = seg.replace(/^\(/, "");
  if (close > open) seg = seg.replace(/\)$/, "");
  return seg.trim();
}

/** "Senior Engineer at Acme" or "Senior Engineer, Acme" when the line had no other separator. */
function splitOne(text: string): [string, string] | null {
  const at = text.match(/^(.+?)\s+(?:at|@)\s+(.+)$/i);
  if (at) return [at[1], at[2]];
  const comma = text.match(/^(.+?),\s+(.+)$/);
  if (comma && !/\b(inc|llc|ltd)\b\.?$/i.test(comma[2])) return [comma[1], comma[2]];
  return null;
}

/* ---------------------------------------------------------------- entries */

const BULLET = /^\s*(?:[•●▪◦‣∙·○■□➢➤►▶✓✔\-–—*>»]|||||‣|\d{1,2}[.)])\s+/;
const BULLET_ONLY = /^\s*(?:[•●▪◦‣∙·○■□➢➤►▶✓✔*]||||)\s*$/;

type Entry = { head: Line[]; bullets: string[]; bulletX?: number };

function isBullet(line: Line): boolean {
  return BULLET.test(line.text);
}

function stripBullet(text: string): string {
  return text.replace(BULLET, "").trim();
}

/** Joins a wrapped line onto the previous one, undoing end-of-line hyphenation. */
function joinWrapped(prev: string, next: string): string {
  if (/[a-z]-$/.test(prev) && /^[a-z]/.test(next)) return prev.slice(0, -1) + next;
  return `${prev} ${next}`;
}

/** Long, sentence-like lines under an entry are descriptions, not more title. */
function isProse(text: string): boolean {
  return text.length > 90 || (/[.!]$/.test(text) && text.split(" ").length > 6);
}

/** "Name – what it is", "Name: what it is", "Name | 2021": a whole title on one line. */
const ONE_LINE_TITLE = /^[^:–—|]{2,60}(?::\s|\s[–—-]\s|\s\|\s)\S/;

/** `oneLineTitles`: each title-shaped line starts an entry (project lists often have no gaps). */
function groupEntries(lines: Line[], oneLineTitles = false): Entry[] {
  const entries: Entry[] = [];
  let cur: Entry | null = null;
  // What the previous line added to: a bullet (so the next line may wrap onto it) or the title.
  let mode: "head" | "bullet" = "head";
  let headX: number | undefined;
  const hasDates = (e: Entry) => e.head.some((l) => findDates(l.text));
  const lastBullet = () => cur!.bullets[cur!.bullets.length - 1];
  const setLast = (t: string) => (cur!.bullets[cur!.bullets.length - 1] = t);
  const open = (line: Line) => {
    cur = { head: [line], bullets: [] };
    entries.push(cur);
    mode = "head";
    headX = line.x;
  };

  for (const line of lines) {
    const text = line.text;
    if (!text || BULLET_ONLY.test(text)) continue;

    if (isBullet(line)) {
      if (!cur) {
        cur = { head: [], bullets: [] };
        entries.push(cur);
      }
      cur.bullets.push(stripBullet(text));
      cur.bulletX ??= line.x;
      mode = "bullet";
      continue;
    }
    if (!cur) {
      open(line);
      continue;
    }

    if (mode === "bullet") {
      // "remote" on its own line isn't the end of the line above; it's taken out as the location.
      if (workMode(text)) {
        cur.bullets.push(text);
        continue;
      }
      // A bullet that wrapped: indented past the bullet glyph (PDF), or, with no position to
      // go on, no gap and a lowercase start or an unfinished sentence above.
      const known = line.x !== undefined && cur.bulletX !== undefined;
      const indented = known && line.x! > cur.bulletX! + 2;
      const unfinished = !/[.!?]$/.test(lastBullet()) && !line.gapBefore && !findDates(text) && !line.bold;
      if (indented ? !line.bold && !findDates(text) : !known && unfinished && /^[a-z(&]/.test(text)) {
        setLast(joinWrapped(lastBullet(), text));
        continue;
      }
      // Text indented under the title with no glyph (bullets drawn as shapes, or a paragraph).
      if (headX !== undefined && line.x !== undefined && line.x > headX + 6 && !line.bold) {
        if (unfinished && /^[a-z(&]/.test(text)) setLast(joinWrapped(lastBullet(), text));
        else cur.bullets.push(text);
        continue;
      }
      if (isProse(text) && !line.gapBefore) {
        if (unfinished) setLast(joinWrapped(lastBullet(), text));
        else cur.bullets.push(text);
        continue;
      }
      open(line);
      continue;
    }

    // Still in the title lines.
    const indentedUnder = headX !== undefined && line.x !== undefined && line.x > headX + 6 && !line.bold;
    if (isProse(text) || indentedUnder || (cur.head.length >= 4 && !line.gapBefore)) {
      cur.bullets.push(text);
      mode = "bullet";
    } else if (
      line.gapBefore ||
      (hasDates(cur) && findDates(text)) ||
      (oneLineTitles && ONE_LINE_TITLE.test(cur.head[0].text) && ONE_LINE_TITLE.test(text))
    )
      open(line);
    else cur.head.push(line);
  }
  return entries.filter((e) => e.head.length || e.bullets.length);
}

/* ---------------------------------------------------------------- items */

let seq = 0;
const newId = (p: string) => `${p}_imp${Date.now().toString(36)}${(seq++).toString(36)}`;
const bullets = (texts: string[]): Bullet[] =>
  texts.filter((t) => t.length > 1).map((text) => ({ id: newId("b"), text }));
const base = () => ({ id: newId("i"), tags: [] as string[], createdAt: Date.now() });

function experienceFrom(e: Entry, kind: "experience" | "volunteering"): Item | null {
  const head = parseHead(e.head.map((l) => l.text));
  let [role, org] = ["", ""];
  if (head.parts.length >= 2) [role, org] = roleAndOrg(head.parts[0], head.parts[1], ROLE_WORDS, ORG_WORDS);
  else if (head.parts.length === 1) {
    const split = splitOne(head.parts[0]);
    if (split) [role, org] = roleAndOrg(split[0], split[1], ROLE_WORDS, ORG_WORDS);
    else role = head.parts[0];
  }
  // Anything beyond role and company in the title (a team, a second place) goes first in the lines.
  let location = head.location;
  const extra = head.parts.slice(2).filter((p) => {
    if (!location && BARE_CITY.test(p) && p.split(" ").length <= 3 && !ROLE_WORDS.test(p) && !ORG_WORDS.test(p)) {
      location = p;
      return false;
    }
    return !isLocation(p);
  });
  if (!role && !org) return null;
  // "Remote" on a line of its own under the title is where the job was, not something done there.
  const lines = e.bullets.filter((b) => {
    const worked = workMode(b);
    if (worked) location = addWorkMode(location, worked);
    return !worked;
  });
  return {
    ...base(),
    kind,
    role: role || org,
    org: role ? org : "",
    location,
    start: head.dates?.start ?? head.dates?.end ?? "",
    end: head.dates ? (head.dates.start ? head.dates.end : undefined) : undefined,
    bullets: bullets([...extra, ...lines]),
  } as Item;
}

/** Coursework or honors on a plain line under an education's title, as this app prints them. */
function educationDetails(e: Entry): Line[] {
  const [first, ...rest] = e.head;
  if (!first || !rest.length) return [];
  const title = parseHead([first.text]).parts;
  // Only once the first line names both the degree and the school; else a second line may be the school.
  const titled = title.length >= 2 || (title.length === 1 && !!splitOne(title[0]));
  // A school on a later line is part of the title when the first line names none: "Bachelor of
  // Science, Computer Science" over "University of Calgary".
  const named = title.some((p) => SCHOOL_WORDS.test(p) && !DEGREE_WORDS.test(p));
  return rest.filter(
    (l) =>
      !findDates(l.text) &&
      !isLocation(l.text) &&
      (titled || l.text.includes(" · ")) &&
      (named || !SCHOOL_WORDS.test(l.text) || l.text.includes(" · ")),
  );
}

/** A degree abbreviation before the subject: "B.S. Computer Science", "MSc Statistics". */
const DEGREE_ABBR = /^((?:(?:b|m|ph|a)\.?\s?(?:s|a|sc|eng|f\.?\s?a|b\.?\s?a|d)\.?|mba)(?:\s*\([^()]*\))?)\s+(?=[A-Z])/i;

/** A school's state, province or country written out after it: "University of Calgary, Alberta". */
const SCHOOL_REGION = new RegExp(
  String.raw`^(.+?),\s*((?:${COUNTRIES})|Alberta|British Columbia|Manitoba|New Brunswick|Newfoundland(?: and Labrador)?|Nova Scotia|Ontario|Prince Edward Island|Quebec|Québec|Saskatchewan|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)$`,
);

/** Whether the text names a school: "University of Calgary", not "Computer Science". */
export function namesSchool(text: string): boolean {
  return SCHOOL_WORDS.test(text) && !DEGREE_WORDS.test(text);
}

/** "University of Calgary, Alberta": the school and the place written after it, when there is one. */
export function schoolAndRegion(text: string): [string, string | undefined] {
  const region = text.trim().match(SCHOOL_REGION);
  return region && SCHOOL_WORDS.test(region[1]) ? [region[1], region[2]] : [text.trim(), undefined];
}

/** Splits on commas outside brackets: "BSc (Hons, Co-op), Computer Science, UBC". */
function commaParts(text: string): string[] {
  const out = [""];
  let depth = 0;
  for (const c of text) {
    if (c === "(") depth++;
    if (c === ")") depth = Math.max(0, depth - 1);
    if (c === "," && depth === 0) out.push("");
    else out[out.length - 1] += c;
  }
  return out.map((p) => p.trim()).filter(Boolean);
}

/**
 * Splits a degree from its major: "Bachelor of Science in Computer Science", "BA (Mod), Computer
 * Science" or "B.S. Computer Science". Gives back an empty major when there's none to find.
 */
export function degreeAndMajor(text: string): [string, string] {
  const subject = (s: string) => !!s && !DEGREE_WORDS.test(s) && !SCHOOL_WORDS.test(s) && !/\bhono(u)?rs?\b/i.test(s);
  for (const re of [/^(.+?)\s+in\s+(.+)$/, /^(.+?),\s+(.+)$/]) {
    const m = text.match(re);
    if (m && DEGREE_WORDS.test(m[1]) && subject(m[2])) return [m[1].trim(), m[2].trim()];
  }
  const abbr = text.match(DEGREE_ABBR);
  if (abbr) {
    const rest = text.slice(abbr[0].length).trim();
    if (/^[A-Z][\w&' -]*$/.test(rest) && subject(rest)) return [abbr[1], rest];
  }
  return [text, ""];
}

function educationFrom(e: Entry): Item | null {
  const details = educationDetails(e);
  const head = parseHead(e.head.filter((l) => !details.includes(l)).map((l) => l.text));
  let [degree, school] = ["", ""];
  const extra: string[] = [];
  const parts = [...head.parts];
  if (parts.length === 1) {
    // "Bachelor of Science, Computer Science, University of Calgary": all three, not two.
    const commas = commaParts(parts[0]);
    const split = commas.length >= 3 && commas.some((p) => SCHOOL_WORDS.test(p)) ? commas : splitOne(parts[0]);
    if (split) parts.splice(0, 1, ...split);
  }
  let major = "";
  const schoolAt = parts.findIndex((p) => SCHOOL_WORDS.test(p) && !DEGREE_WORDS.test(p));
  const degreeAt = parts.findIndex((p, i) => i !== schoolAt && DEGREE_WORDS.test(p));
  if (parts.length >= 3 && schoolAt >= 0 && degreeAt >= 0) {
    // "Bachelor of Science, Computer Science, University of Calgary": a short part right after the
    // degree is its major.
    [degree, school] = [parts[degreeAt], parts[schoolAt]];
    const next = parts[degreeAt + 1];
    if (degreeAt + 1 !== schoolAt && next && next.split(/\s+/).length <= 5 && !DEGREE_WORDS.test(next)) major = next;
    // A campus after the school is part of its name: "University of California, Berkeley".
    const campus = parts[schoolAt + 1];
    const joined = campus && campus !== major && BARE_CITY.test(campus) ? campus : "";
    if (joined) school = `${school}, ${joined}`;
    extra.push(...parts.filter((p, i) => i !== schoolAt && i !== degreeAt && p !== major && p !== joined));
  } else if (parts.length >= 2) {
    [degree, school] = roleAndOrg(parts[0], parts[1], DEGREE_WORDS, SCHOOL_WORDS);
    extra.push(...parts.slice(2));
  } else if (parts.length === 1) {
    if (SCHOOL_WORDS.test(parts[0]) && !DEGREE_WORDS.test(parts[0])) school = parts[0];
    else degree = parts[0];
  }
  if (!degree && !school) return null;
  if (degree && !major) [degree, major] = degreeAndMajor(degree);
  let location = head.location;
  if (!location) [school, location] = schoolAndRegion(school);
  return {
    ...base(),
    kind: "education",
    degree: degree || school,
    ...(major && { major }),
    school: degree ? school : "",
    location,
    start: head.dates?.start,
    end: head.dates ? (head.dates.start ? head.dates.end : head.dates.end) : undefined,
    bullets: bullets([...extra, ...details.flatMap((l) => l.text.split(/\s+·\s+/)), ...e.bullets]),
  } as Item;
}

function projectFrom(e: Entry): Item | null {
  const head = parseHead(e.head.map((l) => l.text));
  const parts = [...head.parts];
  if (parts.length === 1) {
    const m = parts[0].match(/^(.{2,60}?)(?:[:–—]|,)\s+(.+)$/);
    if (m) parts.splice(0, 1, m[1], m[2]);
  }
  const [name, ...rest] = parts;
  if (!name) return null;
  const url = head.url ?? e.bullets.flatMap(urlsIn)[0];
  return {
    ...base(),
    kind: "project",
    name,
    subtitle: rest.join(", ") || undefined,
    url: url ? withScheme(url) : undefined,
    start: head.dates?.start ?? (head.dates?.end || undefined),
    end: head.dates?.start ? head.dates.end : undefined,
    bullets: bullets(e.bullets),
  } as Item;
}

/** Splits "Name, Issuer" at the last comma: names often have commas, issuers rarely do. */
function nameAndIssuer(parts: string[]): string[] {
  if (parts.length !== 1) return parts;
  const by = parts[0].match(/^(.+?)\s+(?:by|from|issued by|[-–—])\s+(.+)$/i) ?? parts[0].match(/^(.+),\s+([^,]+)$/);
  return by ? [by[1], by[2]] : parts;
}

/**
 * Certifications and awards: one line each ("Name, Issuer | 2021"), sometimes with a
 * bullet or two of detail under an award.
 */
function shortItems(lines: Line[], kind: "certification" | "achievement"): Item[] {
  const out: Item[] = [];
  let titled = false;
  let lastX: number | undefined;
  for (const line of lines) {
    const bullet = isBullet(line);
    const text = stripBullet(line.text);
    if (!text) continue;
    const last = out.at(-1);
    // Detail under an award, or a line that wrapped.
    if (last && ((bullet && titled) || (!bullet && line.x !== undefined && lastX !== undefined && line.x > lastX + 2))) {
      if (last.kind === "achievement") last.detail = last.detail ? `${last.detail} ${text}` : text;
      continue;
    }
    const head = parseHead([text]);
    const [name, issuer, ...rest] = nameAndIssuer(head.parts);
    if (!name) continue;
    const date = head.dates?.end ?? head.dates?.start ?? undefined;
    if (kind === "certification")
      out.push({ ...base(), kind, name, issuer: issuer ?? "", date, url: head.url ? withScheme(head.url) : undefined });
    else out.push({ ...base(), kind, title: name, issuer, date, detail: rest.join(", ") || undefined });
    titled = !bullet;
    lastX = line.x;
  }
  return out;
}

const SKILL_SEPARATOR = /[,;|•·‧◦▪]/;

/** "React, WMS (Manhattan, SAP EWM), CI/CD" -> three skills: separators inside brackets don't count. */
function splitSkills(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text) {
    if (ch === "(" || ch === "[") depth++;
    if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if (depth === 0 && SKILL_SEPARATOR.test(ch)) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function skillsFrom(lines: Line[], heading: string): Item[] {
  const out: ItemOf<"skill">[] = [];
  const seen = new Set<string>();
  const defaultGroup = /language/i.test(heading) ? "Languages" : "Skills";
  for (const line of lines) {
    let text = stripBullet(line.text.trim());
    if (!text) continue;
    let group = defaultGroup;
    const labelled = text.match(/^([A-Za-z][\w &/+-]{1,40}?)\s*[:：–—]\s+(.+)$/);
    if (labelled) {
      group = labelled[1].trim();
      text = labelled[2];
    }
    for (let name of splitSkills(text)) {
      name = name.replace(/^(?:and|&)\s+/i, "").replace(/[.]$/, "").trim();
      // Skip fragments that are sentences rather than skills.
      if (!name || name.length > 40 || name.split(" ").length > 5) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ ...base(), kind: "skill", name, group, tags: [key] });
    }
  }
  return out;
}

function summaryFrom(lines: Line[], label: string): Item | null {
  const text = lines
    .map((l) => stripBullet(l.text.trim()))
    .filter(Boolean)
    .reduce((acc, t) => (acc ? joinWrapped(acc, t) : t), "");
  if (text.length < 20) return null;
  return { ...base(), kind: "summary", label, text };
}

/* ---------------------------------------------------------------- main */

/** "JANE DOE" -> "Jane Doe". Leaves mixed case alone. */
function titleCase(name: string): string {
  if (/[a-z]/.test(name)) return name;
  return name.toLowerCase().replace(/(^|[\s'’-])(\p{L})/gu, (_, p: string, c: string) => p + c.toUpperCase());
}

/** Tidies one line: one kind of bullet, and tabs or wide gaps as " | ". */
export function normalize(raw: string): string {
  let text = unspace(raw.normalize("NFKC").replace(/[\u200b\u00ad]/g, "").trim());
  const bullet = text.match(BULLET);
  if (bullet) text = text.slice(bullet[0].length);
  text = text
    .replace(/\s*\t\s*| {3,}/g, " | ")
    .replace(/\s+/g, " ")
    .replace(/^(?:\|\s*)+|(?:\s*\|)+-?$/g, "")
    .trim();
  return bullet && text ? `• ${text}` : text;
}

/**
 * Parse a resume. `label` names the imported summary (only the user sees it), e.g. the
 * file name.
 */
export function parseResume(input: Line[], label = "Imported summary"): Parsed {
  const lines = input.map((l) => ({ ...l, text: normalize(l.text) }));
  // Blank lines become gaps on the next line.
  const clean: Line[] = [];
  let gap = false;
  for (const l of lines) {
    if (!l.text) {
      gap = true;
      continue;
    }
    clean.push({ ...l, gapBefore: l.gapBefore || gap });
    gap = false;
  }

  const styled = clean.some((l) => l.size !== undefined || l.bold !== undefined);
  const blocks: { section: Section; heading: string; lines: Line[] }[] = [{ section: "contact", heading: "", lines: [] }];
  for (const line of clean) {
    const s = sectionOf(line, styled);
    if (s) blocks.push({ section: s, heading: line.text, lines: [] });
    // A heading we don't know, inside a section: its lines stay where they are, but the
    // heading itself isn't an entry. (At the top, a big line is the name.)
    else if (styled && blocks.at(-1)!.section !== "contact" && unknownHeading(line)) continue;
    else {
      // "Skills: TypeScript, React" on one line: a heading with its content.
      const inline = line.text.match(/^([A-Za-z][A-Za-z &]{2,30}):\s+(.+)$/);
      const inlineSection = inline && HEADING_LOOKUP.get(headingKey(inline[1]));
      if (inlineSection && inlineSection !== "contact" && inlineSection !== "ignore" && blocks.at(-1)!.section === "contact") {
        blocks.push({ section: inlineSection, heading: inline![1], lines: [{ ...line, text: inline![2] }] });
      } else blocks.at(-1)!.lines.push(line);
    }
  }

  const items: Item[] = [];
  const contact: Contact = {};
  const links = new Map<string, Item>();
  const addLinks = (text: string) => {
    for (const u of urlsIn(text)) {
      const url = withScheme(u);
      const key = url.toLowerCase().replace(/\/$/, "");
      if (!links.has(key)) links.set(key, { ...base(), kind: "link", label: linkLabel(url), url });
    }
  };

  for (const block of blocks) {
    switch (block.section) {
      case "contact": {
        const hasContact = (t: string) => EMAIL.test(t) || PHONE.test(t) || urlsIn(t).length > 0;
        const prose = block.lines.filter((l, i) => i > 0 && isProse(l.text) && !hasContact(l.text));
        if (prose.length) {
          const s = summaryFrom(block.lines.slice(block.lines.indexOf(prose[0])), label);
          if (s) items.push(s);
        }
        for (const [i, line] of block.lines.entries()) {
          if (prose.length && block.lines.indexOf(prose[0]) <= i) break;
          const t = line.text;
          const email = t.match(EMAIL)?.[0];
          if (email) contact.email ??= email;
          const phone = t.replace(EMAIL, "").match(PHONE)?.[0];
          if (phone && phone.replace(/\D/g, "").length >= 7) contact.phone ??= phone.trim();
          addLinks(t);
          for (const seg of segments(t.replace(EMAIL, "|").replace(PHONE, "|"))) if (isLocation(seg)) contact.location ??= seg;
          const plain = !email && !phone && !urlsIn(t).length && !isLocation(t) && !/\d/.test(t);
          // The name: the first line, or the first part of it ("Alex Kim | alex@kim.dev").
          const first = segments(t)[0] ?? "";
          if (i === 0 && !EMAIL.test(first) && !PHONE.test(first) && !urlsIn(first).length && !/\d/.test(first) && first.split(" ").length <= 5)
            contact.name = titleCase(first);
          else if (contact.name && !contact.headline && i > 0 && i <= 2) {
            // "Operations Lead · dana@example.com · Chicago, IL": the part that isn't contact details.
            const head = segments(t).find((s) => !EMAIL.test(s) && !PHONE.test(s) && !urlsIn(s).length && !isLocation(s) && !/\d/.test(s));
            if (head && head.length <= 80 && (plain || segments(t).length > 1)) contact.headline = head;
          }
        }
        break;
      }
      case "experience":
      case "volunteering": {
        let lastOrg = "";
        // A company line with no dates or lines of its own, which may head the roles below it.
        let companyLine: ItemOf<"experience"> | null = null;
        for (const e of groupEntries(block.lines)) {
          const item = experienceFrom(e, block.section) as ItemOf<"experience"> | null;
          if (!item) continue;
          if (!item.start && !item.bullets.length && !companyLine) {
            companyLine = item;
            lastOrg = item.org || item.role;
            continue;
          }
          if (companyLine && item.org) items.push(companyLine);
          companyLine = null;
          // A second role listed under the same company, with only its own title and dates.
          if (!item.org && lastOrg) item.org = lastOrg;
          lastOrg = item.org;
          items.push(item);
        }
        if (companyLine) items.push(companyLine);
        break;
      }
      case "education":
        for (const e of groupEntries(block.lines)) {
          const item = educationFrom(e);
          if (item) items.push(item);
        }
        break;
      case "project":
        for (const e of groupEntries(block.lines, true)) {
          const item = projectFrom(e);
          if (item) items.push(item);
        }
        break;
      case "certification":
      case "achievement":
        items.push(...shortItems(block.lines, block.section));
        break;
      case "skill":
        items.push(...skillsFrom(block.lines, block.heading));
        break;
      case "summary": {
        const s = summaryFrom(block.lines, label);
        if (s) items.push(s);
        break;
      }
      case "link":
        for (const l of block.lines) addLinks(l.text);
        break;
      case "ignore":
        break;
    }
  }

  return { items: [...items, ...links.values()], contact };
}

/** Plain text (pasted, or a .txt file) as lines. */
export function linesFromText(text: string): Line[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((t) => ({ text: t.replace(/\t/g, "   ") }));
}
