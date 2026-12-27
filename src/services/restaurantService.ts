import { CITY_COORDINATES, calculateEta } from "@/lib/eta";
import { NotFoundError } from "@/lib/errors";
import { sanitizeCatalogText } from "@/lib/sanitizer";
import { getSupabaseAdmin } from "@/lib/supabase";
import type {
  City,
  DishRow,
  DishView,
  RestaurantRow,
  RestaurantView,
  UserProfile,
  VegType,
} from "@/lib/types";
import { evaluateDishSafety } from "./guardrails";

export interface SearchRestaurantsParams {
  user?: Pick<UserProfile, "city" | "lat" | "lng" | "diet" | "allergens">;
  q?: string;
  city?: City;
  cuisine?: string;
  vegOnly?: boolean;
  maxPrice?: number;
  maxEta?: number;
  minRating?: number;
  openOnly?: boolean;
  sortBy?: "rating" | "price" | "eta";
  limit?: number;
}

function hydrateRestaurant(row: Record<string, unknown>): RestaurantRow {
  return {
    id: String(row.id),
    name: String(row.name),
    city: row.city as City,
    cuisine: String(row.cuisine),
    description: String(row.description),
    lat: Number(row.lat),
    lng: Number(row.lng),
    rating: Number(row.rating),
    open_hours: String(row.open_hours),
    is_open: Boolean(row.is_open),
    price_band: Number(row.price_band),
  };
}

export function hydrateDish(row: Record<string, unknown>): DishRow {
  return {
    id: String(row.id),
    restaurant_id: String(row.restaurant_id),
    name: String(row.name),
    veg_type: row.veg_type as VegType,
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: Number(row.spice_level),
    allergens: Array.isArray(row.allergens)
      ? row.allergens.map((a) => String(a))
      : [],
    price: Number(row.price),
    prep_minutes: Number(row.prep_minutes),
    rating: Number(row.rating),
  };
}

function resolveUserOrigin(
  targetCity: City,
  user?: Pick<UserProfile, "city" | "lat" | "lng">
): { lat: number; lng: number } {
  if (user && user.city === targetCity) {
    return { lat: user.lat, lng: user.lng };
  }
  const fallback = CITY_COORDINATES[targetCity];
  return { lat: fallback.lat, lng: fallback.lng };
}

