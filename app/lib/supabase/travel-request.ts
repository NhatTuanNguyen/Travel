import type { Json } from "./database.types";

export const travelOperations = [
  "invite", "join", "list", "preview", "create", "save", "revoke", "remove",
] as const;
export type TravelOperation = (typeof travelOperations)[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readBearerToken(header: string | null) {
  const match = /^Bearer ([^\s]+)$/i.exec(header ?? "");
  if (!match || ["undefined", "null"].includes(match[1].toLowerCase())) return null;
  return match[1];
}

export function parseTravelRequest(value: unknown): {
  op: TravelOperation;
  payload: { [key: string]: Json | undefined };
} | null {
  if (!isRecord(value) || typeof value.op !== "string" ||
      !travelOperations.includes(value.op as TravelOperation) ||
      !isRecord(value.payload)) return null;
  return {
    op: value.op as TravelOperation,
    // Called only with request.json(), which supplies JSON-compatible values.
    payload: value.payload as { [key: string]: Json | undefined },
  };
}

export function rpcErrorStatus(status: number) {
  if (status === 401 || status === 403) return status;
  if (status === 0 || status >= 500) return 503;
  return 400;
}
