import type { StudyStatus } from "../../contracts/src/study.js";
import type { ModelOutput } from "./model-stream.js";

type Activity = NonNullable<StudyStatus["modelActivity"]>;

// The worker sends a full status at the start and end of every request. Between
// them the same ordered IPC channel carries just the two changing text fields.
function textChange(before: string, after: string) {
  // A retry can clear text; the provider's sliding display window can drop its
  // prefix. Replace that field instead of appending to an obsolete prefix.
  return after.startsWith(before)
    ? { offset: before.length, text: after.slice(before.length) }
    : { offset: 0, text: after };
}

export function modelUpdate(status: StudyStatus, output: ModelOutput, updatedAt = Date.now()) {
  const previous = status.modelActivity!;
  const next: Activity = {
    question: previous.question,
    total: previous.total,
    phase: output.answer ? "answering" : "thinking",
    ...output,
    updatedAt,
  };
  // Keep the worker's full snapshot authoritative for progress replies, logs,
  // cancellation and completion. Only streaming callbacks use the compact form.
  status.modelActivity = next;
  return {
    question: next.question,
    total: next.total,
    phase: next.phase,
    updatedAt,
    reasoning: textChange(previous.reasoning, next.reasoning),
    answer: textChange(previous.answer, next.answer),
    timing: status.timing,
    requests: status.requests,
  };
}

type ModelUpdate = ReturnType<typeof modelUpdate>;

export function applyModelUpdate(status: StudyStatus, update: ModelUpdate) {
  const current = status.modelActivity;
  if (status.phase !== "running" || !current ||
      current.phase === "completed" || current.phase === "interrupted" ||
      current.question !== update.question || current.total !== update.total ||
      status.requests !== update.requests) return false;

  const { reasoning, answer } = update;
  if ((reasoning.offset !== 0 && reasoning.offset !== current.reasoning.length) ||
      (answer.offset !== 0 && answer.offset !== current.answer.length)) return false;

  status.modelActivity = {
    ...current,
    phase: update.phase,
    updatedAt: update.updatedAt,
    reasoning: (reasoning.offset ? current.reasoning : "") + reasoning.text,
    answer: (answer.offset ? current.answer : "") + answer.text,
  };
  if (update.timing) status.timing = update.timing;
  return true;
}
