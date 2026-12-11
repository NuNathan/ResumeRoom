import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

/*
 * Link previews (Open Graph and X): the page's title in the site's own type on the desk grey,
 * beside a sheet from Sam's library with its picks highlighted, as on the home page.
 * Mona Sans is read from assets/fonts: the renderer needs static font files, not the variable web font.
 */

export const ogSize = { width: 1200, height: 630 };

/** The pages with their own preview, served at /og/<key>: the title each one shows. */
export const OG_TITLES: Record<string, string> = {
  templates: "Three resume templates: Classic, Modern and Compact.",
  "cover-letters": "A cover letter for every job, in the same style as its resume.",
  import: "Import your resume from PDF or Word. It never leaves your browser.",
  pricing: "Free when you do it yourself. Pay once for AI.",
};
export const ogContentType = "image/png";

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file));

const INK = "#1a2147";
const PINK = "#ff9bc4";
const YELLOW = "#ffe14a";

const LINES: [string, string | null][] = [
  ["Grew the email newsletter from 8,000 to 31,000 subscribers", PINK],
  ["Built a weekly sales dashboard for 6 store managers", null],
  ["Ran 14 in-store events with over 2,000 guests", PINK],
  ["Found 3 under-served bus routes with Python", YELLOW],
  ["Managed a $40,000 paid social budget", PINK],
  ["Trained 9 new staff on espresso and the till", null],
];

export async function renderOg(title: string) {
  const [display, semibold, medium] = await Promise.all([
    font("MonaSansExpanded-ExtraBold.otf"),
    font("MonaSans-SemiBold.otf"),
    font("MonaSans-Medium.otf"),
  ]);
  const long = title.length > 48;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#e9ecf0", fontFamily: "Mona" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 0 64px 72px", width: 720 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <svg width="38" height="42" viewBox="90 53 836 914" fill="none">
              <path d="M206.2 54.8H633.2C817.7 54.8 908.6 167.7 908.6 366C908.6 525.8 837 624.9 737.9 663.5L925.2 963.7H721.3L550.6 680H382.5V963.7H206.2ZM382.5 244.8V498.2H616.7C699.3 498.2 735.1 448.6 735.1 371.5C735.1 294.4 699.3 244.8 616.7 244.8Z" fill="#2055BF" fillRule="evenodd" />
              <path d="M153.9 338.5H374.3L506.5 470.7V903.1A44.1 44.1 0 0 1 462.4 947.2H153.9A44.1 44.1 0 0 1 109.8 903.1V382.5A44.1 44.1 0 0 1 153.9 338.5Z" fill="#fff" stroke="#2055BF" strokeWidth="35.8" strokeLinejoin="round" />
              <path d="M374.3 338.5V432.1A38.6 38.6 0 0 0 412.8 470.7H506.5Z" fill="#28C4E4" stroke="#2055BF" strokeWidth="35.8" strokeLinejoin="round" />
              <path d="M187 605.7H429.4M187 693.8H429.4M187 781.9H346.7" stroke="#2055BF" strokeWidth="35.8" strokeLinecap="round" />
            </svg>
            <span style={{ fontSize: 30, fontWeight: 600, color: INK }}>Resume Room</span>
          </div>
          <div style={{ display: "flex", fontFamily: "Mona Expanded", fontSize: long ? 54 : 66, lineHeight: 1.04, letterSpacing: "-0.02em", color: INK }}>
            {title}
          </div>
        </div>

        {/* A library sheet, running off the bottom right */}
        <div
          style={{
            position: "absolute",
            left: 790,
            top: 92,
            width: 470,
            height: 620,
            display: "flex",
            flexDirection: "column",
            gap: 18,
            padding: "40px 36px",
            background: "#fff",
            borderRadius: 3,
            boxShadow: "0 24px 60px -16px rgba(26,33,71,0.35)",
            transform: "rotate(3deg)",
          }}
        >
          <span style={{ fontSize: 22, fontWeight: 600, color: INK }}>Sam&apos;s library</span>
          {LINES.map(([text, hl]) => (
            <div key={text} style={{ display: "flex" }}>
              <span style={{ fontSize: 19, fontWeight: 500, color: "#4f5674", lineHeight: 1.35, whiteSpace: "nowrap", padding: "1px 5px", background: hl ?? "transparent", borderRadius: 3 }}>
                {text}
              </span>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...ogSize,
      fonts: [
        { name: "Mona Expanded", data: display, weight: 800, style: "normal" },
        { name: "Mona", data: semibold, weight: 600, style: "normal" },
        { name: "Mona", data: medium, weight: 500, style: "normal" },
      ],
    },
  );
}
