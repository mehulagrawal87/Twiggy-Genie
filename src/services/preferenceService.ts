import { getSupabaseAdmin } from "@/lib/supabase";
import type { PreferenceSummary, UserProfile } from "@/lib/types";
import { evaluateDishSafety } from "./guardrails";
import { hydrateDish } from "./restaurantService";

export async function getUserPreferences(
  user: UserProfile
): Promise<PreferenceSummary> {
  const supabase = getSupabaseAdmin();
  const { data: orders, error: ordErr } = await supabase
    .from("orders")
    .select("id, restaurant_id, status, restaurants(name), order_items(dish_id, dish_name, quantity)")
    .eq("user_id", user.id)
    .neq("status", "CANCELLED")
    .order("placed_at", { ascending: false })
    .limit(50);

  if (ordErr) {
    throw new Error(`Failed loading user preferences: ${ordErr.message}`);
  }

  if (!orders || orders.length === 0) {
    return {
      total_orders: 0,
      usual_restaurant: null,
      favorite_dishes: [],
    };
  }

  const restCounts = new Map<string, { name: string; count: number }>();
  const dishCounts = new Map<
    string,
    { dish_name: string; restaurant_id: string; restaurant_name: string; count: number }
  >();

  for (const order of orders) {
    const restId = String(order.restaurant_id);
    const restObj = Array.isArray(order.restaurants)
      ? order.restaurants[0]
      : order.restaurants;
    const restName = restObj ? String(restObj.name) : restId;

    const prevRest = restCounts.get(restId);
    restCounts.set(restId, {
      name: restName,
      count: (prevRest?.count ?? 0) + 1,
    });

    const items = Array.isArray(order.order_items) ? order.order_items : [];
    for (const item of items) {
      const dishId = String(item.dish_id);
      const prevDish = dishCounts.get(dishId);
      dishCounts.set(dishId, {
        dish_name: String(item.dish_name),
        restaurant_id: restId,
        restaurant_name: restName,
        count: (prevDish?.count ?? 0) + Number(item.quantity),
      });
    }
  }

  const sortedRestaurants = Array.from(restCounts.entries()).sort(
    (a, b) => b[1].count - a[1].count
  );
  const topRest = sortedRestaurants[0];

  const dishIds = Array.from(dishCounts.keys());
  const { data: liveDishes } =
    dishIds.length > 0
      ? await supabase.from("dishes").select("*").in("id", dishIds)
      : { data: [] };

  const liveMap = new Map((liveDishes ?? []).map((d) => [String(d.id), hydrateDish(d)]));

  const favoriteDishes = Array.from(dishCounts.entries())
    .map(([dishId, info]) => {
      const dish = liveMap.get(dishId);
      if (!dish) return null;
      if (!evaluateDishSafety(user, dish).is_safe_for_user) return null;
      return {
        dish_id: dishId,
        dish_name: info.dish_name,
        restaurant_id: info.restaurant_id,
        restaurant_name: info.restaurant_name,
        times_ordered: info.count,
        price: dish.price,
      };
    })
    .filter((d): d is NonNullable<typeof d> => d !== null)
    .sort((a, b) => b.times_ordered - a.times_ordered)
    .slice(0, 5);

  return {
    total_orders: orders.length,
    usual_restaurant: topRest
      ? {
          restaurant_id: topRest[0],
          restaurant_name: topRest[1].name,
          order_count: topRest[1].count,
        }
      : null,
    favorite_dishes: favoriteDishes,
  };
}
