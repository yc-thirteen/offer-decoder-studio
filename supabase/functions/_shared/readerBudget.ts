import { DOCUMENT_MODEL, FunctionError } from "./anthropic.ts";
import { DOCUMENT_READ_TIMEOUT_MS } from "./documentSections.ts";
import {
  READER_VERSION,
  READER_VERSION_HEADER,
  READER_REQUEST_HEADER,
} from "./readerDiagnostics.ts";

// A slow section may use spare request time; every call still stops before the request deadline.
export const SECTION_TIMEOUT_MS = 75_000;
export const PLAN_NAMES_TIMEOUT_MS = 25_000;
export const RESPONSE_RESERVE_MS = 5_000;
export type ReaderStage = "offer_section" | "benefits_section" | "plan_names" | "assemble";
type Outcome = "started" | "completed" | "timeout" | "cancelled" | "failed" | "fallback";
type Reason =
  | "client_cancelled"
  | "worker_cancelled"
  | "request_deadline"
  | "call_limit"
  | "invalid_or_upstream"
  | "manual_identity_review";
type Counts = {
  section?: number;
  sections?: number;
  characters?: number;
  terms?: number;
  durationMs?: number;
};

/** Only explicitly allowed timing/count metadata enters logs. Never pass source/model text here. */
export class ReaderTrace {
  readonly requestId =
    typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : [...crypto.getRandomValues(new Uint8Array(16))]
          .map((b) => b.toString(16).padStart(2, "0"))
          .join("");
  readonly startedAt = Date.now();
  event(stage: ReaderStage, outcome: Outcome, counts: Counts = {}, reason?: Reason) {
    console.info(
      JSON.stringify({
        event: "offer_reader",
        version: READER_VERSION,
        requestId: this.requestId,
        model: DOCUMENT_MODEL,
        stage,
        outcome,
        elapsedMs: Date.now() - this.startedAt,
        ...(counts.section === undefined ? {} : { section: counts.section }),
        ...(counts.sections === undefined ? {} : { sections: counts.sections }),
        ...(counts.characters === undefined ? {} : { characters: counts.characters }),
        ...(counts.terms === undefined ? {} : { terms: counts.terms }),
        ...(counts.durationMs === undefined ? {} : { durationMs: counts.durationMs }),
        ...(reason ? { reason } : {}),
      }),
    );
  }
  finish(response: Response) {
    response.headers.set(READER_VERSION_HEADER, READER_VERSION);
    response.headers.set(READER_REQUEST_HEADER, this.requestId);
    response.headers.set(
      "Access-Control-Expose-Headers",
      `${READER_VERSION_HEADER}, ${READER_REQUEST_HEADER}`,
    );
    console.info(
      JSON.stringify({
        event: "offer_reader_request",
        version: READER_VERSION,
        requestId: this.requestId,
        status: response.status,
        elapsedMs: Date.now() - this.startedAt,
      }),
    );
    return response;
  }
}

const timeoutMessage = (stage: ReaderStage) =>
  stage === "plan_names"
    ? "Reading finished, but checking medical plan names took too long. Your documents remain loaded. Try again or check the plan names manually."
    : stage === "assemble"
      ? "The document reader reached its time limit while preparing the review. Your documents remain loaded. Try again with the benefits pages that apply to you."
      : `Reading ${stage === "offer_section" ? "the offer letter" : "the benefits guide"} took too long. Your documents remain loaded. Try again, or include only the benefits pages that apply to you.`;

