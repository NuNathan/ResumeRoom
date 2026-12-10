import { Document, Font, Page, StyleSheet, Text, View } from "@react-pdf/renderer";
import type { Composed, Entry } from "@/lib/compose";
import type { LetterDoc } from "@/lib/letter";
import type { Paper, Template } from "@/lib/types";
import { DEFAULT_SIZE, type SheetSize } from "@/lib/size";

let registered = false;
function registerFonts() {
  if (registered) return;
  registered = true;
  const origin = window.location.origin;
  const f = (name: string) => `${origin}/fonts/${name}.woff`;
  Font.register({
    family: "Resume Serif",
    fonts: [
      { src: f("source-serif-4-latin-400-normal"), fontWeight: 400 },
      { src: f("source-serif-4-latin-400-italic"), fontWeight: 400, fontStyle: "italic" },
      { src: f("source-serif-4-latin-600-normal"), fontWeight: 600 },
      { src: f("source-serif-4-latin-700-normal"), fontWeight: 700 },
    ],
  });
  Font.register({
    family: "Resume Sans",
    fonts: [
      { src: f("ibm-plex-sans-latin-400-normal"), fontWeight: 400 },
      { src: f("ibm-plex-sans-latin-400-italic"), fontWeight: 400, fontStyle: "italic" },
      { src: f("ibm-plex-sans-latin-600-normal"), fontWeight: 600 },
      { src: f("ibm-plex-sans-latin-700-normal"), fontWeight: 700 },
    ],
  });
  // Resumes shouldn't hyphenate words across lines.
  Font.registerHyphenationCallback((word) => [word]);
}

/** Mirrors the `.sheet` styles in globals.css, at a size (lib/size.ts). Keep the two in step. */
function styles(template: Template, kind: "resume" | "letter" = "resume", size: SheetSize = DEFAULT_SIZE) {
  const compact = template === "compact";
  const modern = template === "modern";
  const letter = kind === "letter";
  const { font: kf, spacing: ks, margin: km } = size;
  const body = ((compact ? 8.75 : 9.75) + (letter ? 1 : 0)) * kf;
  const gap = (compact ? 8 : 11) * ks;
  const ink = "#1d1d1f";
  const soft = "#3b3b40";
  const accent = modern ? "#23306e" : ink;
  return StyleSheet.create({
    page: {
      paddingVertical: (compact ? 34 : 42) * km,
      paddingHorizontal: (compact ? 38 : 46) * km,
      fontFamily: template === "classic" ? "Resume Serif" : "Resume Sans",
      fontSize: body,
      lineHeight: (letter ? (compact ? 1.4 : 1.45) : compact ? 1.32 : 1.36) * ks,
      color: ink,
      // Ligatures (fi, fl) break copy-paste and ATS text extraction: "fixed" comes out as "fxed".
      fontFeatureSettings: { liga: false, clig: false },
    },
    header: { alignItems: template === "classic" ? "center" : "flex-start" },
    name: {
      fontSize: (compact ? 17 : modern ? 22 : 21) * kf,
      fontWeight: modern || compact ? 700 : 600,
      lineHeight: 1.1,
    },
    contact: { marginTop: 4 * ks, color: soft, fontSize: body * 0.95 },
    summary: { marginTop: gap },
    section: { marginTop: gap },
    h2: {
      fontSize: body * (modern ? 1.15 : 1.08),
      fontWeight: 700,
      letterSpacing: modern ? 0 : 0.6,
      color: accent,
      paddingBottom: 2 * ks,
      borderBottomWidth: compact ? 0.5 : 0.75,
      borderBottomColor: accent,
      marginBottom: 4 * ks,
    },
    entry: { marginBottom: 5 * ks },
    row: { flexDirection: "row", justifyContent: "space-between" },
    rowLeft: { flex: 1, paddingRight: 12 },
    bold: { fontWeight: 700 },
    sub: { fontStyle: "italic", color: soft },
    detail: { marginTop: 1 * ks },
    bulletRow: { flexDirection: "row", paddingLeft: 3 },
    dot: { width: 9, fontSize: body * 0.85 },
    bulletText: { flex: 1 },
    // Cover letters. Mirrors the .l-* styles in globals.css.
    date: { marginTop: 22 },
    to: { marginTop: 12 },
    greeting: { marginTop: 14 },
    paragraph: { marginTop: 9 },
    closing: { marginTop: 14 },
    signature: { marginTop: 26 },
  });
}

