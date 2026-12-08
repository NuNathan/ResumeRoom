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

export type Address = {
  id: string;
  /** Only you see this, e.g. "Mom's place". Optional. */
  label: string;
  /** What prints on the resume: a city and state, or a full street address. */
  text: string;
};

export type Profile = {
  name: string;
  headline: string;
  email: string;
  phone: string;
  addresses: Address[];
  /** The address new resumes use. Falls back to the first one. */
  defaultAddressId?: string;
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
  /** Which of your addresses prints on this resume. Undefined: your default. Null: none. */
  addressId?: string | null;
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
