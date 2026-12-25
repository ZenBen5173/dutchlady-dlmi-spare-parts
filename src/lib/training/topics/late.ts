import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The cost of a stopped machine, the hours a day and
// the express numbers are the app's assumed ones (lib/downtime.ts). Suppliers, scores and orders are invented.

const PICTURE = "/training/late-";

export const LATE: Topic = {
  id: "late",
  title: "When a supplier is late",
  about: "A delivery is late. Find out how long the stock lasts and act before a machine stops.",
  poster: `${PICTURE}line.jpg`,
  lessons: [
    {
      id: "stop",
      title: "Why a late part stops a machine",
      picture: `${PICTURE}stopped.jpg`,
      alt: "The display above the filling line: stopped, with the money lost so far",
      points: [
        { head: "One small part is enough", text: "When a bearing wears out and the shelf is empty, the whole filler waits." },
        { head: "Every hour costs", text: "The app counts RM 2,000 an hour. A day has 16 working hours, so one day is RM 32,000." },
        { head: "You see it first", text: "The machine still runs today. The store hears about the delay days before anyone else." },
      ],
      keep: "A late delivery is only a problem if the stock ends first.",
    },
    {
      id: "exact",
      title: "Find out exactly what is late",
      picture: `${PICTURE}mail.jpg`,
      alt: "An email from a supplier with the part, the order, the promised date and the new date",
      points: [
        { head: "Which part and which order", text: "Read the full code and the order number. \"Some bearings\" is not enough." },
        { head: "The new date", text: "Ask for a day, not \"next week\". You need it for the sum." },
        { head: "Is it still open?", text: "Ask if they can send it faster, and what that costs. You can decide later." },
      ],
      keep: "Part, order, new date. Write down all three.",
    },
    {
      id: "count",
      title: "Count what is really there",
      picture: `${PICTURE}box.jpg`,
      alt: "An open box with one bearing left in it. Its label says 5",
      points: [
        { head: "The system can be wrong", text: "Someone may have taken one and not recorded it. Then the screen shows too many." },
        { head: "Open every box", text: "The label says how many came in, not how many are left." },
        { head: "Only good ones count", text: "Wet, rusty or crushed stock can't be used. Leave it out of your count." },
      ],
      keep: "Count with your eyes, not with the screen.",
    },
    {
      id: "lasts",
      title: "How long will the stock last?",
      picture: `${PICTURE}planner.jpg`,
      alt: "The wall planner with a red magnet, a blue magnet and red tape on the days between them",
      points: [
        { head: "Take off what is planned", text: "You have 6 good ones. The overhaul next week needs 2. That leaves 4." },
        { head: "Multiply by the days", text: "The filler uses 1 every 3 days. 4 x 3 = 12. The stock lasts 12 days from today." },
        { head: "Compare with the new date", text: "The delivery comes in 16 days. 16 less 12 is a gap of 4 days." },
      ],
      keep: "Pieces left x days each = how long you can wait.",
    },
    {
      id: "ways",
      title: "Ways to cover the gap",
      picture: `${PICTURE}phone.jpg`,
      alt: "The desk phone on the counter, with keys for the supplier, maintenance and production",
      points: [
        { head: "Pay for it to come sooner", text: "Express is fast but not cheap. Or order a few from a second supplier with a good score." },
        { head: "Need fewer", text: "Ask maintenance if the overhaul can move. That may cost nothing." },
        { head: "Or wait", text: "If the stock lasts longer than the delay, waiting is right. Paying for express would be a waste." },
      ],
      keep: "The cheapest way that is sure to come in time.",
    },
    {
      id: "same",
      title: "Three traps",
      picture: `${PICTURE}twin.jpg`,
      alt: "Two bins side by side: B2-2 with 6204-2RS and B2-3 with 6204-ZZ",
      points: [
        { head: "\"Looks the same\"", text: "6204-ZZ is the same size as 6204-2RS, but it does not keep water out. This line is washed. The bearing would fail." },
        { head: "Borrowing from another machine", text: "Those parts are there for a reason. You only move the stop to another machine." },
        { head: "Cheap but always late", text: "Look at the supplier score. A low price does not help if the part comes after the stop." },
      ],
      keep: "The exact part, from someone who delivers on time.",
    },
    {
      id: "tell",
      title: "Tell people, record it, follow up",
      picture: `${PICTURE}done.jpg`,
      alt: "The display after the delivery came in time: what was spent, and what a stop would have cost",
      points: [
        { head: "Call the same day", text: "Tell maintenance and production. With a week to plan, they can help. After the stop they can't." },
        { head: "Keep the promised date", text: "Add the new date next to it. If you change the promised date, the order looks on time in the supplier's score." },
        { head: "Follow up before it is due", text: "Call the supplier a day or two before the delivery. Then there is still time to do something else." },
      ],
      keep: "A problem people know about is half solved.",
    },
  ],
  questions: [
    { id: "q1", lesson: "lasts", ask: "You have 5 good bearings. The machine uses 1 every 4 days, and nothing else is planned. How long does the stock last?", options: ["20 days", "9 days", "4 days", "5 days"], why: "5 pieces x 4 days each is 20 days." },
    { id: "q2", lesson: "lasts", ask: "You have 7 good ones. An overhaul next week takes 3. The machine uses 1 every 2 days. How long does the stock last?", options: ["8 days", "14 days", "11 days", "4 days"], why: "7 less 3 leaves 4. Then 4 x 2 days is 8 days." },
    { id: "q3", lesson: "lasts", ask: "Your stock lasts 10 days. The late delivery now comes in 7 days. What do you do?", options: ["Wait, and check again before the delivery", "Pay for express to be safe", "Order from a second supplier", "Move the overhaul to next month"], why: "The stock lasts 3 days longer than the delay. Paying for speed would be a waste, but keep an eye on it." },
    { id: "q4", lesson: "exact", ask: "A supplier calls: \"Your bearings will be a bit late.\" What do you ask first?", options: ["Which part, which order, and what is the new date?", "Why did you not call us last week?", "Can we get a lower price for the delay?", "Who else in your team can help me?"], why: "Without the part, the order and the date you can't work out if there is a problem." },
    { id: "q5", lesson: "count", ask: "The system says 9 are left. You find a full box of 4, a box with 1 in it, and a wet box with rusty ones. How many do you count?", options: ["5", "9", "8", "4"], why: "4 + 1 = 5. Rusty bearings can't be used, so they don't count." },
    { id: "q6", lesson: "count", ask: "Why do you go to the shelf when the system already shows a number?", options: ["Someone may have taken some without a record", "The system only counts new boxes", "The number changes back every night", "The shelf label is easier to read"], why: "A missing record makes the screen show too many. Then your sum is wrong by days." },
    { id: "q7", lesson: "same", ask: "You need 6204-2RS. A supplier has 6204-ZZ today: \"Same size, it fits.\" What do you do?", options: ["Say no, because ZZ does not keep water out", "Take it, because the size is the same", "Take it for a week until the right one comes", "Take it if maintenance is in a hurry"], why: "The line is washed. Water gets past metal shields, the bearing fails and the machine stops anyway." },
    { id: "q8", lesson: "ways", ask: "You must cover 4 days. One bearing lasts 3 days. How many extra bearings do you need?", options: ["2", "1", "4", "12"], why: "One covers 3 days, which is one day short. Two cover 6 days." },
    { id: "q9", lesson: "ways", ask: "The gap is 3 days. Supplier A: RM 55 each, on time 15 of 16. Supplier B: RM 28 each, on time 3 of 9. Whom do you choose?", options: ["A, because it will almost surely come in time", "B, because it costs half as much", "B, but order twice as many to be safe", "Half from A and half from B"], why: "The part must be here before the stock ends. Saving RM 27 is nothing next to RM 2,000 an hour." },
    { id: "q10", lesson: "stop", ask: "Express costs RM 500. Without it the filler stops for 2 days of 16 hours. The app counts RM 2,000 an hour. Is express worth it?", options: ["Yes, the stop would cost RM 64,000", "No, RM 500 is too much for one bearing", "No, both cost about the same", "Only if the supplier pays half of it"], why: "2 days x 16 hours x RM 2,000 is RM 64,000." },
    { id: "q11", lesson: "tell", ask: "You covered the gap with a small order. Do you still tell production?", options: ["Yes, today, so they can plan if it goes wrong", "No, the problem is already solved", "Only if the machine really stops", "Yes, but wait until the parts are here"], why: "The order can also be late. If they know now, they can plan around it." },
    { id: "q12", lesson: "tell", ask: "The order was promised for 12 October and now comes on 22 October. How do you record it?", options: ["Keep 12 October and add 22 October as the new date", "Change the promised date to 22 October", "Cancel the order and make a new one", "Write nothing until it arrives"], why: "The supplier's score compares the promise with the real day. If you change the promise, the delay disappears." },
    { id: "q13", lesson: "same", ask: "The straw applicator has 2 of the same bearings, kept for its own repair on Thursday. Your filler runs out on Wednesday. What do you do?", options: ["Leave them and find another way to cover it", "Take both, the filler is more important", "Take one, so that each machine has one", "Take both and tell them on Thursday"], why: "If you take them, the straw applicator stops on Thursday. You moved the problem to another machine." },
    { id: "q14", lesson: "tell", ask: "The new delivery is due on Thursday. When do you call the supplier again?", options: ["On Tuesday, while there is time to act", "On Thursday, when it should be here", "On Friday, if it did not come", "Never, they will call if it is late"], why: "If it is late again, two days are enough to pay for express or ask someone else." },
  ],
};
