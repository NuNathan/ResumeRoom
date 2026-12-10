const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatMonth(m?: string | null): string {
  if (!m) return "";
  const [y, mo] = m.split("-");
  const idx = Number(mo) - 1;
  return MONTHS[idx] ? `${MONTHS[idx]} ${y}` : y;
}

export function formatRange(start?: string | null, end?: string | null): string {
  if (!start && !end) return "";
  if (!start) return formatMonth(end);
  const s = formatMonth(start);
  if (end === null) return `${s} – Present`;
  if (!end) return s;
  if (end === start) return s;
  return `${s} – ${formatMonth(end)}`;
}

export function relativeTime(ts: number, now = Date.now()): string {
  const diff = Math.max(0, now - ts);
  const min = 60_000;
  const hour = 60 * min;
  const day = 24 * hour;
  if (diff < min) return "just now";
  if (diff < hour) return `${Math.floor(diff / min)} min ago`;
  if (diff < day) {
    const h = Math.floor(diff / hour);
    return `${h} hour${h === 1 ? "" : "s"} ago`;
  }
  const d = Math.floor(diff / day);
  if (d < 30) return d === 1 ? "yesterday" : `${d} days ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * An education's title: "Bachelor of Science in Computer Science", or just the degree without a
 * major. A note in brackets after the degree goes last: "Bachelor of Science in Computer Science
 * (First Class Honours)", not "Bachelor of Science (First Class Honours) in Computer Science".
 */
export function degreeTitle(item: { degree: string; major?: string }): string {
  const [degree, major] = [item.degree.trim(), item.major?.trim() ?? ""];
  if (!major) return degree;
  if (!degree) return major;
  const note = degree.match(/^(.+?)\s*(\([^()]*\))$/);
  return note ? `${note[1]} in ${major} ${note[2]}` : `${degree} in ${major}`;
}

/**
 * An education entry's title row and the line under it, as the resume prints them: the degree
 * (and major), then the school; or the school alone on the title row when there's no degree.
 */
export function educationRows(item: { degree: string; major?: string; school: string }): { title: string; under?: string } {
  const degree = degreeTitle(item);
  const school = item.school.trim();
  if (!degree) return { title: school };
  return school ? { title: degree, under: school } : { title: degree };
}

export function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function uid(prefix = "x"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

const WORK_MODE = /^(?:fully\s+|100%\s+)?(remote|hybrid|on[\s-]?site|in[\s-]?office)(.*)$/i;
const MODE_LABELS: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site", inoffice: "In office" };

/** A place: "Canada", "Toronto, ON", "North America". Capitalized, short, no sentence in it. */
const PLACE = /^(?:[A-Z][A-Za-zÀ-ÿ.'’-]*|[A-Z][A-Za-zÀ-ÿ.'’-]*,\s*[A-Z]{2}|North America|South America|Latin America|United States|United Kingdom|New Zealand|South Africa)$/;

/**
 * How a job is worked, when that's all a text says: "remote", "Fully Remote", "onsite (Toronto)",
 * "Remote - Canada". Tidied to "Remote", "On-site (Toronto)", "Remote (Canada)". Null for anything
 * else, like a line that starts with the word: "Remote team of 12", "Remote: led a team of 5".
 */
export function workMode(text: string): string | null {
  const m = text.trim().replace(/\.$/, "").match(WORK_MODE);
  if (!m) return null;
  const label = MODE_LABELS[m[1].toLowerCase().replace(/[\s-]/g, "")];
  const rest = m[2].trim();
  if (!rest) return label;
  // A place in brackets, or after a dash, comma or colon. Anything else is a sentence.
  const place = (rest.match(/^\(([^()]{1,30})\)$/) ?? rest.match(/^[-–—,:]\s*(.{1,30})$/))?.[1].trim();
  return place && PLACE.test(place) ? `${label} (${place})` : null;
}

/** A job's location with how it's worked added at the end: "Toronto, ON · Remote". */
export function addWorkMode(location: string | undefined, mode: string): string {
  const place = location?.trim();
  if (!place) return mode;
  if (place.toLowerCase().includes(mode.split(" ")[0].toLowerCase())) return place;
  return `${place} · ${mode}`;
}

