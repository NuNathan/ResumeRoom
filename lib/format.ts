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

export function stripProtocol(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function uid(prefix = "x"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}
