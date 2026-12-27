import crypto from "node:crypto";
import { z } from "zod";
import {
  extractRequestToken,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/lib/auth";
import {
  DomainError,
  UnauthorizedError,
  ValidationError,
} from "@/lib/errors";
import { CITY_COORDINATES } from "@/lib/eta";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  CITIES,
  dietSchema,
  type City,
  type Diet,
  type UserProfile,
} from "@/lib/types";
import { normalizeAllergens } from "./guardrails";

const CITY_ALIASES: Record<string, City> = {
  bengaluru: "Bengaluru",
  bangalore: "Bengaluru",
  mumbai: "Mumbai",
  bombay: "Mumbai",
  delhi: "Delhi",
  "new delhi": "Delhi",
  hyderabad: "Hyderabad",
  pune: "Pune",
  chennai: "Chennai",
  madras: "Chennai",
};

export function normalizeCity(raw: string): City {
  const key = raw.trim().toLowerCase();
  const matched = CITY_ALIASES[key];
  if (!matched) {
    throw new ValidationError(
      `Unsupported city "${raw}". Supported cities: ${CITIES.join(", ")}`
    );
  }
  return matched;
}

export function hydrateUserProfile(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id),
    email: String(row.email),
    name: String(row.name),
    city: row.city as City,
    address: String(row.address),
    lat: Number(row.lat),
    lng: Number(row.lng),
    diet: row.diet as Diet,
    allergens: Array.isArray(row.allergens)
      ? row.allergens.map((a) => String(a))
      : [],
    default_budget:
      row.default_budget === null || row.default_budget === undefined
        ? null
        : Number(row.default_budget),
    is_eval: Boolean(row.is_eval),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}

export const signupInputSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(6, "Password must be at least 6 characters"),
  name: z.string().trim().min(1).max(80).default("Twiggy User"),
  city: z.string().trim().min(1),
  address: z.string().trim().min(3).max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: dietSchema.default("veg"),
  allergens: z.array(z.string()).default([]),
  default_budget: z.number().int().positive().nullable().optional(),
});

export const loginInputSchema = z.object({
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  password: z.string().min(1),
});

export const evalTokenInputSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string()).optional().default([]),
  city: z.string().trim().min(1),
  budget: z.number().int().positive().nullable().optional(),
  address: z.string().trim().min(3).max(240).optional(),
});

async function issueTokenForUser(
  userId: string,
  kind: "session" | "mcp" | "eval",
  ttlDays = 7
): Promise<string> {
  const supabase = getSupabaseAdmin();
  const prefix =
    kind === "eval" ? "tg_eval" : kind === "mcp" ? "tg_mcp" : "tg_sess";
  const rawToken = generateOpaqueToken(prefix);
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(
    Date.now() + ttlDays * 24 * 60 * 60 * 1000
  ).toISOString();

  const { error } = await supabase.from("api_tokens").insert({
    user_id: userId,
    token_hash: tokenHash,
    kind,
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Failed storing API token: ${error.message}`);
  }
  return rawToken;
}

export async function signupUser(
  rawInput: z.infer<typeof signupInputSchema>
): Promise<{ user: UserProfile; token: string }> {
  const city = normalizeCity(rawInput.city);
  const coords = CITY_COORDINATES[city];
  const allergens = normalizeAllergens(rawInput.allergens);
  const supabase = getSupabaseAdmin();

  const { data: existing } = await supabase
    .from("users")
    .select("id")
    .eq("email", rawInput.email)
    .maybeSingle();

  if (existing) {
    throw new DomainError(
      "VALIDATION_ERROR",
      "An account with this email already exists",
      409
    );
  }

  const { data: created, error } = await supabase
    .from("users")
    .insert({
      email: rawInput.email,
      password_hash: hashPassword(rawInput.password),
      name: rawInput.name,
      city,
      address: rawInput.address ?? coords.defaultAddress,
      lat: rawInput.lat ?? coords.lat,
      lng: rawInput.lng ?? coords.lng,
      diet: rawInput.diet,
      allergens,
      default_budget: rawInput.default_budget ?? null,
      is_eval: false,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed creating user: ${error?.message}`);
  }

  const user = hydrateUserProfile(created);
  const token = await issueTokenForUser(user.id, "session");
  return { user, token };
}

