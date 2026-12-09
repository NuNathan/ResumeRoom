export type Bullet = { id: string; text: string };

/** Month string in the form "YYYY-MM". `null` end dates mean "present". */
export type Month = string;

type Base = { id: string; tags: string[]; createdAt: number };

export type ExperienceItem = Base & {
  kind: "experience";
  role: string;
  org: string;
  location?: string;
  start: Month;
  end: Month | null;
  bullets: Bullet[];
};

export type VolunteeringItem = Base & {
  kind: "volunteering";
  role: string;
  org: string;
  location?: string;
  start: Month;
  end: Month | null;
  bullets: Bullet[];
};

export type ProjectItem = Base & {
  kind: "project";
  name: string;
  subtitle?: string;
  url?: string;
  start?: Month;
  end?: Month | null;
  bullets: Bullet[];
};

export type EducationItem = Base & {
  kind: "education";
  school: string;
  degree: string;
  location?: string;
  start?: Month;
  end?: Month | null;
  bullets: Bullet[];
};

export type SkillItem = Base & { kind: "skill"; name: string; group: string };

export type LinkItem = Base & { kind: "link"; label: string; url: string };

export type CertificationItem = Base & {
  kind: "certification";
  name: string;
  issuer: string;
  date?: Month;
  url?: string;
};

export type AchievementItem = Base & {
  kind: "achievement";
  title: string;
  issuer?: string;
  date?: Month;
  detail?: string;
};

export type SummaryItem = Base & { kind: "summary"; label: string; text: string };

export type Item =
  | ExperienceItem
  | VolunteeringItem
  | ProjectItem
  | EducationItem
  | SkillItem
  | LinkItem
  | CertificationItem
  | AchievementItem
  | SummaryItem;

export type ItemKind = Item["kind"];

export type ItemOf<K extends ItemKind> = Extract<Item, { kind: K }>;

/** Kinds that print as their own section, rather than in the header. */
export type SectionKind = Exclude<ItemKind, "summary" | "link">;

export type Profile = {
  name: string;
  email: string;
  phone: string;
};

/** A cover letter for one job application. The date prints as the day it's shown or downloaded. */
export type CoverLetter = {
  /** Who it's addressed to, one line each: a name, a team, the company. Optional. */
  to: string;
  /** "Dear Hiring Manager," */
  greeting: string;
  /** Paragraphs, separated by blank lines. */
  body: string;
  /** "Sincerely," Your name prints under it. */
  closing: string;
};

export type PickedBy = "you" | "ai";

export type Pick = {
  by: PickedBy;
  /** Selected bullet ids. Undefined means every bullet. */
  bullets?: string[];
  /** Why AI picked it, shown next to the item. */
  reason?: string;
};

export type Template = "classic" | "modern" | "compact";
export type Paper = "letter" | "a4";

export type Resume = {
  id: string;
  title: string;
  target: { role: string; company: string; posting: string };
  picks: Record<string, Pick>;
  template: Template;
  paper: Paper;
  /**
   * The order its sections print in. Undefined, or missing some, follows SECTION_ORDER.
   * Summary and links aren't sections: they print in the header.
   */
  sections?: SectionKind[];
  /** The cover letter for this application, if one's been started. */
  letter?: CoverLetter;
  createdAt: number;
  updatedAt: number;
};

/** How the signed-in person signs in. */
export type Account = { email: string | null; signUpMethod: "emailPassword" | "google" | null };

export type AppState = {
  account: Account;
  profile: Profile;
  items: Item[];
  /** Most recently edited first. */
  resumes: Resume[];
  /** Resume whose picks new hand-picked resumes start from. */
  defaultResumeId?: string | null;
};
