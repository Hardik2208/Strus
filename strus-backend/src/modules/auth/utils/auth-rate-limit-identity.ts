import crypto from "node:crypto";

import type { Request } from "express";

import { z } from "zod";

const normalizedEmailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email()
  .max(254);

/**
 * Email is part of a rate-limit bucket key only when it is a valid address.
 * Normalizing here prevents case/whitespace variants from opening new buckets.
 */
export function normalizeAuthEmail(value: unknown): string {
  if (typeof value !== "string") return "";

  const parsed = normalizedEmailSchema.safeParse(value);

  return parsed.success ? parsed.data : "";
}

function hashIdentity(scope: "ip" | "account", value: string): string {
  return crypto
    .createHash("sha256")
    .update(`${scope}|${value}`)
    .digest("hex");
}

function requestIp(req: Request): string {
  return req.ip ?? req.socket.remoteAddress ?? "unknown";
}

/**
 * Returns both identities for composite auth routes:
 * - perIp is stable for one source address, regardless of the supplied email.
 * - perAccount is stable for one normalized email, regardless of source IP.
 */
export function authRateLimitIdentities(req: Request): {
  perIp: string;
  perAccount: string;
} {
  const email = normalizeAuthEmail(req.body?.email);

  return {
    perIp: hashIdentity("ip", requestIp(req)),
    perAccount: hashIdentity("account", email || "invalid-email"),
  };
}
