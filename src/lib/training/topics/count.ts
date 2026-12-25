import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The steps, limits and reasons are those of the
// app's own stock count (src/lib/counts.ts and src/components/count).

const PICTURE = "/training/count-";

export const COUNT: Topic = {
  id: "count",
  title: "Count the stock",
  about: "Count what is really there and explain every difference.",
  poster: `${PICTURE}order.webp`,
  lessons: [
    {
      id: "why",
      title: "Why stock numbers drift",
      picture: `${PICTURE}bin.webp`,
      alt: "An open bin with two boxes of bearings and loose cartons beside them",
      idea: "A stock number is a memory of many small events. If one event is missed, the number is wrong, and it stays wrong. Counting is how a store corrects its memory.",
      points: [
        { head: "Errors are small and human", text: "A part taken in a hurry, a box in the wrong place, a damaged one thrown away. No single one looks important, but they add up." },
        { head: "A wrong number causes wrong decisions", text: "Too high, and nobody orders. Too low, and money is spent on parts you already have." },
        { head: "Finding out early is cheap", text: "A gap found in a count costs minutes. The same gap found in a breakdown costs hours." },
      ],
      example: "The screen says 4 and the shelf holds 1. The system sees no reason to order, so the next breakdown starts with an empty bin.",
      keep: "The shelf is the truth. The screen only repeats what it was told.",
    },
    {
      id: "start",
      title: "What makes a count fair",
      picture: `${PICTURE}task.webp`,
      alt: "A stock count task on a clipboard, with five bins to count",
      idea: "A count is a measurement. Like any measurement it needs fixed conditions: nothing may change while you measure, and you must not know the answer you are hoping for.",
      points: [
        { head: "Freeze the stock", text: "If parts come and go during a count, the result describes no real moment. That is why counted parts are locked until the end." },
        { head: "Count blind", text: "People who know the expected number stop when they reach it. Without it, they count what is there." },
        { head: "Know the limits first", text: "Decide exactly which places are part of the count. Otherwise something is counted twice or not at all." },
      ],
      example: "Your task lists five bins. The app locks those parts and hides its own number until yours is typed. A colleague who wants two of them has to wait.",
      keep: "Nothing moves, and nobody peeks.",
    },
    {
      id: "order",
      title: "Work in a fixed order",
      picture: `${PICTURE}order.webp`,
      alt: "Rack B with a green tag on each bin that is counted. The next bin has none yet",
      idea: "Counting is simple, but doing it a hundred times without a mistake is not. A fixed order takes the thinking out, so your attention stays on the parts.",
      points: [
        { head: "Follow the shelf, not your eye", text: "Going place by place means nothing is skipped or repeated. Jumping to the easy ones is how places are forgotten." },
        { head: "Confirm before you count", text: "Scanning ties your number to the right part. A perfect count written on the wrong part makes two mistakes." },
        { head: "Write at once", text: "Short-term memory holds only a few numbers, and one interruption wipes them out." },
      ],
      example: "You go B2-1, B2-2, B2-3. At each one: scan, count, type. Only then do you take a step to the next.",
      keep: "Scan, count, write. Then move on.",
    },
    {
      id: "boxes",
      title: "Count what is there, not what is written",
      picture: `${PICTURE}open.webp`,
      alt: "An opened box of bearings with some of the cartons missing",
      idea: "A label describes the past: what a box held when it was packed. A count describes the present. The skill is to know when the past can still be trusted.",
      points: [
        { head: "An unbroken seal can be trusted", text: "Nothing has gone in or out, so the label still holds. Opening it only creates a new source of mistakes." },
        { head: "A broken seal can't", text: "From the moment a box was opened, its label is only the highest number possible." },
        { head: "Assume something is hidden", text: "Small things slip behind big ones. A place has been counted when you have seen its back, not only its front." },
      ],
      example: "A bin holds a sealed box of 10, an opened box with 7 left inside, and 3 loose pieces. The count is 10 + 7 + 3 = 20.",
      keep: "Sealed, opened, loose, and then behind.",
    },
    {
      id: "belong",
      title: "What counts as stock",
      picture: `${PICTURE}wrong.webp`,
      alt: "Two boxes in one bin with different bearing codes on their labels",
      idea: "Stock is not everything in the bin. It is every part that is the right one and ready to be used. The rest is there, but it must not be in the number.",
      points: [
        { head: "Right part", text: "Similar parts have similar boxes. Read the code on each one, because a stranger in the bin looks at home." },
        { head: "Right place", text: "A part in the wrong bin makes two numbers wrong: one too high, one too low. Moving it repairs both." },
        { head: "Right condition", text: "If you would not fit it in a machine, it is not stock. Take it out, so it can't be used or counted again." },
      ],
      example: "In the 6204-2RS bin lie a box of 6204-ZZ and a wet box. The first goes to its own bin, the second to the red bin. Neither is counted here.",
      keep: "Right part, right place, good condition.",
    },
    {
      id: "again",
      title: "Differences are information",
      picture: `${PICTURE}slip.webp`,
      alt: "A handwritten slip from the bin: some pieces were taken and not recorded",
      idea: "When a count and the system disagree, one of them is wrong. First make sure it is not the count. Then find out what happened, because the cause will happen again if nobody finds it.",
      points: [
        { head: "Repeat it honestly", text: "A second count is only worth something if you start at zero and forget the first one." },
        { head: "Spend effort where it matters", text: "One piece off in a hundred is noise. A large share or a lot of money deserves another look. Stores set limits for this." },
        { head: "Look for the story", text: "Pieces don't disappear. They were taken, moved, damaged or never there. Traces are usually close by." },
      ],
      example: "Our app asks for a second count when you are 2 or more pieces and at least 5% off, or RM 500 off. You are 3 short, and a slip in the bin says “Took 3 for the Packer”. The reason is: taken without logging.",
      keep: "First count again. Then ask why.",
    },
    {
      id: "honest",
      title: "An honest number",
      picture: `${PICTURE}done.webp`,
      alt: "Five counted bins in rack B, each with a green tag",
      idea: "A count has value only if people can believe it. The most dangerous number is not a wrong one. It is one that was made to look right.",
      points: [
        { head: "Don't bend the result", text: "Making the count fit the system hides the problem and passes it to the next person." },
        { head: "A difference is not an accusation", text: "If people fear differences, they stop reporting them. Finding one is a good count, not a bad one." },
        { head: "Two people, two roles", text: "The one who counts should not be the one who approves. It protects the stock, and it protects you." },
      ],
      example: "You count 16 twice and the app says 18. You send 16 with the reason. The stock changes only when a second person has signed.",
      keep: "Report what you found, not what was expected.",
    },
  ],
  questions: [
    { id: "q1", lesson: "start", ask: "Why does the handheld hide its own number until you have typed yours?", options: ["So you count everything and do not stop at the number you expect", "So other people in the store can't see how much stock there is", "Because the app does not know the number before you count", "So the count goes faster, with less to read on the screen"], why: "If you know it should be 18, you stop at 18 or look for one more. A blind count is an honest one." },
    { id: "q2", lesson: "boxes", ask: "A box says 12 pieces, but its tape is cut. What do you do?", options: ["Open it and count the cartons inside", "Count it as 12, because the label says so", "Count it as 11, because one was surely taken", "Leave it out and write a note for later"], why: "The label shows what arrived. Once the box is open, only counting tells you what is left." },
    { id: "q3", lesson: "boxes", ask: "A bin holds one sealed box of 10, an opened box with 7 cartons left and 3 loose cartons. What do you type?", options: ["20", "23", "17", "13"], why: "10 in the sealed box, 7 in the opened one and 3 loose make 20." },
    { id: "q4", lesson: "belong", ask: "In the 6204-2RS bin you find a sealed box marked 6204-ZZ. What do you do?", options: ["Move it to the 6204-ZZ bin and do not count it here", "Count it here, because the size is the same", "Leave it here and count it for the 6204-ZZ bin", "Put it in the red bin, because it is in the wrong place"], why: "It is good stock of another part. In its own bin it is counted once, in the right place." },
    { id: "q5", lesson: "belong", ask: "One of the boxes is wet and crushed. The label says 10. How do you count it?", options: ["Not at all: it goes in the red bin", "As 10, because the bearings are still inside", "As 5, because about half may be good", "As 10, with a note that the box is wet"], why: "Damaged pieces can't be used on a machine. If they stay in the number, someone will count on them." },
    { id: "q6", lesson: "again", ask: "The app asks you to count a bin again. What is the right way?", options: ["Go back, start from zero and count every piece", "Type the same number again, because you were careful", "Ask someone what the number was last month", "Add the pieces you think you missed the first time"], why: "A second count only helps if it is a real one. Most mistakes are found right here." },
    { id: "q7", lesson: "honest", ask: "You counted 16 twice. The app says 18. A colleague says: “Just type 18, then we can go home.” What do you do?", options: ["Keep 16 and give the reason you found", "Type 18, because the app is usually right", "Type 17, so the gap looks smaller", "Type 18 and put a note in the bin"], why: "The shelf has 16. Typing 18 only moves the problem to the next breakdown." },
    { id: "q8", lesson: "again", ask: "A slip in the bin says: “Took 3 for the Packer, will record later.” You are 3 short. Which reason do you choose?", options: ["Taken without logging", "The old number was wrong", "Not known", "Found in another bin"], why: "The slip explains the gap exactly: 3 pieces left the bin and nobody recorded it." },
    { id: "q9", lesson: "start", ask: "You are half way. A colleague wants 2 bearings from a bin in your count for a job tomorrow. What do you say?", options: ["Please wait until the count is signed off", "Take them, and I will change my number", "Take them, and record it tomorrow", "Take them from a bin I have finished"], why: "The parts are locked until sign-off. If pieces move now, your number is wrong before you send it." },
    { id: "q10", lesson: "order", ask: "Why do you count in shelf order, bin after bin?", options: ["So that no bin is missed or counted twice", "So that the heaviest boxes are counted last", "Because the app can't save bins in another order", "Because the oldest stock is always in the first bin"], why: "Jumping around is how bins are forgotten. The app lists them in shelf order for the same reason." },
    { id: "q11", lesson: "boxes", ask: "You counted everything you can see from the front. What is still missing?", options: ["Pull the bin right out and look behind the boxes", "Open every sealed box to check the label", "Weigh the bin to see if the number is right", "Count the front boxes a second time to be sure"], why: "Small boxes slide behind big ones. It takes a few seconds to look." },
    { id: "q12", lesson: "honest", ask: "You have sent the count. When does the stock in the app change?", options: ["When a second person has signed it off", "As soon as you press send", "At the end of the month", "When the next delivery arrives"], why: "Someone who did not count checks the differences first. You can't sign off your own count." },
    { id: "q13", lesson: "why", ask: "The app shows 6 bearings, but the bin is empty. What is the real danger?", options: ["Nobody orders more, and the next breakdown has no part", "The app stops working until the number is corrected", "The supplier sends 6 more bearings by mistake", "The bin is given to another part the same day"], why: "The app thinks there is enough. The gap shows only when a machine already stands still." },
    { id: "q14", lesson: "again", ask: "You are 12 short in one bin. In the bin next to it you find a box of 12 with this code. What do you do?", options: ["Put it in its own bin and count that bin again", "Type 12 more without going back to count", "Leave it there and choose “Not known”", "Leave it there and lower the number next door"], why: "The pieces were never lost. Put the box where it belongs, and the second count shows the true number." },
  ],
};
