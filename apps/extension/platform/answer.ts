import type { AnswerMeta } from "./messages";

export function describeAnswer(meta: AnswerMeta): string {
  if (meta.cached) return `Reused an earlier answer from ${meta.model}.`;
  return `Answered by ${meta.model} in ${(meta.ms / 1000).toFixed(1)} s.`;
}
