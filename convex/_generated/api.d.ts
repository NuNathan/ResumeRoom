/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as ai from "../ai.js";
import type * as aiCost from "../aiCost.js";
import type * as aiFit from "../aiFit.js";
import type * as aiLog from "../aiLog.js";
import type * as aiPlan from "../aiPlan.js";
import type * as aiPrompt from "../aiPrompt.js";
import type * as aiRun from "../aiRun.js";
import type * as auth from "../auth.js";
import type * as billing from "../billing.js";
import type * as emailAccounts from "../emailAccounts.js";
import type * as http from "../http.js";
import type * as items from "../items.js";
import type * as library from "../library.js";
import type * as model from "../model.js";
import type * as packs from "../packs.js";
import type * as repairs from "../repairs.js";
import type * as resumes from "../resumes.js";
import type * as users from "../users.js";
import type * as validators from "../validators.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  ai: typeof ai;
  aiCost: typeof aiCost;
  aiFit: typeof aiFit;
  aiLog: typeof aiLog;
  aiPlan: typeof aiPlan;
  aiPrompt: typeof aiPrompt;
  aiRun: typeof aiRun;
  auth: typeof auth;
  billing: typeof billing;
  emailAccounts: typeof emailAccounts;
  http: typeof http;
  items: typeof items;
  library: typeof library;
  model: typeof model;
  packs: typeof packs;
  repairs: typeof repairs;
  resumes: typeof resumes;
  users: typeof users;
  validators: typeof validators;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authGoogle: import("@convex-dev/auth/components/google/_generated/component.js").ComponentApi<"authGoogle">;
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  stripe: import("@convex-dev/stripe/_generated/component.js").ComponentApi<"stripe">;
};
