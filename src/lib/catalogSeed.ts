import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

export const restaurantSeedSchema = z.object({
  id: z.string().regex(/^R\d{3}$/, "Restaurant ID must match R001..R999"),
  name: z.string().min(1),
  city: z.enum([
    "Bengaluru",
    "Mumbai",
    "Delhi",
    "Hyderabad",
    "Pune",
    "Chennai",
  ]),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const dishSeedSchema = z.object({
  id: z.string().regex(/^D\d{4}$/, "Dish ID must match D0001..D9999"),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: z.string().min(1),
  veg_type: z.enum(["veg", "egg", "nonveg"]),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string().trim().toLowerCase()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

export type RestaurantSeed = z.infer<typeof restaurantSeedSchema>;
export type DishSeed = z.infer<typeof dishSeedSchema>;

export function loadCatalogFromDataDir(dataDir?: string): {
  restaurants: RestaurantSeed[];
  dishes: DishSeed[];
} {
  const baseDir = dataDir ?? path.resolve(process.cwd(), "data");
  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(baseDir, "restaurants.json"), "utf8")
  );
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(baseDir, "dishes.json"), "utf8")
  );

  const restaurants = z.array(restaurantSeedSchema).parse(restaurantsRaw);
  const dishes = z.array(dishSeedSchema).parse(dishesRaw);

  const restaurantIds = new Set(restaurants.map((r) => r.id));
  for (const dish of dishes) {
    if (!restaurantIds.has(dish.restaurant_id)) {
      throw new Error(
        `Dish ${dish.id} references unknown restaurant_id ${dish.restaurant_id}`
      );
    }
  }

  return { restaurants, dishes };
}