export async function loginUser(
  rawInput: z.infer<typeof loginInputSchema>
): Promise<{ user: UserProfile; token: string }> {
  const supabase = getSupabaseAdmin();
  const { data: row, error } = await supabase
    .from("users")
    .select("*")
    .eq("email", rawInput.email)
    .maybeSingle();

  if (error) {
    throw new Error(`Login lookup failed: ${error.message}`);
  }
  if (
    !row ||
    !row.password_hash ||
    !verifyPassword(rawInput.password, String(row.password_hash))
  ) {
    throw new UnauthorizedError("Invalid email or password");
  }

  const user = hydrateUserProfile(row);
  const token = await issueTokenForUser(user.id, "session");
  return { user, token };
}

export async function createEvalUserAndToken(
  rawInput: z.infer<typeof evalTokenInputSchema>
): Promise<{ token: string; user: UserProfile }> {
  const city = normalizeCity(rawInput.city);
  const coords = CITY_COORDINATES[city];
  const allergens = normalizeAllergens(rawInput.allergens);
  const email = `eval_${crypto.randomUUID()}@twiggy.local`;
  const supabase = getSupabaseAdmin();

  const { data: created, error } = await supabase
    .from("users")
    .insert({
      email,
      password_hash: null,
      name: `Eval User (${rawInput.diet})`,
      city,
      address: rawInput.address ?? coords.defaultAddress,
      lat: coords.lat,
      lng: coords.lng,
      diet: rawInput.diet,
      allergens,
      default_budget: rawInput.budget ?? null,
      is_eval: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed creating eval user: ${error?.message}`);
  }

  const user = hydrateUserProfile(created);
  const token = await issueTokenForUser(user.id, "eval");
  return { token, user };
}

export async function createGuestUserAndSession(cityRaw = "Bengaluru"): Promise<{
  user: UserProfile;
  token: string;
}> {
  const city = normalizeCity(cityRaw);
  const coords = CITY_COORDINATES[city];
  const email = `guest_${crypto.randomUUID()}@twiggy.local`;
  const supabase = getSupabaseAdmin();

  const { data: created, error } = await supabase
    .from("users")
    .insert({
      email,
      password_hash: null,
      name: "Guest",
      city,
      address: coords.defaultAddress,
      lat: coords.lat,
      lng: coords.lng,
      diet: "veg",
      allergens: [],
      default_budget: 500,
      is_eval: true,
    })
    .select("*")
    .single();

  if (error || !created) {
    throw new Error(`Failed creating guest session: ${error?.message}`);
  }

  const user = hydrateUserProfile(created);
  const token = await issueTokenForUser(user.id, "session");
  return { user, token };
}

export async function createMcpTokenForUser(userId: string): Promise<string> {
  return issueTokenForUser(userId, "mcp", 30);
}

export async function resolveUserByToken(rawToken: string): Promise<UserProfile> {
  if (!rawToken || rawToken.trim().length < 10) {
    throw new UnauthorizedError("Invalid authentication token");
  }

  const supabase = getSupabaseAdmin();
  const tokenHash = hashToken(rawToken.trim());

  const { data: tokenRow, error } = await supabase
    .from("api_tokens")
    .select("user_id, expires_at, users(*)")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) {
    throw new Error(`Token lookup failed: ${error.message}`);
  }
  if (!tokenRow) {
    throw new UnauthorizedError("Invalid or revoked token");
  }

  if (
    tokenRow.expires_at &&
    new Date(String(tokenRow.expires_at)).getTime() < Date.now()
  ) {
    throw new UnauthorizedError("Token has expired");
  }

  const userObj = Array.isArray(tokenRow.users)
    ? tokenRow.users[0]
    : tokenRow.users;
  if (!userObj) {
    throw new UnauthorizedError("User associated with token no longer exists");
  }

  return hydrateUserProfile(userObj as Record<string, unknown>);
}

export async function requireAuthenticatedUser(
  req: Request
): Promise<UserProfile> {
  const token = extractRequestToken(req);
  if (!token) {
    throw new UnauthorizedError(
      "Missing authentication token (Bearer header or session cookie)"
    );
  }
  return resolveUserByToken(token);
}

export async function revokeToken(rawToken: string): Promise<void> {
  const supabase = getSupabaseAdmin();
  const tokenHash = hashToken(rawToken.trim());
  await supabase.from("api_tokens").delete().eq("token_hash", tokenHash);
}
