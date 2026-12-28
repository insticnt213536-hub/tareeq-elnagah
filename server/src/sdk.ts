// Minimal standalone action contract used by the Railway server. It keeps
// the action definitions and Zod validation from the Muse version while
// replacing Muse-only services (database, blobs, inference, web search)
// with the implementations in runtime.ts.
import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z } from "zod";
import type * as schema from "./schema";

export { z };

export interface Ctx {
  // The concrete Drizzle database is created in runtime.ts. Actions only
  // use the standard select/insert/update/delete query builders.
  db<TSchema = unknown>(): BunSQLiteDatabase<typeof schema>;
  blobs: {
    put(
      key: string,
      bytes: Uint8Array,
      options?: { contentType?: string; public?: boolean },
    ): Promise<void>;
    getUrl(
      key: string,
      options?: { public?: boolean },
    ): Promise<string>;
  };
  invalidateQueries(): void;
  inference: {
    complete(
      prompt: string,
      options: { schema: z.ZodTypeAny; timeout_secs?: number },
    ): Promise<unknown>;
  };
  tool: {
    web_search(query: string): Promise<{
      content: {
        results: Array<{
          title: string;
          url: string | null;
          source: string | null;
          snippet: string | null;
          published_at: string | null;
        }>;
      };
    }>;
  };
}

export interface ActionDefinition<
  RequestSchema extends z.ZodTypeAny = z.ZodTypeAny,
  ResponseSchema extends z.ZodTypeAny = z.ZodTypeAny,
> {
  description: string;
  request: RequestSchema;
  response: ResponseSchema;
  handler: (
    ctx: Ctx,
    args: z.infer<RequestSchema>,
  ) => Promise<z.infer<ResponseSchema>>;
}

export function defineAction<
  RequestSchema extends z.ZodTypeAny,
  ResponseSchema extends z.ZodTypeAny,
>(
  definition: ActionDefinition<RequestSchema, ResponseSchema>,
): ActionDefinition<RequestSchema, ResponseSchema> {
  return definition;
}

export type ActionsModule = Record<string, ActionDefinition>;
