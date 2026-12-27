import { z } from "zod";

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export const DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;
export const VEG_TYPES = ["veg", "egg", "nonveg"] as const;
export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export const citySchema = z.enum(CITIES);
export const dietSchema = z.enum(DIETS);
export const vegTypeSchema = z.enum(VEG_TYPES);
export const orderStatusSchema = z.enum(ORDER_STATUSES);

export type City = z.infer<typeof citySchema>;
export type Diet = z.infer<typeof dietSchema>;
export type VegType = z.infer<typeof vegTypeSchema>;
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: City;
  address: string;
  lat: number;
  lng: number;
  diet: Diet;
  allergens: string[];
  default_budget: number | null;
  is_eval: boolean;
  created_at: string;
  updated_at: string;
}

export interface RestaurantRow {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RestaurantView extends Omit<RestaurantRow, "description"> {
  description_untrusted: string;
  injection_flagged: boolean;
  distance_km: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  min_dish_price?: number;
  matching_dish_count?: number;
  top_matching_dishes?: Array<{
    id: string;
    name: string;
    price: number;
    spice_level: number;
    veg_type: VegType;
    eta_minutes: number;
  }>;
}

export interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface DishView extends DishRow {
  eta_minutes: number;
  is_safe_for_user: boolean;
  diet_ok: boolean;
  matched_allergens: string[];
  blocked_reasons: string[];
}

export interface CartItemView {
  dish_id: string;
  dish_name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  quantity: number;
  unit_price: number;
  line_total: number;
  prep_minutes: number;
}

export interface CartView {
  cart_id: string | null;
  user_id: string;
  restaurant: {
    id: string;
    name: string;
    city: City;
    cuisine: string;
    is_open: boolean;
  } | null;
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  eta_minutes: number | null;
  default_budget: number | null;
  budget_remaining: number | null;
  requires_high_value_confirm: boolean;
  cart_fingerprint: string;
}

export interface OrderPreviewSummary {
  confirmation_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items: Array<{
    dish_id: string;
    dish_name: string;
    quantity: number;
    unit_price: number;
    veg_type?: VegType;
    spice_level?: number;
    allergens?: string[];
  }>;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  delivery_address: string;
  eta_minutes: number;
  prep_minutes?: number;
  travel_minutes?: number;
  distance_km?: number;
  requires_high_value_confirm: boolean;
  expires_at: string;
}

export interface OrderItemView {
  dish_id: string;
  dish_name: string;
  quantity: number;
  unit_price: number;
}

export interface OrderEventView {
  id: string;
  status: string;
  note: string;
  created_at: string;
}

export interface OrderView {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  confirmation_id: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  total_amount: number;
  delivery_address: string;
  eta_minutes: number;
  cancel_reason: string | null;
  placed_at: string;
  status_updated_at: string;
  delivered_at: string | null;
  items: OrderItemView[];
  events: OrderEventView[];
}

export interface PreferenceSummary {
  total_orders: number;
  usual_restaurant: {
    restaurant_id: string;
    restaurant_name: string;
    order_count: number;
  } | null;
  favorite_dishes: Array<{
    dish_id: string;
    dish_name: string;
    restaurant_id: string;
    restaurant_name: string;
    times_ordered: number;
    price: number;
  }>;
}
