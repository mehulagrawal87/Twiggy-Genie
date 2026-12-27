import { afterAll, describe, expect, it } from "vitest";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { POST as signupPost } from "@/app/api/auth/signup/route";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { GET as profileGet, PATCH as profilePatch } from "@/app/api/profile/route";
import { SESSION_COOKIE_NAME } from "@/lib/auth";
import { NotFoundError, UnauthorizedError } from "@/lib/errors";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveUserByToken } from "@/services/authService";
import { addToCart, viewCart } from "@/services/cartService";
import {
  cancelOrder,
  listOrders,
  placeOrder,
  previewOrder,
  trackOrder,
} from "@/services/orderService";

describe("auth, /api/eval/token, and per-user isolation", () => {
  const supabase = getSupabaseAdmin();
  const createdUserIds: string[] = [];

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await supabase.from("users").delete().in("id", createdUserIds);
    }
  });

  it("creates isolated eval users via POST /api/eval/token and isolates carts/orders", async () => {
    const reqA = new Request("http://localhost/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "jain",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 800,
      }),
    });
    const resA = await evalTokenPost(reqA);
    expect(resA.status).toBe(200);
    const jsonA = (await resA.json()) as { token: string };
    expect(typeof jsonA.token).toBe("string");
    expect(jsonA.token.length).toBeGreaterThan(20);

    const reqB = new Request("http://localhost/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "nonveg",
        allergens: [],
        city: "Mumbai",
        budget: 1200,
      }),
    });
    const resB = await evalTokenPost(reqB);
    expect(resB.status).toBe(200);
    const jsonB = (await resB.json()) as { token: string };

    const userA = await resolveUserByToken(jsonA.token);
    const userB = await resolveUserByToken(jsonB.token);
    createdUserIds.push(userA.id, userB.id);

    expect(userA.id).not.toBe(userB.id);
    expect(userA.diet).toBe("jain");
    expect(userA.allergens).toEqual(["peanut"]);
    expect(userA.city).toBe("Bengaluru");
    expect(userA.default_budget).toBe(800);

    // Find a safe Jain allergen-free dish at an open restaurant under ₹800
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

    await addToCart({
      user: userA,
      dishId: String(safeDish!.id),
      quantity: 1,
    });

    // User B cannot see User A's cart
    const cartA = await viewCart(userA);
    const cartB = await viewCart(userB);
    expect(cartA.items).toHaveLength(1);
    expect(cartB.items).toHaveLength(0);

    const previewA = await previewOrder(userA);
    const orderA = await placeOrder({
      user: userA,
      confirmationId: previewA.confirmation_id,
    });

    // User B cannot list, track, or cancel User A's order
    expect(await listOrders(userB.id)).toHaveLength(0);
    await expect(
      trackOrder({ userId: userB.id, orderId: orderA.id })
    ).rejects.toThrow(NotFoundError);
    await expect(
      cancelOrder({ userId: userB.id, orderId: orderA.id })
    ).rejects.toThrow(NotFoundError);

    // Cleanup order nicely
    await cancelOrder({ userId: userA.id, orderId: orderA.id });
  });

  it("supports signup, login, profile GET/PATCH, and logout token revocation", async () => {
    const email = `web_${Date.now()}@twiggy.test`;
    const signupReq = new Request("http://localhost/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password: "password123",
        name: "Asha",
        city: "Pune",
        address: "Lane 5, Koregaon Park, Pune",
        diet: "veg",
        allergens: ["dairy"],
        default_budget: 650,
      }),
    });

    const signupRes = await signupPost(signupReq);
    expect(signupRes.status).toBe(201);
    const signupJson = (await signupRes.json()) as { user: { id: string } };
    createdUserIds.push(signupJson.user.id);

    const setCookie = signupRes.headers.get("set-cookie") ?? "";
    const cookieMatch = setCookie.match(
      new RegExp(`${SESSION_COOKIE_NAME}=([^;]+)`)
    );
    expect(cookieMatch).not.toBeNull();
    const sessionToken = decodeURIComponent(cookieMatch![1]);

    // Profile GET using cookie
    const profRes = await profileGet(
      new Request("http://localhost/api/profile", {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}` },
      })
    );
    expect(profRes.status).toBe(200);

    // Profile PATCH updates city -> coords + diet + allergens
    const patchRes = await profilePatch(
      new Request("http://localhost/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}`,
        },
        body: JSON.stringify({
          diet: "eggetarian",
          allergens: ["peanuts", "soy"],
          city: "Chennai",
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchedJson = (await patchRes.json()) as {
      profile: { city: string; diet: string; allergens: string[] };
    };
    expect(patchedJson.profile.city).toBe("Chennai");
    expect(patchedJson.profile.diet).toBe("eggetarian");
    expect(patchedJson.profile.allergens).toEqual(["peanut", "soy"]);

    // Logout revokes session token
    const logoutRes = await logoutPost(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${sessionToken}` },
      })
    );
    expect(logoutRes.status).toBe(200);
    await expect(resolveUserByToken(sessionToken)).rejects.toThrow(
      UnauthorizedError
    );

    // Login works again
    const loginRes = await loginPost(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password: "password123" }),
      })
    );
    expect(loginRes.status).toBe(200);
  });
});
