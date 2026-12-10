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

export function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function uid(prefix = "x"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

const WORK_MODE = /^(?:fully\s+|100%\s+)?(remote|hybrid|on[\s-]?site|in[\s-]?office)(.*)$/i;
const MODE_LABELS: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site", inoffice: "In office" };

/**
 * How a job is worked, when that's all a text says: "remote", "Fully Remote", "onsite (Toronto)".
 * Tidied to "Remote", "On-site (Toronto)". Null for anything else, like a sentence that starts
 * with "Remote".
 */
export function workMode(text: string): string | null {
  const m = text.trim().replace(/\.$/, "").match(WORK_MODE);
  if (!m) return null;
  const rest = m[2].trim();
  if (rest && (!/^[(\-–—,:]/.test(rest) || rest.length > 40)) return null;
  return [MODE_LABELS[m[1].toLowerCase().replace(/[\s-]/g, "")], rest].filter(Boolean).join(" ");
}

/** A job's location with how it's worked added at the end: "Toronto, ON · Remote". */
export function addWorkMode(location: string | undefined, mode: string): string {
  const place = location?.trim();
  if (!place) return mode;
  if (place.toLowerCase().includes(mode.split(" ")[0].toLowerCase())) return place;
  return `${place} · ${mode}`;
}

