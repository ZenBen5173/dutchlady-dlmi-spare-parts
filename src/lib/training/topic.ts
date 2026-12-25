// The shape of a training topic. Each topic has its own file in ./topics; course.ts puts them in order.

export interface Lesson {
  id: string;
  title: string;
  picture: string;
  alt: string;
  /** the general thought, before the parts of it */
  idea: string;
  points: { head: string; text: string }[];
  /** one case from our own store that shows it */
  example: string;
  /** the one thing to remember */
  keep: string;
}
export interface Question {
  id: string;
  ask: string;
  /** the first one is right; they are mixed before they are shown */
  options: [string, string, string, string];
  why: string;
  /** the lesson that teaches it */
  lesson: string;
}
export interface Topic {
  id: string;
  title: string;
  about: string;
  /** not written yet: shown in the list so the whole course can be seen */
  soon?: boolean;
  /** the picture above the two ways to start the simulation */
  poster?: string;
  lessons: Lesson[];
  questions: Question[];
}
