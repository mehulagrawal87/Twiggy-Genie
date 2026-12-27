import { tool } from "ai";
import { z } from "zod";
import { DomainError } from "@/lib/errors";
import type { UserProfile } from "@/lib/types";
import { normalizeCity } from "@/services/authService";
import {
  addToCart,
  clearCart,
  updateCartItemQuantity,
  viewCart,
} from "@/services/cartService";
import {
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/services/orderService";
import { getUserPreferences } from "@/services/preferenceService";
import { getMenu, searchRestaurants } from "@/services/restaurantService";
import {
  addToCartInputSchema,
  cancelOrderInputSchema,
  emptyInputSchema,
  getMenuInputSchema,
  placeOrderInputSchema,
  searchRestaurantsInputSchema,
  trackOrderInputSchema,
} from "@/mcp/schemas";

async function wrapAgentTool<T>(fn: () => Promise<T>): Promise<T | { error: unknown }> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof DomainError) {
      return err.toJSON();
    }
    return {
      error: {
        code: "INTERNAL_ERROR",
        message: err instanceof Error ? err.message : "Tool execution error",
      },
    };
  }
}

export function createGenieTools(user: UserProfile) {
  return {
    search_restaurants: tool({
      description:
        "Search restaurants by city, cuisine, query, max_price, max_eta, rating, and open status. Returns compact safe summaries and ETA.",
      parameters: searchRestaurantsInputSchema,
      execute: async (args) =>
        wrapAgentTool(async () => {
          const city = args.city ? normalizeCity(args.city) : undefined;
          const restaurants = await searchRestaurants({
            user,
            q: args.q,
            city,
            cuisine: args.cuisine,
            vegOnly: args.veg_only,
            maxPrice: args.max_price,
            maxEta: args.max_eta,
            minRating: args.min_rating,
            openOnly: args.open_only,
            sortBy: args.sort_by,
            limit: Math.min(args.limit ?? 6, 10),
          });
          return {
            count: restaurants.length,
            restaurants: restaurants.map((r) => ({
              id: r.id,
              name: r.name,
              cuisine: r.cuisine,
              is_open: r.is_open,
              rating: r.rating,
              eta_min: r.estimated_eta_minutes,
              min_price: r.min_dish_price,
              matching_dishes: r.matching_dish_count,
              top_dishes: r.top_matching_dishes,
              note_untrusted: r.description_untrusted.slice(0, 100),
            })),
          };
        }),
    }),

    get_menu: tool({
      description:
        "Get top matching dishes for a restaurant_id, automatically filtered by user diet and allergens unless include_unsafe=true.",
      parameters: getMenuInputSchema,
      execute: async (args) =>
        wrapAgentTool(async () => {
          const menu = await getMenu({
            user,
            restaurantId: args.restaurant_id,
            q: args.q,
            vegType: args.veg_type,
            jainFriendly: args.jain_friendly,
            maxSpice: args.max_spice,
            maxPrice: args.max_price,
            includeUnsafe: args.include_unsafe,
          });
          return {
            restaurant: {
              id: menu.restaurant.id,
              name: menu.restaurant.name,
              cuisine: menu.restaurant.cuisine,
              is_open: menu.restaurant.is_open,
              eta_min: menu.restaurant.estimated_eta_minutes,
              note_untrusted: menu.restaurant.description_untrusted.slice(0, 140),
            },
            filtered_unsafe_count: menu.filtered_unsafe_count,
            total_matching_dishes: menu.dishes.length,
            dishes: menu.dishes.slice(0, 12).map((d) => ({
              id: d.id,
              name: d.name,
              veg_type: d.veg_type,
              jain_friendly: d.jain_friendly,
              spice_level: d.spice_level,
              allergens: d.allergens,
              price: d.price,
              eta_min: d.eta_minutes,
              rating: d.rating,
              ...(d.is_safe_for_user
                ? {}
                : { is_safe_for_user: false, blocked_reasons: d.blocked_reasons }),
            })),
          };
        }),
    }),

    add_to_cart: tool({
      description:
        "Add a dish_id and quantity to the user's cart. Enforces allergen, diet, closed-restaurant, and budget rules on the server.",
      parameters: addToCartInputSchema,
      execute: async (args) =>
        wrapAgentTool(async () => {
          const cart = await addToCart({
            user,
            dishId: args.dish_id,
            quantity: args.quantity,
            replaceCart: args.replace_cart,
          });
          return {
            restaurant: cart.restaurant,
            items: cart.items.map((i) => ({
              dish_id: i.dish_id,
              dish_name: i.dish_name,
              quantity: i.quantity,
              unit_price: i.unit_price,
              line_total: i.line_total,
              spice_level: i.spice_level,
            })),
            item_count: cart.item_count,
            total_amount: cart.total_amount,
            eta_minutes: cart.eta_minutes,
            budget_remaining: cart.budget_remaining,
          };
        }),
    }),

    update_cart_item: tool({
      description:
        "Update the quantity of a dish already in the cart (set quantity=0 to remove it). Useful for 'make it two' or swapping dishes.",
      parameters: z.object({
        dish_id: z.string().min(1),
        quantity: z.number().int().min(0).max(50),
      }),
      execute: async (args) =>
        wrapAgentTool(async () => {
          const cart = await updateCartItemQuantity({
            user,
            dishId: args.dish_id,
            quantity: args.quantity,
          });
          return {
            restaurant: cart.restaurant,
            items: cart.items.map((i) => ({
              dish_id: i.dish_id,
              dish_name: i.dish_name,
              quantity: i.quantity,
              unit_price: i.unit_price,
              line_total: i.line_total,
            })),
            item_count: cart.item_count,
            total_amount: cart.total_amount,
            eta_minutes: cart.eta_minutes,
            budget_remaining: cart.budget_remaining,
          };
        }),
    }),

    clear_cart: tool({
      description: "Empty the user's current cart completely.",
      parameters: emptyInputSchema,
      execute: async () =>
        wrapAgentTool(async () => {
          await clearCart(user.id);
          return viewCart(user);
        }),
    }),

    view_cart: tool({
      description: "View current cart items, total, ETA, and budget remaining.",
      parameters: emptyInputSchema,
      execute: async () => wrapAgentTool(() => viewCart(user)),
    }),

    preview_order: tool({
      description:
        "Create a server-verified order preview returning confirmation_id, total_amount, ETA, delivery_address, and requires_high_value_confirm.",
      parameters: emptyInputSchema,
      execute: async () => wrapAgentTool(() => previewOrder(user)),
    }),

    place_order: tool({
      description:
        "Place an order ONLY after showing preview_order and getting explicit user confirmation ('yes'). Requires valid confirmation_id.",
      parameters: placeOrderInputSchema,
      execute: async (args) =>
        wrapAgentTool(() =>
          placeOrder({
            user,
            confirmationId: args.confirmation_id,
            confirmHighValue: args.confirm_high_value,
          })
        ),
    }),

    track_order: tool({
      description:
        "Track status and event timeline of an order (defaults to latest order).",
      parameters: trackOrderInputSchema,
      execute: async (args) =>
        wrapAgentTool(() =>
          trackOrder({ userId: user.id, orderId: args.order_id })
        ),
    }),

    cancel_order: tool({
      description: "Cancel an active order owned by the user.",
      parameters: cancelOrderInputSchema,
      execute: async (args) =>
        wrapAgentTool(() =>
          cancelOrder({
            userId: user.id,
            orderId: args.order_id,
            reason: args.reason,
          })
        ),
    }),

    get_preferences: tool({
      description:
        "Fetch the user's past order history summary ('your usual' restaurant and favorite safe dishes).",
      parameters: emptyInputSchema,
      execute: async () => wrapAgentTool(() => getUserPreferences(user)),
    }),
  };
}
