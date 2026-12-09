import type { AppState, Item, ItemOf, Profile, Resume } from "@/lib/types";

/* Small builders for client-side library data, so tests say only what matters to them. */

let n = 0;
const id = (p: string) => `${p}_${++n}`;
const base = () => ({ id: id("i"), tags: [] as string[], createdAt: 0 });
const lines = (texts: string[]) => texts.map((text) => ({ id: id("b"), text }));

export function experience(over: Partial<ItemOf<"experience">> & { lines?: string[] } = {}): ItemOf<"experience"> {
  const { lines: l = ["Did a thing"], ...rest } = over;
  return { ...base(), kind: "experience", role: "Engineer", org: "Acme", start: "2020-01", end: null, bullets: lines(l), ...rest };
}

export function project(over: Partial<ItemOf<"project">> & { lines?: string[] } = {}): ItemOf<"project"> {
  const { lines: l = [], ...rest } = over;
  return { ...base(), kind: "project", name: "Side project", bullets: lines(l), ...rest };
}

export function education(over: Partial<ItemOf<"education">> = {}): ItemOf<"education"> {
  return { ...base(), kind: "education", degree: "B.S. Computer Science", school: "State University", bullets: [], ...over };
}

export const skill = (name: string, group = "Languages"): ItemOf<"skill"> => ({ ...base(), kind: "skill", name, group });
export const link = (label: string, url: string): ItemOf<"link"> => ({ ...base(), kind: "link", label, url });
export const summary = (text: string, label = "Main"): ItemOf<"summary"> => ({ ...base(), kind: "summary", label, text });
export const certification = (over: Partial<ItemOf<"certification">> = {}): ItemOf<"certification"> => ({
  ...base(),
  kind: "certification",
  name: "AWS Cloud Practitioner",
  issuer: "Amazon",
  ...over,
});
export const achievement = (over: Partial<ItemOf<"achievement">> = {}): ItemOf<"achievement"> => ({
  ...base(),
  kind: "achievement",
  title: "First place",
  ...over,
});
export const volunteering = (over: Partial<ItemOf<"volunteering">> = {}): ItemOf<"volunteering"> => ({
  ...base(),
  kind: "volunteering",
  role: "Mentor",
  org: "Code Club",
  start: "2019-01",
  end: null,
  bullets: [],
  ...over,
});

export function profile(over: Partial<Profile> = {}): Profile {
  return { name: "Alex Kim", headline: "Engineer", email: "alex@example.com", phone: "555-0100", addresses: [], ...over };
}

export function resumeOf(items: Item[], over: Partial<Resume> = {}): Resume {
  return {
    id: id("r"),
    title: "Resume",
    target: { role: "", company: "", posting: "" },
    picks: Object.fromEntries(items.map((i) => [i.id, { by: "you" as const }])),
    template: "classic",
    paper: "letter",
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

export function appState(items: Item[], over: Partial<AppState> = {}): AppState {
  return {
    account: { email: "alex@example.com", signUpMethod: "emailPassword" },
    profile: profile(),
    items,
    resumes: [],
    ...over,
  };
}
