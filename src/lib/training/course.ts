// What the training teaches. Words only: the lessons' pictures are photographs of our own 3D store room.
// The procedure follows DLMI-SP-01. Bearing facts are the ISO 15 sizes and the usual maker suffixes.

export interface Lesson {
  id: string;
  title: string;
  picture: string;
  alt: string;
  points: { head: string; text: string }[];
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
  lessons: Lesson[];
  questions: Question[];
}

export const QUIZ_LENGTH = 10;
export const QUIZ_PASS = 80;

const PICTURE = "/training/";

export const TOPICS: Topic[] = [
  {
    id: "right-part",
    title: "Get the right part to a stopped machine",
    about: "A machine is down. Find out which part it needs, take it, record it and hand it over.",
    lessons: [
      {
        id: "job",
        title: "What this job is",
        picture: `${PICTURE}job.jpg`,
        alt: "A parts request on a clipboard, marked urgent",
        points: [
          { head: "Every minute counts", text: "While the machine waits for a part, nothing is packed." },
          { head: "Read the job card first", text: "It says which machine, what is wrong and how many parts are needed." },
          { head: "Fast is not enough", text: "A wrong part costs more time than checking. The fitter has to take it out and start again." },
        ],
        keep: "Right part first, then speed.",
      },
      {
        id: "safety",
        title: "Before you go in",
        picture: `${PICTURE}gear.jpg`,
        alt: "Safety shoes, hi-vis vests and gloves on the wall by the door",
        points: [
          { head: "Safety shoes", text: "Parts are heavy and hard. A dropped box lands on your foot." },
          { head: "Hi-vis vest", text: "People move trolleys between the racks and must see you." },
          { head: "Gloves", text: "They protect you from oil and sharp edges. They also protect the part: sweat makes bearings rust." },
        ],
        keep: "All three on before the yellow line.",
      },
      {
        id: "code",
        title: "Read a bearing code",
        picture: `${PICTURE}worn.jpg`,
        alt: "A worn bearing with one digit of its code rubbed away",
        points: [
          { head: "6 2 04: the last two digits are the hole", text: "From 04 up, multiply by 5. So 04 is a 20 mm hole and 05 is 25 mm." },
          { head: "The second digit is how big it is outside", text: "With the same 20 mm hole, 6004 is 42 mm outside, 6204 is 47 mm and 6304 is 52 mm." },
          { head: "The letters are the cover", text: "2RS has a rubber seal on both sides and keeps water out. ZZ has metal shields, which keep out dust but not water." },
        ],
        keep: "Every digit matters. One wrong digit is another bearing.",
      },
      {
        id: "measure",
        title: "Measure when the code is gone",
        picture: `${PICTURE}outer.jpg`,
        alt: "A digital caliper across the outside of a worn bearing",
        points: [
          { head: "The hole", text: "Turn the caliper over and use the small jaws from the inside." },
          { head: "The outside", text: "Close the big jaws across the widest place." },
          { head: "Use both sizes", text: "Three common bearings share each hole size. The outside tells them apart." },
        ],
        keep: "Hole and outside together give you the code.",
      },
      {
        id: "shelf",
        title: "Find the shelf",
        picture: `${PICTURE}rack.jpg`,
        alt: "Rack B with blue bins, each with a printed shelf label",
        points: [
          { head: "B2-7 is an address", text: "Rack B, bay 2, place 7." },
          { head: "Counting places", text: "Five across, starting at the top left. Place 6 starts the second row." },
          { head: "Scan before you take", text: "Neighbours look alike. The scan tells you if you are at the right shelf." },
        ],
        keep: "Trust the scan, not your eyes.",
      },
      {
        id: "box",
        title: "Choose the box",
        picture: `${PICTURE}damaged.jpg`,
        alt: "A box of bearings with a crushed corner and water stains",
        points: [
          { head: "Oldest first", text: "Grease and rubber get old on the shelf. Read the date on every box, because the oldest is not always in front." },
          { head: "Never use a damaged box", text: "If the box got wet or crushed, the bearings inside may be rusty or dented. You can't always see it." },
          { head: "Red bin", text: "Put damaged stock there so nobody else picks it up." },
        ],
        keep: "The oldest good box.",
      },
      {
        id: "record",
        title: "Record it, then hand it over",
        picture: `${PICTURE}tray.jpg`,
        alt: "The green hand-over tray on the store counter",
        points: [
          { head: "Record it at the shelf", text: "Amount, machine and reason. It takes ten seconds and later you will forget." },
          { head: "Why it matters", text: "The app uses your record to know when to order more. A missing record means an empty shelf at the next breakdown." },
          { head: "Keep it in its packet", text: "Hand it over closed. The fitter opens it at the machine, so no dust gets in." },
        ],
        keep: "No part leaves without a record.",
      },
    ],
    questions: [
      { id: "q1", lesson: "code", ask: "A bearing is marked 6205-2RS. How wide is its hole?", options: ["25 mm", "20 mm", "52 mm", "5 mm"], why: "The last two digits are 05, and 5 x 5 is 25 mm." },
      { id: "q2", lesson: "code", ask: "The worn bearing is a 6204-2RS. The shelf only has 6204-ZZ. What is different?", options: ["The cover: metal shields that do not keep water out", "The hole: it is 5 mm smaller", "The outside: it does not fit the housing", "Nothing: they are two names for one part"], why: "The size is the same, but ZZ is a metal shield. On a machine that is washed, water gets in." },
      { id: "q3", lesson: "measure", ask: "The code is rubbed off. You measure a 20 mm hole and a 47 mm outside. Which one is it?", options: ["6204", "6004", "6304", "6205"], why: "With a 20 mm hole, 6004 is 42 mm outside, 6204 is 47 mm and 6304 is 52 mm." },
      { id: "q4", lesson: "measure", ask: "You measured only the hole: 25 mm. Why is that not enough?", options: ["6005, 6205 and 6305 all have a 25 mm hole", "The hole gets bigger as a bearing wears", "A caliper can't measure a hole well", "The shelf label only shows the outside"], why: "Three common bearings share that hole. The outside size tells you which one it is." },
      { id: "q5", lesson: "shelf", ask: "The handheld says B2-7. Where do you go?", options: ["Rack B, bay 2, second row, second from the left", "Rack B, bay 7, second row from the top", "Rack 2, bay B, seventh row", "Rack B, bay 2, top row, last on the right"], why: "Places run five across from the top left. 6 starts the second row, so 7 is next to it." },
      { id: "q6", lesson: "shelf", ask: "You scan the shelf and the handheld says it is the wrong one. The bearing in it looks the same. What do you do?", options: ["Go to the shelf on the screen and scan again", "Take it, because the sizes look equal", "Take it and correct the record later", "Scan the same label once more and carry on"], why: "Bearings of different sizes look alike. The scan is there to catch exactly this." },
      { id: "q7", lesson: "box", ask: "Three good boxes arrived on 3 May, 12 February and 20 August. Which one do you open?", options: ["12 February", "20 August", "3 May", "The one in front"], why: "Oldest first. Otherwise old stock stays at the back until its grease is no good." },
      { id: "q8", lesson: "box", ask: "The oldest box has a crushed corner and a water stain. The bearings inside look fine. What do you do?", options: ["Put it in the red bin and take from the next oldest", "Use it first, because it is the oldest", "Push it to the back for a less urgent job", "Dry the bearings and use them today"], why: "Rust and dents can start where you can't see them. A bearing that fails early stops the machine again." },
      { id: "q9", lesson: "record", ask: "The fitter is waiting and says: “Just give it to me, record it later.” What do you do?", options: ["Record it now, it takes seconds, then hand it over", "Hand it over and record it at the end of the shift", "Hand it over and ask the fitter to record it", "Hand it over and write it on the job card"], why: "Later is when records are forgotten. Then the stock is wrong and nobody orders more." },
      { id: "q10", lesson: "record", ask: "You took 2 bearings but recorded 1. What is the most likely result?", options: ["The app shows more stock than there is and orders too late", "The app orders too many bearings next month", "The fitter gets the wrong bearing next time", "Nothing, because the next delivery corrects it"], why: "The app believes one more is on the shelf. At the next breakdown it may not be there." },
      { id: "q11", lesson: "safety", ask: "Why do you wear gloves when you handle new bearings?", options: ["They protect your hands, and keep sweat off the steel", "They stop static from harming the bearing", "They keep the bearing warm so the grease stays soft", "They are only needed for used, oily parts"], why: "Sweat has salt in it. A bare fingerprint can start rust on clean steel." },
      { id: "q12", lesson: "job", ask: "What do you do first when an urgent request comes in?", options: ["Read the job card", "Run to the rack for the usual part", "Search for the machine's last order", "Ask the fitter to wait outside"], why: "The card gives the machine, the problem and the amount. Without it you walk twice." },
      { id: "q13", lesson: "record", ask: "Why does the new bearing stay in its packet until it reaches the machine?", options: ["Dust that gets in wears it out early", "The packet shows who took it", "The grease dries out within minutes", "The warranty ends when it is opened"], why: "Even fine dust scratches the balls and the track they run on." },
      { id: "q14", lesson: "job", ask: "The job card says 2 pcs. The box holds 6. How many do you take?", options: ["2, and leave the rest in the box", "6, so the fitter has spares", "3, in case one is faulty", "1, and come back if it fits"], why: "Take what was asked for. Extra parts left at a machine are lost to the store." },
    ],
  },
  { id: "delivery", title: "Receive a delivery", about: "Check it against the order, spot damage and put it on the right shelf.", soon: true, lessons: [], questions: [] },
  { id: "count", title: "Count the stock", about: "Count what is really there and explain every difference.", soon: true, lessons: [], questions: [] },
  { id: "late", title: "When a supplier is late", about: "A delay is coming. Decide what to do before a machine stops.", soon: true, lessons: [], questions: [] },
  { id: "warning", title: "Act on a machine warning", about: "A machine uses more parts than normal. Find out why.", soon: true, lessons: [], questions: [] },
];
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
