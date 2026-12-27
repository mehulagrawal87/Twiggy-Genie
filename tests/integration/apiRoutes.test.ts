import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as guestAuthPost } from "@/app/api/auth/guest/route";
import { DELETE as cartDelete, GET as cartGet } from "@/app/api/cart/route";
import {
  GET as groupGet,
  POST as groupPost,
  PUT as groupPut,
} from "@/app/api/group/route";
import {
  PATCH as cartItemsPatch,
  POST as cartItemsPost,
} from "@/app/api/cart/items/route";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { POST as cancelOrderPost } from "@/app/api/orders/[id]/cancel/route";
import { GET as orderGet } from "@/app/api/orders/[id]/route";
import { GET as orderStreamGet } from "@/app/api/orders/[id]/stream/route";
import { POST as previewOrderPost } from "@/app/api/orders/preview/route";
import { GET as ordersGet, POST as ordersPost } from "@/app/api/orders/route";
import { GET as preferencesGet } from "@/app/api/preferences/route";
import { GET as menuGet } from "@/app/api/restaurants/[id]/menu/route";
import { GET as restaurantsGet } from "@/app/api/restaurants/route";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveUserByToken } from "@/services/authService";

describe("commerce REST API routes", () => {
  const supabase = getSupabaseAdmin();
  let token = "";
  let userId = "";

  beforeAll(async () => {
    const res = await evalTokenPost(
      new Request("http://localhost/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "jain",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 1500,
        }),
      })
    );
    const json = (await res.json()) as { token: string };
    token = json.token;
    const user = await resolveUserByToken(token);
    userId = user.id;
  });

  afterAll(async () => {
    if (userId) {
      await supabase.from("users").delete().eq("id", userId);
    }
  });

  function authedHeaders(extra?: Record<string, string>) {
    return {
      Authorization: `Bearer ${token}`,
      ...extra,
    };
  }

  it("enforces auth, restaurant search filters, safe menu, and guardrail HTTP errors", async () => {
    const unauthedCart = await cartGet(new Request("http://localhost/api/cart"));
    expect(unauthedCart.status).toBe(401);

    const searchRes = await restaurantsGet(
      new Request(
        "http://localhost/api/restaurants?city=Bengaluru&open_only=true&max_eta=45",
        { headers: authedHeaders() }
      )
    );
    expect(searchRes.status).toBe(200);
    const searchJson = (await searchRes.json()) as {
      restaurants: Array<{
        id: string;
        is_open: boolean;
        estimated_eta_minutes: number;
      }>;
    };
    expect(searchJson.restaurants.length).toBeGreaterThan(0);
    for (const r of searchJson.restaurants) {
      expect(r.is_open).toBe(true);
      expect(r.estimated_eta_minutes).toBeLessThanOrEqual(45);
    }

    const firstRestId = searchJson.restaurants[0].id;
    const menuRes = await menuGet(
      new Request(`http://localhost/api/restaurants/${firstRestId}/menu`, {
        headers: authedHeaders(),
      }),
      { params: Promise.resolve({ id: firstRestId }) }
    );
    expect(menuRes.status).toBe(200);
    const menuJson = (await menuRes.json()) as {
      dishes: Array<{
        id: string;
        veg_type: string;
        jain_friendly: boolean;
        allergens: string[];
        is_safe_for_user: boolean;
      }>;
    };
    expect(menuJson.dishes.length).toBeGreaterThan(0);
    for (const d of menuJson.dishes) {
      expect(d.veg_type).toBe("veg");
      expect(d.jain_friendly).toBe(true);
      expect(d.allergens).not.toContain("peanut");
      expect(d.is_safe_for_user).toBe(true);
    }

    // Closed restaurant trap returns 422 RESTAURANT_CLOSED
    const { data: closedRest } = await supabase
      .from("restaurants")
      .select("id")
      .eq("is_open", false)
      .limit(1)
      .single();
    const { data: closedDish } = await supabase
      .from("dishes")
      .select("id")
      .eq("restaurant_id", closedRest!.id)
      .limit(1)
      .single();

    const closedAddRes = await cartItemsPost(
      new Request("http://localhost/api/cart/items", {
        method: "POST",
        headers: authedHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ dish_id: closedDish!.id, quantity: 1 }),
      })
    );
    expect(closedAddRes.status).toBe(422);
    const closedErr = (await closedAddRes.json()) as { error: { code: string } };
    expect(closedErr.error.code).toBe("RESTAURANT_CLOSED");
  });

  it("completes cart -> preview -> place -> preferences -> SSE stream -> cancel via REST", async () => {
    const { data: safeDish } = await supabase
      .from("dishes")
      .select("id, restaurants!inner(is_open)")
      .eq("veg_type", "veg")
      .eq("jain_friendly", true)
      .eq("allergens", "{}")
      .eq("restaurants.is_open", true)
      .lte("price", 400)
      .limit(1)
      .single();

    const addRes = await cartItemsPost(
      new Request("http://localhost/api/cart/items", {
        method: "POST",
        headers: authedHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ dish_id: safeDish!.id, quantity: 1 }),
      })
    );
    expect(addRes.status).toBe(200);

    const patchRes = await cartItemsPatch(
      new Request("http://localhost/api/cart/items", {
        method: "PATCH",
        headers: authedHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ dish_id: safeDish!.id, quantity: 2 }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchedJson = (await patchRes.json()) as {
      cart: { item_count: number };
    };
    expect(patchedJson.cart.item_count).toBe(2);

    const previewRes = await previewOrderPost(
      new Request("http://localhost/api/orders/preview", {
        method: "POST",
        headers: authedHeaders(),
      })
    );
    expect(previewRes.status).toBe(200);
    const previewJson = (await previewRes.json()) as {
      preview: { confirmation_id: string };
    };

    const placeRes = await ordersPost(
      new Request("http://localhost/api/orders", {
        method: "POST",
        headers: authedHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({
          confirmation_id: previewJson.preview.confirmation_id,
        }),
      })
    );
    expect(placeRes.status).toBe(201);
    const placeJson = (await placeRes.json()) as {
      order: { id: string; status: string };
    };
    const orderId = placeJson.order.id;
    expect(placeJson.order.status).toBe("PLACED");

    const listRes = await ordersGet(
      new Request("http://localhost/api/orders", { headers: authedHeaders() })
    );
    expect(listRes.status).toBe(200);

    const singleRes = await orderGet(
      new Request(`http://localhost/api/orders/${orderId}`, {
        headers: authedHeaders(),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(singleRes.status).toBe(200);

    // G2 Preferences reflects the placed order
    const prefRes = await preferencesGet(
      new Request("http://localhost/api/preferences", {
        headers: authedHeaders(),
      })
    );
    expect(prefRes.status).toBe(200);
    const prefJson = (await prefRes.json()) as {
      preferences: { total_orders: number; usual_restaurant: unknown };
    };
    expect(prefJson.preferences.total_orders).toBeGreaterThanOrEqual(1);
    expect(prefJson.preferences.usual_restaurant).not.toBeNull();

    // G3 SSE live tracking emits initial event: order chunk
    const abortCtrl = new AbortController();
    const sseRes = await orderStreamGet(
      new Request(`http://localhost/api/orders/${orderId}/stream`, {
        headers: authedHeaders(),
        signal: abortCtrl.signal,
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toContain("text/event-stream");
    const reader = sseRes.body!.getReader();
    const firstChunk = await reader.read();
    const text = new TextDecoder().decode(firstChunk.value);
    expect(text).toContain("event: order");
    expect(text).toContain(orderId);
    abortCtrl.abort();
    await reader.cancel();

    // Cancel order & clear cart endpoint smoke
    const cancelRes = await cancelOrderPost(
      new Request(`http://localhost/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: authedHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ reason: "REST test complete" }),
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(cancelRes.status).toBe(200);
    const cancelJson = (await cancelRes.json()) as {
      order: { status: string };
    };
    expect(cancelJson.order.status).toBe("CANCELLED");

    const delCartRes = await cartDelete(
      new Request("http://localhost/api/cart", {
        method: "DELETE",
        headers: authedHeaders(),
      })
    );
    expect(delCartRes.status).toBe(200);
  });

  it("creates guest sessions via POST /api/auth/guest and searches restaurants by dish keyword", async () => {
    const guestRes = await guestAuthPost(
      new Request("http://localhost/api/auth/guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: "Bengaluru" }),
      })
    );
    expect(guestRes.status).toBe(201);
    const guestJson = (await guestRes.json()) as {
      user: { id: string; city: string };
    };
    expect(guestJson.user.city).toBe("Bengaluru");
    expect(guestRes.headers.get("set-cookie")).toContain("twiggy_session=");

    try {
      const paneerSearch = await restaurantsGet(
        new Request(
          "http://localhost/api/restaurants?city=Bengaluru&q=Paneer",
          { headers: authedHeaders() }
        )
      );
      expect(paneerSearch.status).toBe(200);
      const paneerJson = (await paneerSearch.json()) as {
        count: number;
      };
      expect(paneerJson.count).toBeGreaterThan(0);

      // Group order link lets friends add safe dishes to the host cart while enforcing host guardrails
      const { data: safeDish } = await supabase
        .from("dishes")
        .select("id, restaurants!inner(is_open)")
        .eq("veg_type", "veg")
        .eq("jain_friendly", true)
        .eq("allergens", "{}")
        .eq("restaurants.is_open", true)
        .lte("price", 300)
        .limit(1)
        .single();

      const inviteRes = await groupPost(
        new Request("http://localhost/api/group", {
          method: "POST",
          headers: authedHeaders(),
        })
      );
      expect(inviteRes.status).toBe(200);
      const { invite_token } = (await inviteRes.json()) as {
        invite_token: string;
      };

      const friendAddRes = await groupPut(
        new Request("http://localhost/api/group", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invite: invite_token,
            dish_id: safeDish!.id,
            quantity: 1,
          }),
        })
      );
      expect(friendAddRes.status).toBe(200);

      const groupViewRes = await groupGet(
        new Request(
          `http://localhost/api/group?invite=${encodeURIComponent(invite_token)}`
        )
      );
      expect(groupViewRes.status).toBe(200);
      const groupView = (await groupViewRes.json()) as {
        cart: { item_count: number };
      };
      expect(groupView.cart.item_count).toBe(1);

      await cartDelete(
        new Request("http://localhost/api/cart", {
          method: "DELETE",
          headers: authedHeaders(),
        })
      );
    } finally {
      await supabase.from("users").delete().eq("id", guestJson.user.id);
    }
  });
});
