import { compose } from "@/lib/compose";
import { composeLetter } from "@/lib/letter";
import type { Item, Profile, Resume } from "@/lib/types";

/*
 * Sam, the person in the home page demo, as a real library run through the app's own compose():
 * the templates and cover letter pages show exactly what the app prints. Sam applies for the
 * marketing lead job at Cedar Coffee Roasters. Everyone and everything here is made up.
 */

const profile: Profile = { name: "Sam Okafor", email: "sam.okafor@example.com", phone: "403-555-0142" };
const base = { tags: [], createdAt: 0 };
const b = (id: string, ...texts: string[]) => texts.map((text, i) => ({ id: `${id}-${i}`, text }));

const items: Item[] = [
  { ...base, kind: "link", id: "in", label: "LinkedIn", url: "https://linkedin.com/in/samokafor" },
  {
    ...base,
    kind: "summary",
    id: "sum",
    label: "Marketing",
    text: "Marketing coordinator with five years of growing audiences for local retail and live events. I write the emails, run the events and read the numbers that come back.",
  },
  {
    ...base,
    kind: "experience",
    id: "mkt",
    role: "Marketing Coordinator",
    org: "Larch & Pine Outfitters",
    location: "Calgary, AB",
    start: "2022-03",
    end: null,
    bullets: b(
      "mkt",
      "Grew the email newsletter from 8,000 to 31,000 subscribers",
      "Ran 14 in-store events with over 2,000 guests",
      "Managed a $40,000 paid social budget across Meta and TikTok",
      "Built a weekly sales dashboard in Looker Studio for 6 store managers",
    ),
  },
  {
    ...base,
    kind: "experience",
    id: "fest",
    role: "Events Assistant",
    org: "Ridgeline Folk Festival",
    location: "Canmore, AB",
    start: "2020-04",
    end: "2022-02",
    bullets: b("fest", "Scheduled 120 volunteers across 3 stages and 4 days", "Negotiated 18 vendor contracts, 12% under budget"),
  },
  {
    ...base,
    kind: "experience",
    id: "cafe",
    role: "Barista",
    org: "Analog Coffee",
    location: "Calgary, AB",
    start: "2017-09",
    end: "2020-03",
    bullets: b("cafe", "Trained 9 new staff on espresso and the till", "Ran the shop's Instagram, from 400 to 5,600 followers"),
  },
  {
    ...base,
    kind: "project",
    id: "zine",
    name: "Darkroom",
    subtitle: "A quarterly photo zine",
    start: "2019-01",
    end: "2021-06",
    bullets: b("zine", "Edited and laid out 6 issues of 300 copies each, sold through 4 local shops"),
  },
  { ...base, kind: "skill", id: "s1", name: "Mailchimp", group: "Marketing" },
  { ...base, kind: "skill", id: "s2", name: "Meta Ads", group: "Marketing" },
  { ...base, kind: "skill", id: "s3", name: "Canva", group: "Marketing" },
  { ...base, kind: "skill", id: "s4", name: "Copywriting", group: "Marketing" },
  { ...base, kind: "skill", id: "s5", name: "Looker Studio", group: "Data" },
  { ...base, kind: "skill", id: "s6", name: "Excel", group: "Data" },
  { ...base, kind: "skill", id: "s7", name: "Vendor contracts", group: "Events" },
  { ...base, kind: "skill", id: "s8", name: "Volunteer scheduling", group: "Events" },
  {
    ...base,
    kind: "education",
    id: "edu",
    school: "University of Calgary",
    degree: "Bachelor of Commerce",
    major: "Marketing",
    location: "Calgary, AB",
    start: "2016-09",
    end: "2020-04",
    bullets: [],
  },
];

const resume: Pick<Resume, "picks" | "sections" | "hideContact" | "letter"> = {
  picks: Object.fromEntries(items.map((i) => [i.id, { by: "ai" as const }])),
  sections: ["experience", "project", "skill", "education"],
  letter: {
    to: "Hiring team\nCedar Coffee Roasters",
    greeting: "Dear Hiring Team,",
    body: [
      "I'm applying for the Marketing Lead role at Cedar Coffee Roasters. I've spent five years growing audiences for a local outdoor retailer and a folk festival, and I started out behind an espresso machine, so a roaster with its own cafés is where I'd most like to put that to work.",
      "At Larch & Pine Outfitters I grew our email newsletter from 8,000 to 31,000 subscribers and ran 14 in-store events with over 2,000 guests. Your post asks for someone who can run both the email program and the events calendar: that's been my job for the last three years, along with a $40,000 paid social budget on Meta and TikTok.",
      "Before that I trained new baristas at Analog Coffee and ran the shop's Instagram, which grew from 400 to 5,600 followers. I know how a café's week runs, and which posts actually bring people through the door.",
      "I'd welcome the chance to talk about what you have planned for the new roastery. Thank you for your time.",
    ].join("\n\n"),
    closing: "Sincerely,",
  },
};

const state = { profile, items };

export const SAM_RESUME = compose(state, resume);
// A fixed date: the page is built once, and "today" would go stale.
export const SAM_LETTER = composeLetter(state, resume, new Date("2026-12-11T12:00:00Z"));