/** One deadline for the expanded request, including queued sections and name reconciliation. */
export class ReaderBudget {
  private closed = false;
  private readonly controller = new AbortController();
  private readonly deadline: number;
  private readonly timer: ReturnType<typeof setTimeout>;
  private readonly onAbort = () => this.controller.abort();
  get signal() {
    return this.controller.signal;
  }
  constructor(
    private readonly requestSignal: AbortSignal,
    readonly trace: ReaderTrace,
  ) {
    this.deadline = trace.startedAt + DOCUMENT_READ_TIMEOUT_MS;
    requestSignal.addEventListener("abort", this.onAbort, { once: true });
    if (requestSignal.aborted) this.controller.abort();
    this.timer = setTimeout(() => this.controller.abort(), Math.max(0, this.deadline - Date.now()));
  }
  private check(stage: ReaderStage) {
    if (this.closed)
      throw new FunctionError(499, "Reading stopped after an earlier section failed.");
    if (this.requestSignal.aborted)
      throw new FunctionError(
        499,
        "Reading the documents was cancelled. Your documents remain loaded.",
      );
    if (this.signal.aborted || Date.now() >= this.deadline - RESPONSE_RESERVE_MS)
      throw new FunctionError(504, timeoutMessage(stage));
  }
  async run<T>(
    stage: ReaderStage,
    task: (timeoutMs: number, signal: AbortSignal) => Promise<T>,
    counts: Counts = {},
    overrideMs?: number,
  ): Promise<T> {
    this.trace.event(stage, "started", counts);
    const startedAt = Date.now();
    try {
      this.check(stage);
      const maximum =
        overrideMs ?? (stage === "plan_names" ? PLAN_NAMES_TIMEOUT_MS : SECTION_TIMEOUT_MS);
      const timeoutMs = Math.min(maximum, this.deadline - Date.now() - RESPONSE_RESERVE_MS);
      const call = new AbortController();
      const onAbort = () => call.abort();
      this.signal.addEventListener("abort", onAbort, { once: true });
      if (this.signal.aborted) call.abort();
      let rejectAbort: () => void = () => {};
      const aborted = new Promise<never>((_, reject) => {
        rejectAbort = () => reject(new FunctionError(504, timeoutMessage(stage)));
        call.signal.addEventListener("abort", rejectAbort, { once: true });
      });
      const timer = setTimeout(() => call.abort(), timeoutMs);
      let result: T;
      try {
        if (call.signal.aborted) rejectAbort();
        result = await Promise.race([
          call.signal.aborted ? aborted : task(timeoutMs, call.signal),
          aborted,
        ]);
      } finally {
        clearTimeout(timer);
        call.signal.removeEventListener("abort", rejectAbort);
        this.signal.removeEventListener("abort", onAbort);
      }
      this.check(stage);
      this.trace.event(stage, "completed", { ...counts, durationMs: Date.now() - startedAt });
      return result;
    } catch (error) {
      const cancelled = this.requestSignal.aborted || this.closed;
      const deadline = Date.now() >= this.deadline - RESPONSE_RESERVE_MS;
      const timeout = deadline || (error instanceof FunctionError && error.status === 504);
      this.trace.event(
        stage,
        cancelled ? "cancelled" : timeout ? "timeout" : "failed",
        { ...counts, durationMs: Date.now() - startedAt },
        cancelled
          ? this.closed
            ? "worker_cancelled"
            : "client_cancelled"
          : deadline
            ? "request_deadline"
            : timeout
              ? "call_limit"
              : "invalid_or_upstream",
      );
      if (cancelled)
        throw new FunctionError(
          499,
          "Reading the documents was cancelled. Your documents remain loaded.",
        );
      if (timeout) throw new FunctionError(504, timeoutMessage(stage));
      throw error;
    }
  }
  /** Optional name work can fail safely, but cancellation or an expired request cannot become success. */
  canFinish() {
    return !this.signal.aborted && !this.requestSignal.aborted && Date.now() < this.deadline;
  }
  assertCanFinish() {
    if (this.requestSignal.aborted)
      throw new FunctionError(
        499,
        "Reading the documents was cancelled. Your documents remain loaded.",
      );
    if (!this.canFinish()) throw new FunctionError(504, timeoutMessage("assemble"));
  }
  close() {
    this.closed = true;
    clearTimeout(this.timer);
    this.requestSignal.removeEventListener("abort", this.onAbort);
    this.controller.abort();
  }
}
