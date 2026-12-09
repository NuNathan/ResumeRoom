import { Document, Font, Page, Text, View } from "@react-pdf/renderer";
import type { ReactNode } from "react";

/*
 * Resumes laid out the way other tools lay them out, rendered to PDF in the test. Not the
 * app's own templates: these check the importer against layouts it wasn't built around.
 */

const FONTS = `${process.cwd()}/public/fonts/`;
Font.register({
  family: "Fixture Sans",
  fonts: [
    { src: `${FONTS}ibm-plex-sans-latin-400-normal.woff`, fontWeight: 400 },
    { src: `${FONTS}ibm-plex-sans-latin-400-italic.woff`, fontWeight: 400, fontStyle: "italic" },
    { src: `${FONTS}ibm-plex-sans-latin-700-normal.woff`, fontWeight: 700 },
  ],
});

const B = { fontWeight: 700 } as const;
const I = { fontStyle: "italic" } as const;
const H = ({ children }: { children: string }) => (
  <Text style={{ fontSize: 13, fontWeight: 700, marginTop: 12, marginBottom: 4, color: "#264" }}>{children}</Text>
);
/** A bullet drawn as a shape, not a character, so the PDF has no bullet glyph. */
const Dot = ({ children }: { children: string }) => (
  <View style={{ flexDirection: "row", marginLeft: 6 }}>
    <View style={{ width: 3, height: 3, borderRadius: 2, backgroundColor: "#000", marginTop: 5, marginRight: 6 }} />
    <Text style={{ flex: 1 }}>{children}</Text>
  </View>
);
const Row = ({ left, right, style }: { left: ReactNode; right: string; style?: object }) => (
  <View style={{ flexDirection: "row", justifyContent: "space-between", ...style }}>
    {left}
    <Text>{right}</Text>
  </View>
);

/** Two columns: contact, skills and education in a sidebar; experience in the main column. */
export const sidebar = (
  <Document>
    <Page size="LETTER" style={{ fontFamily: "Fixture Sans", fontSize: 10, flexDirection: "row" }}>
      <View style={{ width: 180, backgroundColor: "#eef", padding: 20 }}>
        <Text style={{ fontSize: 20, ...B }}>Priya Raman</Text>
        <Text style={{ marginTop: 4 }}>Marketing Manager</Text>
        <H>Contact</H>
        <Text>priya.raman@example.com</Text>
        <Text>+44 20 7946 0958</Text>
        <Text>London, UK</Text>
        <Text>linkedin.com/in/priyaraman</Text>
        <H>Skills</H>
        {["SEO", "Paid social", "Lifecycle email", "Google Analytics", "HubSpot", "Copywriting"].map((s) => (
          <Text key={s}>{s}</Text>
        ))}
        <H>Education</H>
        <Text style={B}>MSc Marketing</Text>
        <Text>University of Leeds</Text>
        <Text>2014 – 2015</Text>
        <Text style={{ ...B, marginTop: 6 }}>BA English Literature</Text>
        <Text>University of York</Text>
        <Text>2010 – 2013</Text>
        <H>Languages</H>
        <Text>English, Tamil, French</Text>
      </View>
      <View style={{ flex: 1, padding: 24 }}>
        <H>Profile</H>
        <Text>
          Marketing manager with eight years in B2B SaaS. I build demand programs that sales teams actually trust, and I
          like proving it with clean attribution.
        </Text>
        <H>Work Experience</H>
        <View style={{ marginBottom: 8 }}>
          <Text style={B}>Marketing Manager</Text>
          <Text style={I}>Monzo Business · London</Text>
          <Text>Mar 2020 – Present</Text>
          <Dot>Grew qualified pipeline from paid channels by 140% in two years while holding cost per lead flat</Dot>
          <Dot>Launched lifecycle email program reaching 300k small businesses</Dot>
        </View>
        <View style={{ marginBottom: 8 }}>
          <Text style={B}>Senior Marketing Executive</Text>
          <Text style={I}>Xero · London</Text>
          <Text>Sep 2015 – Feb 2020</Text>
          <Dot>Ran 30+ webinars a year with an average of 600 attendees</Dot>
          <Dot>Rebuilt the partner newsletter, lifting click rate from 2% to 6%</Dot>
        </View>
        <H>Volunteering</H>
        <Text style={B}>Trustee, Code Club Lambeth</Text>
        <Text>2019 – Present</Text>
      </View>
    </Page>
  </Document>
);

/** One column, like a Word template: employer and place on one line, role and dates under it. */
export const employerFirst = (
  <Document>
    <Page size="A4" style={{ fontFamily: "Fixture Sans", fontSize: 10.5, padding: 50 }}>
      <Text style={{ fontSize: 22, ...B, textAlign: "center" }}>Marcus Bell</Text>
      <Text style={{ textAlign: "center" }}>Denver, CO 80203 · (720) 555-0112 · marcus.bell@example.com</Text>
      <H>Professional Experience</H>
      <Row left={<Text style={B}>Riverside Medical Center</Text>} right="Denver, CO" />
      <Row left={<Text style={I}>Charge Nurse, Emergency Department</Text>} right="May 2019 – Present" />
      <Dot>Supervise a team of 12 nurses per shift in a 40-bed emergency department that sees 65,000 visits a year</Dot>
      <Dot>Cut average door-to-provider time from 31 to 18 minutes by redesigning triage</Dot>
      <Text style={{ ...I, marginTop: 4 }}>Registered Nurse</Text>
      <Text>Jun 2016 – Apr 2019</Text>
      <Dot>Precepted 15 new graduate nurses</Dot>
      <Row left={<Text style={B}>St. Anthony Hospital</Text>} right="Lakewood, CO" style={{ marginTop: 8 }} />
      <Row left={<Text style={I}>Registered Nurse, Med-Surg</Text>} right="Aug 2014 – May 2016" />
      <Dot>Cared for 5–6 patients per shift on a 32-bed unit</Dot>
      <H>Education</H>
      <Row left={<Text style={B}>University of Colorado</Text>} right="2014" />
      <Text>Bachelor of Science in Nursing</Text>
      <H>Licenses & Certifications</H>
      <Dot>Registered Nurse, Colorado Board of Nursing (2014)</Dot>
      <Dot>Certified Emergency Nurse (CEN), BCEN, 2018</Dot>
      <Dot>ACLS, American Heart Association, 2023</Dot>
    </Page>
  </Document>
);

/** Long enough to run onto a second page, with page numbers in the footer. */
export function twoPages(jobs: number) {
  return (
    <Document>
      <Page size="LETTER" style={{ fontFamily: "Fixture Sans", fontSize: 10, padding: 50, paddingBottom: 60 }}>
        <Text style={{ fontSize: 20, ...B }}>Sam Long</Text>
        <Text>sam@example.com</Text>
        <H>Experience</H>
        {Array.from({ length: jobs }, (_, i) => (
          <View key={i} wrap={false} style={{ marginBottom: 6 }}>
            <Row left={<Text style={B}>{`Engineer ${i + 1}, Company ${i + 1}`}</Text>} right={`${2000 + i} – ${2001 + i}`} />
            <Dot>{`Shipped project number ${i + 1} on time and under budget for the whole team`}</Dot>
            <Dot>{`Mentored ${i + 2} engineers through their first year`}</Dot>
          </View>
        ))}
        <Text
          fixed
          style={{ position: "absolute", bottom: 25, left: 0, right: 0, textAlign: "center", fontSize: 9 }}
          render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`}
        />
      </Page>
    </Document>
  );
}
