/**
 * Shared plumbing for the decode-offer and explain-stub edge functions: CORS, JSON
 * responses, and one call through the Lovable AI Gateway (@lovable.dev/ai-gateway,
 * which reads the managed LOVABLE_API_KEY) that must come back as JSON matching a
 * schema. The SDK and Ajv load lazily, mapped in import_map.json for Deno, so the
 * Vitest suite can run this file. Nothing here logs request or response text.
 */

/** The gateway's model ID. Claude through Lovable's gateway, billed to Lovable AI credits. */
export const MODEL = "anthropic/claude-sonnet-5";
/** Document extraction uses the stronger model; summaries retain their existing model. */
export const DOCUMENT_MODEL = "anthropic/claude-opus-5";
/** The browser gives up at 20s; answer first so it shows this function's message. */
export const UPSTREAM_TIMEOUT_MS = 18_000;

export const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

/** A failure with the status to send and a directive message the UI shows as is. */
export class FunctionError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The words one function uses for each way the model call can fail. */
export interface FailureCopy {
  notConnected: string;
  timeout: string;
  upstream: string;
  refused: string;
  invalid: string;
  /** The gateway's rate limit (429). */
  busy: string;
  /** The workspace is out of Lovable AI credits (402). */
  noCredits: string;
}

export interface ModelCall {
  model?: typeof MODEL | typeof DOCUMENT_MODEL;
  apiKey: string | undefined;
  system: string;
  user: string;
  schema: Record<string, unknown>;
  copy: FailureCopy;
  fetch?: typeof fetch;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** The response properties read here, so access stays dot-style under strict TS. */
type Rec = Partial<Record<"stop_reason" | "content" | "type" | "text", unknown>>;
const isRec = (v: unknown): v is Rec => typeof v === "object" && v !== null && !Array.isArray(v);

let dependencies: Promise<[typeof import("@lovable.dev/ai-gateway"), typeof import("ajv")]> | null =
  null;

/** Calls the model and returns its JSON answer, or throws a FunctionError. */
export async function callModel(call: ModelCall): Promise<unknown> {
  const { copy } = call;
  const apiKey = call.apiKey?.trim();
  dependencies ??= Promise.all([import("@lovable.dev/ai-gateway"), import("ajv")]);
  const [{ generateMessage, GatewayError }, { default: Ajv }] = await dependencies;
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  call.signal?.addEventListener("abort", onAbort, { once: true });
  if (call.signal?.aborted) controller.abort();
  const timer = setTimeout(() => controller.abort(), call.timeoutMs ?? UPSTREAM_TIMEOUT_MS);
  let rejectAbort: () => void = () => {};
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = () => reject(new FunctionError(504, copy.timeout));
    controller.signal.addEventListener("abort", rejectAbort, { once: true });
  });

  let body: unknown;
  try {
    const payload = {
      system: call.system,
      messages: [{ role: "user", content: call.user }],
      output_config: { effort: "low" },
      tools: [
        {
          name: "answer",
          description:
            "Return the answer matching this JSON schema directly as the tool arguments. Do not wrap it in an input property.",
          input_schema: call.schema,
        },
      ],
      tool_choice: { type: "tool", name: "answer", disable_parallel_tool_use: true },
    } satisfies Omit<
      import("@lovable.dev/ai-gateway").MessagesFieldsByModel[typeof MODEL],
      "model" | "max_tokens"
    >;
    const options = {
      signal: controller.signal,
      maxRetries: 0,
      // The function passes LOVABLE_API_KEY; without it the SDK reads the same env var.
      ...(apiKey ? { apiKey } : {}),
    };
    // Literal models preserve each generated SDK contract. Messages requires an output budget.
    const request = async () =>
      call.model === DOCUMENT_MODEL
        ? await generateMessage({ ...payload, model: DOCUMENT_MODEL, max_tokens: 128000 }, options)
        : await generateMessage({ ...payload, model: MODEL, max_tokens: 16000 }, options);
    if (controller.signal.aborted) rejectAbort();
    body = await Promise.race([controller.signal.aborted ? aborted : request(), aborted]);
  } catch (error) {
    if (controller.signal.aborted) throw new FunctionError(504, copy.timeout);
    if (error instanceof GatewayError) {
      if (error.httpStatus !== undefined) console.error(error.httpStatus);
      if (error.httpStatus === 429) throw new FunctionError(429, copy.busy);
      if (error.httpStatus === 402) throw new FunctionError(402, copy.noCredits);
      if (error.code === "configuration_error" || error.code === "authentication_error")
        throw new FunctionError(500, copy.notConnected);
    }
    throw new FunctionError(502, copy.upstream);
  } finally {
    clearTimeout(timer);
    controller.signal.removeEventListener("abort", rejectAbort);
    call.signal?.removeEventListener("abort", onAbort);
  }

  if (!isRec(body)) throw new FunctionError(502, copy.upstream);
  if (body.stop_reason === "refusal") throw new FunctionError(502, copy.refused);
  if (body.stop_reason !== "tool_use") throw new FunctionError(502, copy.invalid);

  const content = Array.isArray(body.content) ? body.content : [];
  try {
    const tools = content.filter(
      (block): block is Record<string, unknown> =>
        typeof block === "object" && block !== null && "type" in block && block.type === "tool_use",
    );
    const tool = tools[0];
    if (tools.length !== 1 || tool?.["name"] !== "answer")
      throw new FunctionError(502, copy.invalid);
    const input: unknown = JSON.parse(JSON.stringify(tool["input"]));
    const validate: (data: unknown) => boolean = new Ajv({ strict: false, logger: false }).compile(
      call.schema,
    );
    if (validate(input)) return input;
    // Some gateway tool responses add one extra input envelope. Only accept
    // that exact envelope, and validate its contents against the same schema.
    if (
      typeof input === "object" &&
      input !== null &&
      !Array.isArray(input) &&
      Object.keys(input).length === 1 &&
      "input" in input &&
      validate(input.input)
    )
      return input.input;
    throw new FunctionError(502, copy.invalid);
  } catch {
    throw new FunctionError(502, copy.invalid);
  }
}

/**
 * Runs one POST handler with CORS, JSON parsing, and directive errors. `run` gets
 * the parsed body and returns the response body, or throws a FunctionError.
 */
export async function serve(
  req: Request,
  copy: { badJson: string; failed: string },
  run: (body: unknown) => Promise<unknown>,
): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return json(405, { error: "Send a POST request with a JSON body." });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: copy.badJson });
  }
  try {
    return json(200, await run(body));
  } catch (e) {
    if (e instanceof FunctionError) return json(e.status, { error: e.message });
    console.error("unexpected failure", e instanceof Error ? e.name : typeof e);
    return json(500, { error: copy.failed });
  }
}
