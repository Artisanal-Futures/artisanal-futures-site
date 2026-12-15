import { TRPCError } from "@trpc/server";

import { Prisma, type PrismaClient } from "generated/prisma";

const MAX_ATTEMPTS = 5;
const BASE_DELAY_MS = 40;

function isSerializationFailure(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === "P2034" || code === "40001") return true;
  return (
    typeof message === "string" &&
    /write conflict or a deadlock|could not serialize access/i.test(message)
  );
}

function backoff(attempt: number): Promise<void> {
  const delay = BASE_DELAY_MS * 2 ** (attempt - 1) * (0.5 + Math.random());
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Runs `fn` in a Serializable transaction, retrying on write conflicts with
 * jittered backoff so the retry runs after the competing transaction commits.
 * Used where a limit must hold under concurrent requests (supports,
 * meeting capacity).
 */
export async function withSerializableRetry<T>(
  db: PrismaClient,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.$transaction(fn, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (!isSerializationFailure(error)) throw error;
      if (attempt >= MAX_ATTEMPTS) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Lots of people are doing this right now. Please try again.",
          cause: error,
        });
      }
      await backoff(attempt);
    }
  }
}

export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: string }).code === "P2002"
  );
}
