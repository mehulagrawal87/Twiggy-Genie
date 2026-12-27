import { z } from "zod";
import { NotFoundError } from "@/lib/errors";
import { CITY_COORDINATES } from "@/lib/eta";
import { getSupabaseAdmin } from "@/lib/supabase";
import { dietSchema, type UserProfile } from "@/lib/types";
import { hydrateUserProfile, normalizeCity } from "./authService";
import { normalizeAllergens } from "./guardrails";

export const updateProfileInputSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  city: z.string().trim().min(1).optional(),
  address: z.string().trim().min(3).max(240).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: dietSchema.optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().int().positive().nullable().optional(),
});

export async function getProfile(userId: string): Promise<UserProfile> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed loading profile: ${error.message}`);
  }
  if (!data) {
    throw new NotFoundError("User profile not found");
  }
  return hydrateUserProfile(data);
}

export async function updateProfile(
  userId: string,
  input: z.infer<typeof updateProfileInputSchema>
): Promise<UserProfile> {
  const current = await getProfile(userId);
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (input.name !== undefined) patch.name = input.name;
  if (input.diet !== undefined) patch.diet = input.diet;
  if (input.allergens !== undefined) {
    patch.allergens = normalizeAllergens(input.allergens);
  }
  if (input.default_budget !== undefined) {
    patch.default_budget = input.default_budget;
  }
  if (input.address !== undefined) {
    patch.address = input.address;
  }

  if (input.city !== undefined) {
    const city = normalizeCity(input.city);
    patch.city = city;
    if (city !== current.city) {
      const coords = CITY_COORDINATES[city];
      if (input.lat === undefined) patch.lat = coords.lat;
      if (input.lng === undefined) patch.lng = coords.lng;
      if (input.address === undefined) patch.address = coords.defaultAddress;
    }
  }
  if (input.lat !== undefined) patch.lat = input.lat;
  if (input.lng !== undefined) patch.lng = input.lng;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("users")
    .update(patch)
    .eq("id", userId)
    .select("*")
    .single();

  if (error || !data) {
    throw new Error(`Failed updating profile: ${error?.message}`);
  }

  return hydrateUserProfile(data);
}
