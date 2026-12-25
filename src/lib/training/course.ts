// What the training teaches: the topics in the order a new storekeeper meets them, and how a quiz is drawn.
import type { Question, Topic } from "./topic";
import { COUNT } from "./topics/count";
import { DELIVERY } from "./topics/delivery";
import { LATE } from "./topics/late";
import { RIGHT_PART } from "./topics/right-part";
import { WARNING } from "./topics/warning";

export type { Lesson, Question, Topic } from "./topic";

export const QUIZ_LENGTH = 10;
export const QUIZ_PASS = 80;

export const TOPICS: Topic[] = [RIGHT_PART, DELIVERY, COUNT, LATE, WARNING];
export const topicOf = (id: string) => TOPICS.find((t) => t.id === id && !t.soon);

export interface Asked extends Omit<Question, "options"> {
  options: string[];
  right: number;
}
const mix = <T,>(list: T[], r: () => number) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
/** A new paper each time: ten questions out of the bank, in a new order, with their answers mixed. */
export function drawQuiz(t: Topic, r: () => number): Asked[] {
  return mix(t.questions, r).slice(0, QUIZ_LENGTH).map((q) => {
    const options = mix([...q.options], r);
    return { ...q, options, right: options.indexOf(q.options[0]) };
  });
}
