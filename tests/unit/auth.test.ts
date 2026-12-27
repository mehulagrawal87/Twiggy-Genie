import { describe, expect, it } from "vitest";
import {
  SESSION_COOKIE_NAME,
  extractBearerToken,
  extractRequestToken,
  hashPassword,
  hashToken,
  verifyPassword,
} from "@/lib/auth";
import { ValidationError } from "@/lib/errors";
import { normalizeCity } from "@/services/authService";

describe("auth utilities and normalization", () => {
  it("hashes and verifies passwords with scrypt timing-safe comparison", () => {
    const hash = hashPassword("supersecret123");
    expect(hash).toContain(":");
    expect(verifyPassword("supersecret123", hash)).toBe(true);
    expect(verifyPassword("wrongpassword", hash)).toBe(false);
    expect(verifyPassword("supersecret123", "malformed")).toBe(false);
  });

  it("hashes tokens deterministically and extracts bearer/cookie tokens", () => {
    expect(hashToken("tg_abc")).toBe(hashToken("tg_abc"));
    expect(hashToken("tg_abc")).not.toBe(hashToken("tg_xyz"));

    const bearerReq = new Request("http://localhost/mcp", {
      headers: { Authorization: "Bearer tg_eval_12345" },
    });
    expect(extractBearerToken(bearerReq)).toBe("tg_eval_12345");
    expect(extractRequestToken(bearerReq)).toBe("tg_eval_12345");

    const cookieReq = new Request("http://localhost/api/profile", {
      headers: {
        Cookie: `other=1; ${SESSION_COOKIE_NAME}=${encodeURIComponent("tg_sess_999")}`,
      },
    });
    expect(extractBearerToken(cookieReq)).toBeNull();
    expect(extractRequestToken(cookieReq)).toBe("tg_sess_999");
  });

  it("normalizes supported Indian cities and aliases cleanly", () => {
    expect(normalizeCity("bengaluru")).toBe("Bengaluru");
    expect(normalizeCity("Bangalore")).toBe("Bengaluru");
    expect(normalizeCity("New Delhi")).toBe("Delhi");
    expect(normalizeCity("Bombay")).toBe("Mumbai");
    expect(() => normalizeCity("Atlantis")).toThrow(ValidationError);
  });
});
