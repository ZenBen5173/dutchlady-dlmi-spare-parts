import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The cost of a stopped machine, the hours a day and
// the express numbers are the app's assumed ones (lib/downtime.ts). Suppliers, scores and orders are invented.

const PICTURE = "/training/late-";

export const LATE: Topic = {
  id: "late",
  title: "When a supplier is late",
  about: "A delivery is late. Find out how long the stock lasts and act before a machine stops.",
  poster: `${PICTURE}line.webp`,
  lessons: [
    {
      id: "stop",
      title: "When a delay becomes a stop",
      picture: `${PICTURE}stopped.webp`,
      alt: "The display above the filling line: stopped, with the money lost so far",
      idea: "Suppliers are late all the time, and usually nothing happens. Stock is there to absorb it. A delay turns into a stop only when the stock ends before the delivery comes.",
      points: [
        { head: "The weakest part decides", text: "A machine needs all its parts at once. If one small part is missing, the whole machine is worth nothing until it comes." },
        { head: "Lost time costs by the hour", text: "Wages, energy and lost production go on while nothing is made. That is why a stop is measured in money per hour." },
        { head: "The store sees it first", text: "The people at the machine notice when it stops. The store knows days earlier. That time is the most useful thing you have." },
      ],
      example: "Our app assumes RM 2,000 an hour and 16 working hours a day. One day of standing still is RM 32,000, for a bearing that costs a few ringgit.",
      keep: "The question is never “Is it late?” but “Will we run out first?”",
    },
    {
      id: "exact",
      title: "Turn news into facts",
      picture: `${PICTURE}mail.webp`,
      alt: "An email from a supplier with the part, the order, the promised date and the new date",
      idea: "“It will be a bit late” is a feeling, not information. Before you can decide anything, you need facts that you can calculate with.",
      points: [
        { head: "What exactly", text: "Get the full part code and the order number. Two orders from the same supplier are easily mixed up." },
        { head: "When exactly", text: "A date can be compared with other dates. “Soon” and “next week” can't." },
        { head: "What is still possible", text: "Ask which choices are open and what they cost. You don't have to decide yet, but you need to know them." },
      ],
      example: "A useful answer sounds like this: 6204-2RS, order PO-0416, promised for the 12th, now the 22nd. Express is possible and costs extra.",
      keep: "Which part, which order, which date.",
    },
    {
      id: "count",
      title: "Start from the real number",
      picture: `${PICTURE}box.webp`,
      alt: "An open box with one bearing left in it. Its label says 5",
      idea: "Every plan rests on how much you have. If that number is wrong, a perfect calculation gives a wrong answer. So check it yourself when it matters.",
      points: [
        { head: "Systems lag behind reality", text: "A missing record shows more than there is. Normally that is a small error. In a shortage it is the whole margin." },
        { head: "Look inside", text: "A box is not a number of parts. Its label tells you what it once held." },
        { head: "Only usable parts help you", text: "In a shortage people like to count everything. A rusty part will not keep a machine running." },
      ],
      example: "The system shows 9. You find a full box of 4, a box with 1 left and a wet box. You have 5.",
      keep: "Plan with what you have seen.",
    },
    {
      id: "lasts",
      title: "How long will it last?",
      picture: `${PICTURE}planner.webp`,
      alt: "The wall planner with a red magnet, a blue magnet and red tape on the days between them",
      idea: "Stock can be read as time. If you know how much you have and how fast it is used, you know the day it ends. That is called days of cover.",
      points: [
        { head: "Take off what is already promised", text: "Planned work will use parts too. They are on the shelf, but they are no longer free." },
        { head: "Turn pieces into days", text: "Multiply the free pieces by the days that one piece lasts." },
        { head: "Compare the two dates", text: "If the stock ends after the delivery, you have a margin. If it ends before, you have a gap, and its size tells you how much help you need." },
      ],
      example: "6 good ones, and 2 are planned for an overhaul: 4 are free. One lasts 3 days, so 4 x 3 = 12 days. The delivery comes in 16 days. The gap is 4 days.",
      keep: "Free pieces x days each = days of cover.",
    },
    {
      id: "ways",
      title: "Three ways to close a gap",
      picture: `${PICTURE}phone.webp`,
      alt: "The desk phone on the counter, with keys for the supplier, maintenance and production",
      idea: "A shortage is a gap between supply and need. So there are only three things you can do: bring supply forward, push need back, or accept the gap because it is not really there.",
      points: [
        { head: "Get parts sooner", text: "Express delivery, a small order elsewhere, a part of the order first. You pay money to buy time." },
        { head: "Need them later", text: "Planned work can often move. This is easy to forget because it means asking people, but it may cost nothing." },
        { head: "Do nothing, on purpose", text: "If your cover is longer than the delay, waiting is the right decision. Paying to feel safe is a waste." },
      ],
      example: "The gap is 4 days and one bearing lasts 3. One extra is not enough, two are. Or the overhaul moves by a week and frees two bearings.",
      keep: "Choose the cheapest way that is sure to work in time.",
    },
    {
      id: "same",
      title: "Solutions that only look like solutions",
      picture: `${PICTURE}twin.webp`,
      alt: "Two bins side by side: B2-2 with 6204-2RS and B2-3 with 6204-ZZ",
      idea: "Under pressure a quick answer feels good. Test it with one question: does this remove the problem, or does it move it somewhere else?",
      points: [
        { head: "The almost right part", text: "Same size does not mean same job. A part made for other conditions fails early, and you have the stop anyway." },
        { head: "Borrowing", text: "Taking parts that are kept for another machine moves the stop. It does not prevent it." },
        { head: "The cheap promise", text: "A price is certain and a delivery date is not. Judge a supplier by how often past promises were kept." },
      ],
      example: "6204-ZZ fits where 6204-2RS fits, but it lets water in, and this line is washed. A supplier at half the price was on time 3 times out of 9.",
      keep: "The exact part, from someone who delivers.",
    },
    {
      id: "tell",
      title: "Communicate, record, follow up",
      picture: `${PICTURE}done.webp`,
      alt: "The display after the delivery came in time: what was spent, and what a stop would have cost",
      idea: "A shortage is a shared problem. People can only help with what they know, and they can help most when there is still time.",
      points: [
        { head: "Bad news early is good news", text: "With a week of warning others can change their plans. After the stop they can only wait." },
        { head: "Keep the first promise visible", text: "If the old date is replaced by the new one, the delay vanishes from history. Then nobody can tell good suppliers from bad ones." },
        { head: "Follow up before the date, not after", text: "A check while there is time can still change something. A check afterwards only confirms it." },
      ],
      example: "Promised for the 12th, now the 22nd: you keep the 12th and add the 22nd. You call again on the 20th, not on the 23rd.",
      keep: "Tell early, keep the history, check before it is due.",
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
