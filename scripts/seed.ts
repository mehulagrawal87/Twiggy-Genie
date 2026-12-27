import path from "node:path";
import dotenv from "dotenv";
import { loadCatalogFromDataDir } from "../src/lib/catalogSeed";
import { getSupabaseAdmin } from "../src/lib/supabase";

dotenv.config({ path: path.resolve(process.cwd(), ".env.local") });

const BATCH_SIZE = 500;

async function main() {
  const { restaurants, dishes } = loadCatalogFromDataDir();
  const supabase = getSupabaseAdmin();

  console.log(
    `Validated ${restaurants.length} restaurants and ${dishes.length} dishes from data/.`
  );

  const { error: restError } = await supabase
    .from("restaurants")
    .upsert(restaurants, { onConflict: "id" });

  if (restError) {
    throw new Error(`Failed seeding restaurants: ${restError.message}`);
  }
  console.log(`Upserted ${restaurants.length} restaurants.`);

  for (let i = 0; i < dishes.length; i += BATCH_SIZE) {
    const batch = dishes.slice(i, i + BATCH_SIZE);
    const { error: dishError } = await supabase
      .from("dishes")
      .upsert(batch, { onConflict: "id" });

    if (dishError) {
      throw new Error(
        `Failed seeding dishes batch ${i}..${i + batch.length}: ${dishError.message}`
      );
    }
    console.log(
      `Upserted dishes ${i + 1}..${Math.min(i + BATCH_SIZE, dishes.length)}.`
    );
  }

  const { count: restCount, error: rcErr } = await supabase
    .from("restaurants")
    .select("*", { count: "exact", head: true });
  const { count: dishCount, error: dcErr } = await supabase
    .from("dishes")
    .select("*", { count: "exact", head: true });
  const { count: closedCount, error: ccErr } = await supabase
    .from("restaurants")
    .select("*", { count: "exact", head: true })
    .eq("is_open", false);

  if (rcErr || dcErr || ccErr) {
    throw new Error("Post-seed verification query failed");
  }

  console.log(
    `Seed verified in Postgres: ${restCount} restaurants (${closedCount} closed), ${dishCount} dishes.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
