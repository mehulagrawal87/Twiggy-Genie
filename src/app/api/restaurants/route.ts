import { NextResponse } from "next/server";
import { extractRequestToken } from "@/lib/auth";
import { handleApiError } from "@/lib/http";
import { citySchema } from "@/lib/types";
import { normalizeCity, resolveUserByToken } from "@/services/authService";
import { searchRestaurants } from "@/services/restaurantService";

function parseOptionalNumber(val: string | null): number | undefined {
  if (!val) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(req: Request) {
  try {
    const token = extractRequestToken(req);
    const user = token ? await resolveUserByToken(token) : undefined;

    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? undefined;
    const rawCity = url.searchParams.get("city");
    const city = rawCity
      ? citySchema.parse(normalizeCity(rawCity))
      : undefined;
    const cuisine = url.searchParams.get("cuisine") ?? undefined;
    const vegOnly = url.searchParams.get("veg_only") === "true";
    const openOnly = url.searchParams.get("open_only") === "true";
    const maxPrice = parseOptionalNumber(url.searchParams.get("max_price"));
    const maxEta = parseOptionalNumber(url.searchParams.get("max_eta"));
    const minRating = parseOptionalNumber(url.searchParams.get("min_rating"));
    const limit = parseOptionalNumber(url.searchParams.get("limit"));

    const restaurants = await searchRestaurants({
      user,
      q,
      city,
      cuisine,
      vegOnly,
      openOnly,
      maxPrice,
      maxEta,
      minRating,
      limit,
    });

    return NextResponse.json({
      count: restaurants.length,
      restaurants,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