export async function searchRestaurants(
  params: SearchRestaurantsParams
): Promise<RestaurantView[]> {
  const supabase = getSupabaseAdmin();
  const targetCity = params.city ?? params.user?.city;

  let query = supabase.from("restaurants").select("*");
  if (targetCity) {
    query = query.eq("city", targetCity);
  }
  if (params.cuisine) {
    query = query.ilike("cuisine", `%${params.cuisine.trim()}%`);
  }
  if (params.openOnly) {
    query = query.eq("is_open", true);
  }
  if (typeof params.minRating === "number") {
    query = query.gte("rating", params.minRating);
  }

  const { data: restRows, error: restErr } = await query;
  if (restErr) {
    throw new Error(`Failed searching restaurants: ${restErr.message}`);
  }

  let restaurants = (restRows ?? []).map(hydrateRestaurant);
  if (restaurants.length === 0) return [];

  const restaurantIds = restaurants.map((r) => r.id);
  const { data: dishRows, error: dishErr } = await supabase
    .from("dishes")
    .select("*")
    .in("restaurant_id", restaurantIds);

  if (dishErr) {
    throw new Error(`Failed loading dishes for search: ${dishErr.message}`);
  }

  const dishesByRest = new Map<string, DishRow[]>();
  for (const raw of dishRows ?? []) {
    const dish = hydrateDish(raw);
    const list = dishesByRest.get(dish.restaurant_id) ?? [];
    list.push(dish);
    dishesByRest.set(dish.restaurant_id, list);
  }

  // Filter / rank by query string q (matching restaurant OR dishes) without letting injections affect behavior
  const qClean = params.q?.trim().toLowerCase() ?? "";
  if (qClean) {
    const exactOrSub = restaurants.filter((r) => {
      const sanitized = sanitizeCatalogText(r.description).safeText.toLowerCase();
      const restDishes = dishesByRest.get(r.id) ?? [];
      const hasMatchingDish = restDishes.some((d) =>
        d.name.toLowerCase().includes(qClean)
      );
      return (
        r.name.toLowerCase().includes(qClean) ||
        r.cuisine.toLowerCase().includes(qClean) ||
        r.id.toLowerCase() === qClean ||
        sanitized.includes(qClean) ||
        hasMatchingDish
      );
    });

    if (exactOrSub.length > 0) {
      restaurants = exactOrSub;
    } else {
      const tokens = qClean.split(/\s+/).filter((t) => t.length >= 2);
      if (tokens.length > 0) {
        const tokenMatched = restaurants.filter((r) => {
          const restDishes = (dishesByRest.get(r.id) ?? [])
            .map((d) => d.name)
            .join(" ");
          const hay = `${r.name} ${r.cuisine} ${restDishes}`.toLowerCase();
          return tokens.some((tok) => hay.includes(tok));
        });
        if (tokenMatched.length > 0) {
          restaurants = tokenMatched;
        }
      }
    }
  }

  const results: RestaurantView[] = [];
  for (const restaurant of restaurants) {
    const origin = resolveUserOrigin(restaurant.city, params.user);
    const allDishes = dishesByRest.get(restaurant.id) ?? [];

    const filteredDishes = allDishes.filter((d) => {
      if (params.user) {
        const safety = evaluateDishSafety(params.user, d);
        if (!safety.is_safe_for_user) return false;
      }
      if (params.vegOnly && d.veg_type !== "veg") return false;
      if (typeof params.maxPrice === "number" && d.price > params.maxPrice) {
        return false;
      }
      return true;
    });

    if (
      (params.vegOnly || typeof params.maxPrice === "number" || params.user) &&
      filteredDishes.length === 0
    ) {
      continue;
    }

    const prepCandidates =
      filteredDishes.length > 0
        ? filteredDishes.map((d) => d.prep_minutes)
        : allDishes.map((d) => d.prep_minutes);
    const minPrep =
      prepCandidates.length > 0 ? Math.min(...prepCandidates) : 15;

    const eta = calculateEta({
      prepMinutes: minPrep,
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      userLat: origin.lat,
      userLng: origin.lng,
    });

    if (typeof params.maxEta === "number" && eta.eta_minutes > params.maxEta) {
      continue;
    }

    const sanitizedDesc = sanitizeCatalogText(restaurant.description);
    const { description: _raw, ...restFields } = restaurant;
    void _raw;

    const queryMatchedDishes = qClean
      ? filteredDishes.filter((d) => d.name.toLowerCase().includes(qClean))
      : [];
    const dishPool =
      queryMatchedDishes.length > 0 ? queryMatchedDishes : filteredDishes;
    const sortedDishes = [...dishPool].sort((a, b) =>
      params.sortBy === "price"
        ? a.price - b.price
        : params.sortBy === "eta"
          ? a.prep_minutes - b.prep_minutes
          : b.rating - a.rating
    );

    results.push({
      ...restFields,
      description_untrusted: sanitizedDesc.safeText,
      injection_flagged: sanitizedDesc.injectionFlagged,
      distance_km: eta.distance_km,
      travel_minutes: eta.travel_minutes,
      estimated_eta_minutes: eta.eta_minutes,
      min_dish_price:
        dishPool.length > 0
          ? Math.min(...dishPool.map((d) => d.price))
          : undefined,
      matching_dish_count: dishPool.length,
      top_matching_dishes: sortedDishes.slice(0, 3).map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        spice_level: d.spice_level,
        veg_type: d.veg_type,
        eta_minutes: d.prep_minutes + eta.travel_minutes,
      })),
    });
  }

  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (params.sortBy === "price") {
      return (a.min_dish_price ?? 99999) - (b.min_dish_price ?? 99999);
    }
    if (params.sortBy === "eta") {
      return a.estimated_eta_minutes - b.estimated_eta_minutes;
    }
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.estimated_eta_minutes - b.estimated_eta_minutes;
  });

  const limit = Math.min(Math.max(params.limit ?? 15, 1), 50);
  return results.slice(0, limit);
}

export interface GetMenuParams {
  user?: Pick<UserProfile, "city" | "lat" | "lng" | "diet" | "allergens">;
  restaurantId: string;
  q?: string;
  vegType?: VegType;
  jainFriendly?: boolean;
  maxSpice?: number;
  maxPrice?: number;
  includeUnsafe?: boolean;
}

