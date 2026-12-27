import crypto from "node:crypto";
import { getEnv } from "./env";
import { UnauthorizedError } from "./errors";

interface GroupInvitePayload {
  userId: string;
  restaurantId: string | null;
  exp: number;
}

function sign(encoded: string): string {
  return crypto
    .createHmac("sha256", getEnv().AUTH_TOKEN_SECRET)
    .update(`group:${encoded}`)
    .digest("base64url");
}

export function createGroupInviteToken(params: {
  userId: string;
  restaurantId: string | null;
  ttlHours?: number;
}): string {
  const payload: GroupInvitePayload = {
    userId: params.userId,
    restaurantId: params.restaurantId,
    exp: Date.now() + (params.ttlHours ?? 6) * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  return `${encoded}.${sign(encoded)}`;
}

export function verifyGroupInviteToken(token: string): GroupInvitePayload {
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new UnauthorizedError("Invalid group invite link");
  }
  const [encoded, sig] = parts;
  const expected = sign(encoded);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    throw new UnauthorizedError("Invalid group invite signature");
  }

  const parsed = JSON.parse(
    Buffer.from(encoded, "base64url").toString("utf8")
  ) as GroupInvitePayload;

  if (!parsed.userId || Date.now() > parsed.exp) {
    throw new UnauthorizedError("Group invite link has expired");
  }
  return parsed;
}