export function LetterPdf({ letter, template, paper }: { letter: LetterDoc; template: Template; paper: Paper }) {
  registerFonts();
  const s = styles(template, "letter");
  return (
    <Document title={`${letter.name} cover letter`} author={letter.name} creator="Resume Room" producer="Resume Room">
      <Page size={paper === "a4" ? "A4" : "LETTER"} style={s.page}>
        <View style={s.header}>
          <Text style={s.name}>{letter.name}</Text>
          {letter.contact.length > 0 && <Text style={s.contact}>{letter.contact.join("  |  ")}</Text>}
        </View>
        <Text style={s.date}>{letter.date}</Text>
        {letter.to.length > 0 && <Text style={s.to}>{letter.to.join("\n")}</Text>}
        {letter.greeting ? <Text style={s.greeting}>{letter.greeting}</Text> : null}
        {letter.paragraphs.map((p, i) => (
          <Text key={i} style={s.paragraph}>
            {p}
          </Text>
        ))}
        {letter.closing ? (
          <View wrap={false}>
            <Text style={s.closing}>{letter.closing}</Text>
            <Text style={s.signature}>{letter.signature}</Text>
          </View>
        ) : (
          <Text style={s.signature}>{letter.signature}</Text>
        )}
      </Page>
    </Document>
  );
}

export function ResumePdf({ doc, template, paper, size }: { doc: Composed; template: Template; paper: Paper; size?: SheetSize }) {
  registerFonts();
  const s = styles(template, "resume", size);
  const upper = template !== "modern";
  return (
    <Document title={`${doc.name} resume`} author={doc.name} creator="Resume Room" producer="Resume Room">
      <Page size={paper === "a4" ? "A4" : "LETTER"} style={s.page}>
        <View style={s.header}>
          <Text style={s.name}>{doc.name}</Text>
          {doc.contact.length > 0 && <Text style={s.contact}>{doc.contact.join("  |  ")}</Text>}
        </View>
        {doc.summary ? (
          <Text style={s.summary} wrap={false}>
            {doc.summary}
          </Text>
        ) : null}
        {doc.sections.map((sec) => {
          // Each job, project or skills group stays on one page; a heading goes with the first.
          const parts =
            sec.type === "skills"
              ? sec.groups.map((g) => (
                  <Text key={g.group} wrap={false}>
                    <Text style={s.bold}>{g.group}: </Text>
                    {g.names.join(", ")}
                  </Text>
                ))
              : sec.entries.map((e) => <PdfEntry key={e.id} e={e} s={s} />);
          return (
            <View key={sec.key} style={s.section}>
              <View wrap={false}>
                <Text style={s.h2}>{upper ? sec.title.toUpperCase() : sec.title}</Text>
                {parts[0]}
              </View>
              {parts.slice(1)}
            </View>
          );
        })}
      </Page>
    </Document>
  );
}

/** Lines past which an entry could be taller than a page; then it may break inside. */
const WHOLE_UP_TO = 20;

function PdfEntry({ e, s }: { e: Entry; s: ReturnType<typeof styles> }) {
  return (
    // Kept whole on one page, as the preview does (lib/pages.ts). A page taller than an
    // entry can't be guaranteed, so a very long one may still break between its lines.
    <View style={s.entry} wrap={e.bullets.length > WHOLE_UP_TO}>
      <View style={s.row} wrap={false} minPresenceAhead={24}>
        <Text style={s.rowLeft}>
          <Text style={s.bold}>{e.primary}</Text>
          {e.secondary ? `, ${e.secondary}` : ""}
        </Text>
        {e.date ? <Text>{e.date}</Text> : null}
      </View>
      {e.under ? <Text>{e.under}</Text> : null}
      {e.meta ? <Text style={s.sub}>{e.meta}</Text> : null}
      {e.details ? <Text style={s.detail}>{e.details}</Text> : null}
      {e.bullets.map((b, i) => (
        <View key={i} style={s.bulletRow} wrap={false}>
          <Text style={s.dot}>•</Text>
          <Text style={s.bulletText}>{b}</Text>
        </View>
      ))}
    </View>
  );
}
