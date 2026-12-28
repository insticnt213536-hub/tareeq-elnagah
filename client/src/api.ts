// Typed-enough RPC client for the standalone Railway server. The server
// validates every request and response with the same Zod schemas declared
// in server/src/actions.ts; this proxy only turns api.someAction(args)
// into POST /api/actions { action, args }.
type ActionFn = (args?: Record<string, unknown>) => Promise<never>;

async function callAction(action: string, args: Record<string, unknown>) {
  let response: Response;
  try {
    response = await fetch("/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args }),
    });
  } catch {
    throw new Error("معرفناش نوصل للسيرفر، اتأكد من النت وحاول تاني.");
  }

  const payload = (await response.json().catch(() => null)) as
    | { result?: unknown; error?: string }
    | null;
  if (!response.ok) {
    throw new Error(payload?.error || "حصلت مشكلة في السيرفر، حاول تاني.");
  }
  return payload?.result;
}

export const api = new Proxy(
  {},
  {
    get(_target, prop) {
      if (typeof prop !== "string") return undefined;
      const fn: ActionFn = (args = {}) =>
        callAction(prop, args) as Promise<never>;
      return fn;
    },
  },
) as Record<string, ActionFn>;
