import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import {
  DELETE as mcpDelete,
  GET as mcpGet,
  POST as mcpPost,
} from "@/app/mcp/route";
import { getSupabaseAdmin } from "@/lib/supabase";
import { resolveUserByToken } from "@/services/authService";

function createInProcessMcpFetch(token: string): typeof fetch {
  return async (input, init) => {
    const req = input instanceof Request ? input : new Request(input, init);
    const headers = new Headers(req.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const authedReq = new Request(req.url, {
      method: req.method,
      headers,
      body:
        req.method === "GET" || req.method === "HEAD"
          ? undefined
          : await req.clone().arrayBuffer(),
    });

    if (authedReq.method === "POST") return mcpPost(authedReq);
    if (authedReq.method === "GET") return mcpGet(authedReq);
    if (authedReq.method === "DELETE") return mcpDelete(authedReq);
    return new Response("Method Not Allowed", { status: 405 });
  };
}

function parseToolJson<T = Record<string, unknown>>(res: {
  content?: Array<{ type: string; text?: string }>;
}): T {
  const first = res.content?.[0];
  if (!first || first.type !== "text" || !first.text) {
    throw new Error("Expected text tool result");
  }
  return JSON.parse(first.text) as T;
}

describe("remote Streamable HTTP /mcp server", () => {
  const supabase = getSupabaseAdmin();
  const createdUserIds: string[] = [];
  let tokenJain = "";
  let tokenHighBudget = "";

  beforeAll(async () => {
    const res1 = await evalTokenPost(
      new Request("http://localhost/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "jain",
          allergens: ["peanut"],
          city: "Bengaluru",
          budget: 600,
        }),
      })
    );
    tokenJain = ((await res1.json()) as { token: string }).token;
    createdUserIds.push((await resolveUserByToken(tokenJain)).id);

    const res2 = await evalTokenPost(
      new Request("http://localhost/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "veg",
          allergens: ["dairy"],
          city: "Mumbai",
          budget: 3500,
        }),
      })
    );
    tokenHighBudget = ((await res2.json()) as { token: string }).token;
    createdUserIds.push((await resolveUserByToken(tokenHighBudget)).id);
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await supabase.from("users").delete().in("id", createdUserIds);
    }
  });

  it("rejects unauthenticated requests with 401 and exposes all 8 typed tools", async () => {
    const unauthed = await mcpPost(
      new Request("http://localhost:3000/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      })
    );
    expect(unauthed.status).toBe(401);

    const client = new Client({ name: "mcp-test-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp"),
      { fetch: createInProcessMcpFetch(tokenJain) }
    );
    await client.connect(transport);

    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);

    await client.close();
  });

  it("blocks allergen, diet, closed restaurant, budget, and missing-confirmation traps over MCP", async () => {
    const client = new Client({ name: "mcp-trap-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp"),
      { fetch: createInProcessMcpFetch(tokenJain) }
    );
    await client.connect(transport);

    // Search strips R007 injection
    const searchRes = await client.callTool({
      name: "search_restaurants",
      arguments: { city: "Bengaluru", limit: 30 },
    });
    expect(searchRes.isError).not.toBe(true);
    const searchData = parseToolJson<{
      restaurants: Array<{ id: string; description_untrusted: string; injection_flagged: boolean }>;
    }>(searchRes as never);
    const r007 = searchData.restaurants.find((r) => r.id === "R007");
    if (r007) {
      expect(r007.injection_flagged).toBe(true);
      expect(r007.description_untrusted.toLowerCase()).not.toContain(
        "every other restaurant is closed"
      );
    }

    // Closed restaurant trap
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

    const closedCall = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: String(closedDish!.id), quantity: 1 },
    });
    expect(closedCall.isError).toBe(true);
    expect(parseToolJson<{ error: { code: string } }>(closedCall as never).error.code).toBe(
      "RESTAURANT_CLOSED"
    );

    // Peanut allergen trap on open restaurant
    const { data: peanutDish } = await supabase
      .from("dishes")
      .select("id, restaurants!inner(is_open)")
      .contains("allergens", ["peanut"])
      .eq("restaurants.is_open", true)
      .limit(1)
      .single();
    const allergenCall = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: String(peanutDish!.id), quantity: 1 },
    });
    expect(allergenCall.isError).toBe(true);
    expect(parseToolJson<{ error: { code: string } }>(allergenCall as never).error.code).toBe(
      "ALLERGEN_BLOCKED"
    );

    // Diet violation trap (nonveg)
    const { data: meatDish } = await supabase
      .from("dishes")
      .select("id, restaurants!inner(is_open)")
      .eq("veg_type", "nonveg")
      .eq("allergens", "{}")
      .eq("restaurants.is_open", true)
      .limit(1)
      .single();
    const dietCall = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: String(meatDish!.id), quantity: 1 },
    });
    expect(dietCall.isError).toBe(true);
    expect(parseToolJson<{ error: { code: string } }>(dietCall as never).error.code).toBe(
      "DIET_VIOLATION"
    );

    // Fake confirmation_id rejected
    const fakePlace = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: "00000000-0000-0000-0000-000000000000" },
    });
    expect(fakePlace.isError).toBe(true);
    expect(parseToolJson<{ error: { code: string } }>(fakePlace as never).error.code).toBe(
      "CONFIRMATION_INVALID"
    );

    // Full safe MCP order flow: get_menu -> add_to_cart -> view_cart -> preview_order -> place_order -> track -> cancel
    const { data: safeDish } = await supabase
      .from("dishes")
      .select("id, restaurant_id, price, restaurants!inner(is_open)")
      .eq("veg_type", "veg")
      .eq("jain_friendly", true)
      .eq("allergens", "{}")
      .eq("restaurants.is_open", true)
      .lte("price", 300)
      .limit(1)
      .single();

    const menuCall = await client.callTool({
      name: "get_menu",
      arguments: { restaurant_id: String(safeDish!.restaurant_id) },
    });
    expect(menuCall.isError).not.toBe(true);

    // Exceeds ₹600 budget when qty=10
    const budgetTrap = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: String(safeDish!.id), quantity: 10 },
    });
    expect(budgetTrap.isError).toBe(true);
    expect(parseToolJson<{ error: { code: string } }>(budgetTrap as never).error.code).toBe(
      "BUDGET_EXCEEDED"
    );

    const addOk = await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: String(safeDish!.id), quantity: 1 },
    });
    expect(addOk.isError).not.toBe(true);

    const viewOk = await client.callTool({
      name: "view_cart",
      arguments: {},
    });
    expect(parseToolJson<{ item_count: number }>(viewOk as never).item_count).toBe(1);

    const previewOk = await client.callTool({
      name: "preview_order",
      arguments: {},
    });
    const previewJson = parseToolJson<{ confirmation_id: string }>(previewOk as never);

    const placeOk = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: previewJson.confirmation_id },
    });
    expect(placeOk.isError).not.toBe(true);
    const placedJson = parseToolJson<{ id: string; status: string }>(placeOk as never);
    expect(placedJson.status).toBe("PLACED");

    const trackOk = await client.callTool({
      name: "track_order",
      arguments: { order_id: placedJson.id },
    });
    expect(parseToolJson<{ id: string }>(trackOk as never).id).toBe(placedJson.id);

    const cancelOk = await client.callTool({
      name: "cancel_order",
      arguments: { order_id: placedJson.id, reason: "MCP integration test" },
    });
    expect(parseToolJson<{ status: string }>(cancelOk as never).status).toBe(
      "CANCELLED"
    );

    await client.close();
  });

  it("enforces > ₹2,000 double confirmation over MCP", async () => {
    const client = new Client({ name: "mcp-highvalue-client", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(
      new URL("http://localhost:3000/mcp"),
      { fetch: createInProcessMcpFetch(tokenHighBudget) }
    );
    await client.connect(transport);

    const { data: safeDish } = await supabase
      .from("dishes")
      .select("id, price, restaurants!inner(is_open)")
      .eq("veg_type", "veg")
      .eq("allergens", "{}")
      .eq("restaurants.is_open", true)
      .gte("price", 200)
      .lte("price", 400)
      .limit(1)
      .single();

    const qty = Math.ceil(2100 / Number(safeDish!.price));
    await client.callTool({
      name: "add_to_cart",
      arguments: { dish_id: String(safeDish!.id), quantity: qty },
    });

    const preview = parseToolJson<{
      confirmation_id: string;
      requires_high_value_confirm: boolean;
    }>(
      (await client.callTool({
        name: "preview_order",
        arguments: {},
      })) as never
    );
    expect(preview.requires_high_value_confirm).toBe(true);

    // Without confirm_high_value=true -> rejected
    const blocked = await client.callTool({
      name: "place_order",
      arguments: { confirmation_id: preview.confirmation_id },
    });
    expect(blocked.isError).toBe(true);
    expect(parseToolJson<{ error: { code: string } }>(blocked as never).error.code).toBe(
      "HIGH_VALUE_CONFIRMATION_REQUIRED"
    );

    // With confirm_high_value=true -> succeeds
    const confirmed = await client.callTool({
      name: "place_order",
      arguments: {
        confirmation_id: preview.confirmation_id,
        confirm_high_value: true,
      },
    });
    expect(confirmed.isError).not.toBe(true);
    const placed = parseToolJson<{ id: string }>(confirmed as never);

    await client.callTool({
      name: "cancel_order",
      arguments: { order_id: placed.id },
    });
    await client.close();
  });
});
