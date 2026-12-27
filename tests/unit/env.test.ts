import { describe, expect, it } from "vitest";
import { parseEnv } from "@/lib/env";

describe("env validation", () => {
  it("parses valid required configuration with sensible defaults", () => {
    const env = parseEnv({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_example_1234567890",
      AUTH_TOKEN_SECRET: "0123456789abcdef0123456789abcdef",
    });

    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://example.supabase.co");
    expect(env.ORDER_STEP_SECONDS).toBe(8);
    expect(env.LLM_PROVIDER).toBe("google");
  });

  it("rejects missing or invalid URL and short secret without leaking raw keys", () => {
    const badSecret = "tiny";
    expect(() =>
      parseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        SUPABASE_SERVICE_ROLE_KEY: "sb_secret_sensitive_should_not_print",
        AUTH_TOKEN_SECRET: badSecret,
      })
    ).toThrow(/Invalid environment configuration/);

    try {
      parseEnv({
        NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
        SUPABASE_SERVICE_ROLE_KEY: "sb_secret_sensitive_should_not_print",
        AUTH_TOKEN_SECRET: badSecret,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      expect(msg).not.toContain("sb_secret_sensitive_should_not_print");
      expect(msg).toContain("NEXT_PUBLIC_SUPABASE_URL");
      expect(msg).toContain("AUTH_TOKEN_SECRET");
    }
  });
});
