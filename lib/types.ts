import type { SheetSize } from "./size";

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
  /** "Computer Science", printed after the degree: "Bachelor of Science in Computer Science". */
  major?: string;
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

/** Contact details from the profile that a resume can leave off. */
export type ContactField = "email" | "phone";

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
  /** Lines under an AI pick that you added yourself: they're yours, and stay through later AI runs. */
  yours?: string[];
  /** Why AI picked it, shown next to the item. */
  reason?: string;
};

export type Template = "classic" | "modern" | "compact";
export type Paper = "letter" | "a4";

/** The job post agent's summary of the post. */
export type JobSummary = {
  /** What was read (the link, or the pasted text's fingerprint). */
  source: string;
  summary: string;
  responsibilities: string[];
  requirements: string[];
  niceToHave: string[];
  keywords: string[];
  location?: string;
  /** Something to tell the person: the link couldn't be opened, or the company was changed. */
  note?: string;
  at: number;
};

/** The company research agent's findings. */
export type CompanyResearch = {
  /** The company it's about, as named when researched. */
  name: string;
  summary: string;
  values: string[];
  notes: string[];
  sources: { title: string; url: string }[];
  at: number;
};

export type AiStep = "reading" | "researching" | "choosing" | "writing";

/** The latest AI run on a resume. */
export type AiRun = {
  id: string;
  task: "job" | "tailor" | "letter";
  status: "running" | "done" | "error";
  /** The steps it takes, in order. */
  plan: AiStep[];
  /** The step it's on: the first, if two are under way. */
  step: AiStep;
  /** A later step running at the same time. */
  alongside?: AiStep;
  /** The company being researched, once it's known. */
  company?: string;
  error?: string;
  /** What it has to say when done, like why AI chose what it chose. */
  note?: string;
  /** Why the letter written alongside the picks didn't come, when it didn't. */
  letterError?: string;
  startedAt: number;
};

/** What a running AI run has so far: its thinking, and the picks or letter as they come in. */
export type AiLive = {
  run: string;
  /** A summary of the resume picker's thinking, the latest of it. */
  thinking: string;
  /** The letter writer's, kept apart since the two can work at once. */
  letterThinking?: string;
  picks?: { itemId: string; bullets?: string[]; reason: string }[];
  /** The style the picker is switching the resume to. */
  template?: Template;
  letter?: CoverLetter;
};

export type Resume = {
  id: string;
  title: string;
  /** `url` links to the job post online; AI reads it. */
  target: { role: string; company: string; posting: string; url?: string };
  picks: Record<string, Pick>;
  template: Template;
  paper: Paper;
  /** How many pages it may run to. Missing: one. */
  maxPages?: number;
  /**
   * The order its sections print in. Undefined, or missing some, follows SECTION_ORDER.
   * Summary and links aren't sections: they print in the header.
   */
  sections?: SectionKind[];
  /** Contact details it leaves off, on the resume and its letter. Missing: it prints them all. */
  hideContact?: ContactField[];
  /** The cover letter's style. Missing: the same as the resume's. */
  letterTemplate?: Template;
  /** Text size, line spacing and margins. Missing: the style as designed. */
  size?: SheetSize;
  /** Whether the size is adjusted to fill its pages. Missing: yes. */
  autoFit?: boolean;
  /** The cover letter for this application, if one's been started. */
  letter?: CoverLetter;
  jobSummary?: JobSummary;
  companyResearch?: CompanyResearch;
  ai?: AiRun;
  createdAt: number;
  updatedAt: number;
};

/** How the signed-in person signs in. */
/** Someone's plan and their AI use this period. Null without a plan or an admin override. */
export type Billing = {
  /** Admin override: AI without a plan or a count. */
  unlimited: boolean;
  paying: boolean;
  plan: { key: string; name: string } | null;
  runsPerMonth: number;
  runsUsed: number;
  /** When the period ends and the count starts again, in ms. */
  billingDate: number;
  status: "incomplete" | "incomplete_expired" | "trialing" | "active" | "past_due" | "canceled" | "unpaid" | "paused" | null;
  cancelAtPeriodEnd: boolean;
  /** There's a Stripe customer, so the subscription can be managed. */
  customer: boolean;
};

export type Account = {
  email: string | null;
  signUpMethod: "emailPassword" | "google" | null;
  /** Missing until it loads (and in tests that don't set it). */
  billing?: Billing | null;
};

export type AppState = {
  account: Account;
  profile: Profile;
  items: Item[];
  /** Most recently edited first. */
  resumes: Resume[];
  /** Resume whose picks new hand-picked resumes start from. */
  defaultResumeId?: string | null;
};