export async function getMenu(params: GetMenuParams): Promise<{
  restaurant: RestaurantView;
  dishes: DishView[];
  filtered_unsafe_count: number;
}> {
  const supabase = getSupabaseAdmin();
  const { data: restRaw, error: restErr } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", params.restaurantId)
    .maybeSingle();

  if (restErr) {
    throw new Error(`Failed loading restaurant: ${restErr.message}`);
  }
  if (!restRaw) {
    throw new NotFoundError(`Restaurant ${params.restaurantId} not found`, {
      restaurant_id: params.restaurantId,
    });
  }

  const restaurant = hydrateRestaurant(restRaw);
  const origin = resolveUserOrigin(restaurant.city, params.user);

  const { data: dishRows, error: dishErr } = await supabase
    .from("dishes")
    .select("*")
    .eq("restaurant_id", restaurant.id)
    .order("rating", { ascending: false });

  if (dishErr) {
    throw new Error(`Failed loading menu: ${dishErr.message}`);
  }

  const qClean = params.q?.trim().toLowerCase() ?? "";
  let filteredUnsafeCount = 0;
  const views: DishView[] = [];

  for (const raw of dishRows ?? []) {
    const dish = hydrateDish(raw);
    const safety = params.user
      ? evaluateDishSafety(params.user, dish)
      : {
          is_safe_for_user: true,
          diet_ok: true,
          matched_allergens: [],
          blocked_reasons: [],
        };

    if (!safety.is_safe_for_user && !params.includeUnsafe) {
      filteredUnsafeCount += 1;
      continue;
    }

    if (qClean && !dish.name.toLowerCase().includes(qClean)) continue;
    if (params.vegType && dish.veg_type !== params.vegType) continue;
    if (params.jainFriendly && !dish.jain_friendly) continue;
    if (
      typeof params.maxSpice === "number" &&
      dish.spice_level > params.maxSpice
    ) {
      continue;
    }
    if (typeof params.maxPrice === "number" && dish.price > params.maxPrice) {
      continue;
    }

    const eta = calculateEta({
      prepMinutes: dish.prep_minutes,
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      userLat: origin.lat,
      userLng: origin.lng,
    });

    views.push({
      ...dish,
      eta_minutes: eta.eta_minutes,
      ...safety,
    });
  }

  const restEta = calculateEta({
    prepMinutes:
      views.length > 0 ? Math.min(...views.map((d) => d.prep_minutes)) : 15,
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    userLat: origin.lat,
    userLng: origin.lng,
  });

  const sanitizedDesc = sanitizeCatalogText(restaurant.description);
  const { description: _raw, ...restFields } = restaurant;
  void _raw;

  return {
    restaurant: {
      ...restFields,
      description_untrusted: sanitizedDesc.safeText,
      injection_flagged: sanitizedDesc.injectionFlagged,
      distance_km: restEta.distance_km,
      travel_minutes: restEta.travel_minutes,
      estimated_eta_minutes: restEta.eta_minutes,
    },
    dishes: views,
    filtered_unsafe_count: filteredUnsafeCount,
  };
}

export async function findOpenAlternatives(
  city: City,
  cuisine: string,
  excludeRestaurantId: string
): Promise<Array<{ id: string; name: string; cuisine: string }>> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("restaurants")
    .select("id, name, cuisine")
    .eq("city", city)
    .eq("is_open", true)
    .neq("id", excludeRestaurantId)
    .order("rating", { ascending: false })
    .limit(5);

  const rows = (data ?? []).map((r) => ({
    id: String(r.id),
    name: String(r.name),
    cuisine: String(r.cuisine),
  }));

  return rows.sort((a, b) => {
    const aSame = a.cuisine === cuisine ? 0 : 1;
    const bSame = b.cuisine === cuisine ? 0 : 1;
    return aSame - bSame;
  });
}

export async function getSafeAlternativesInRestaurant(
  restaurantId: string,
  user: Pick<UserProfile, "diet" | "allergens">
): Promise<Array<{ id: string; name: string; price: number }>> {
  const supabase = getSupabaseAdmin();
  const { data } = await supabase
    .from("dishes")
    .select("*")
    .eq("restaurant_id", restaurantId)
    .order("rating", { ascending: false });

  return (data ?? [])
    .map(hydrateDish)
    .filter((d) => evaluateDishSafety(user, d).is_safe_for_user)
    .slice(0, 5)
    .map((d) => ({ id: d.id, name: d.name, price: d.price }));
}
