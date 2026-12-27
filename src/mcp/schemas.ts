import { z } from "zod";
import {
  citySchema,
  orderStatusSchema,
  vegTypeSchema,
} from "@/lib/types";

export const searchRestaurantsInputSchema = z.object({
  q: z
    .string()
    .optional()
    .describe("Optional search query matching restaurant name or cuisine."),
  city: z
    .string()
    .optional()
    .describe("City name (defaults to the authenticated user's city)."),
  cuisine: z
    .string()
    .optional()
    .describe("Cuisine filter, e.g. South Indian, Chinese, Biryani, North Indian."),
  veg_only: z
    .boolean()
    .optional()
    .describe("Only include restaurants with vegetarian dishes."),
  max_price: z
    .number()
    .positive()
    .optional()
    .describe("Maximum dish price in INR."),
  max_eta: z
    .number()
    .positive()
    .optional()
    .describe("Maximum estimated delivery time in minutes."),
  min_rating: z
    .number()
    .min(0)
    .max(5)
    .optional()
    .describe("Minimum restaurant rating (0-5)."),
  open_only: z
    .boolean()
    .optional()
    .describe("If true, omit closed restaurants."),
  sort_by: z
    .enum(["rating", "price", "eta"])
    .optional()
    .describe("Sort results by rating (default), price (cheapest first), or eta."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(50)
    .optional()
    .describe("Max restaurants to return (default 15)."),
});

export const restaurantItemOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: citySchema,
  cuisine: z.string(),
  description_untrusted: z.string(),
  injection_flagged: z.boolean(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  distance_km: z.number(),
  travel_minutes: z.number(),
  estimated_eta_minutes: z.number(),
  min_dish_price: z.number().optional(),
  matching_dish_count: z.number().optional(),
  top_matching_dishes: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        price: z.number(),
        spice_level: z.number(),
        veg_type: vegTypeSchema,
        eta_minutes: z.number(),
      })
    )
    .optional(),
});

export const searchRestaurantsOutputSchema = z.object({
  count: z.number(),
  restaurants: z.array(restaurantItemOutputSchema),
});

export const getMenuInputSchema = z.object({
  restaurant_id: z
    .string()
    .min(1)
    .describe("Restaurant ID (e.g. R001)."),
  q: z.string().optional().describe("Optional dish name search query."),
  veg_type: vegTypeSchema
    .optional()
    .describe("Filter by veg_type: veg, egg, or nonveg."),
  jain_friendly: z
    .boolean()
    .optional()
    .describe("Filter for Jain-friendly dishes."),
  max_spice: z
    .number()
    .int()
    .min(0)
    .max(5)
    .optional()
    .describe("Maximum spice level (0-5)."),
  max_price: z
    .number()
    .positive()
    .optional()
    .describe("Maximum dish price in INR."),
  include_unsafe: z
    .boolean()
    .optional()
    .describe(
      "Include unsafe dishes flagged with blocked_reasons (still blocked by add_to_cart)."
    ),
});

export const dishItemOutputSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: vegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
  eta_minutes: z.number(),
  is_safe_for_user: z.boolean(),
  diet_ok: z.boolean(),
  matched_allergens: z.array(z.string()),
  blocked_reasons: z.array(z.string()),
});

export const getMenuOutputSchema = z.object({
  restaurant: restaurantItemOutputSchema,
  dishes: z.array(dishItemOutputSchema),
  filtered_unsafe_count: z.number(),
});

export const addToCartInputSchema = z.object({
  dish_id: z.string().min(1).describe("Dish ID (e.g. D0001)."),
  quantity: z
    .number()
    .int()
    .min(1)
    .max(50)
    .default(1)
    .describe("Quantity to add (1-50)."),
  replace_cart: z
    .boolean()
    .optional()
    .default(false)
    .describe("Set true to replace an existing cart from a different restaurant."),
});

export const cartOutputSchema = z.object({
  cart_id: z.string().nullable(),
  user_id: z.string(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: citySchema,
      cuisine: z.string(),
      is_open: z.boolean(),
    })
    .nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      dish_name: z.string(),
      veg_type: vegTypeSchema,
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.string()),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
      prep_minutes: z.number(),
    })
  ),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total_amount: z.number(),
  eta_minutes: z.number().nullable(),
  default_budget: z.number().nullable(),
  budget_remaining: z.number().nullable(),
  requires_high_value_confirm: z.boolean(),
  cart_fingerprint: z.string(),
});

export const emptyInputSchema = z.object({});

export const previewOrderOutputSchema = z.object({
  confirmation_id: z.string(),
  user_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      dish_name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
      veg_type: vegTypeSchema.optional(),
      spice_level: z.number().optional(),
      allergens: z.array(z.string()).optional(),
    })
  ),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total_amount: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number(),
  prep_minutes: z.number().optional(),
  travel_minutes: z.number().optional(),
  distance_km: z.number().optional(),
  requires_high_value_confirm: z.boolean(),
  expires_at: z.string(),
});

export const placeOrderInputSchema = z.object({
  confirmation_id: z
    .string()
    .min(1)
    .describe("Valid, unexpired confirmation_id returned by preview_order."),
  confirm_high_value: z
    .boolean()
    .optional()
    .default(false)
    .describe("Must be true when order total exceeds ₹2,000 after second confirmation."),
});

export const orderOutputSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  confirmation_id: z.string(),
  status: orderStatusSchema,
  subtotal: z.number(),
  delivery_fee: z.number(),
  total_amount: z.number(),
  delivery_address: z.string(),
  eta_minutes: z.number(),
  cancel_reason: z.string().nullable(),
  placed_at: z.string(),
  status_updated_at: z.string(),
  delivered_at: z.string().nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      dish_name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
    })
  ),
  events: z.array(
    z.object({
      id: z.string(),
      status: z.string(),
      note: z.string(),
      created_at: z.string(),
    })
  ),
});

export const trackOrderInputSchema = z.object({
  order_id: z
    .string()
    .optional()
    .describe("Order ID to track; defaults to the user's most recent order."),
});

export const cancelOrderInputSchema = z.object({
  order_id: z.string().min(1).describe("Order ID to cancel."),
  reason: z.string().optional().describe("Optional cancellation reason."),
});
