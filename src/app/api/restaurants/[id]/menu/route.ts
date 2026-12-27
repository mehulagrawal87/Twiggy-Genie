import { NextResponse } from "next/server";
import { extractRequestToken } from "@/lib/auth";
import { handleApiError } from "@/lib/http";
import { vegTypeSchema } from "@/lib/types";
import { resolveUserByToken } from "@/services/authService";
import { getMenu } from "@/services/restaurantService";

function parseOptionalNumber(val: string | null): number | undefined {
  if (!val) return undefined;
  const num = Number(val);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const token = extractRequestToken(req);
    const user = token ? await resolveUserByToken(token) : undefined;
    const { id } = await context.params;

    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? undefined;
    const rawVegType = url.searchParams.get("veg_type");
    const vegType = rawVegType ? vegTypeSchema.parse(rawVegType) : undefined;
    const jainFriendly = url.searchParams.get("jain_friendly") === "true";
    const includeUnsafe = url.searchParams.get("include_unsafe") === "true";
    const maxSpice = parseOptionalNumber(url.searchParams.get("max_spice"));
    const maxPrice = parseOptionalNumber(url.searchParams.get("max_price"));

    const result = await getMenu({
      user,
      restaurantId: id,
      q,
      vegType,
      jainFriendly,
      maxSpice,
      maxPrice,
      includeUnsafe,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
