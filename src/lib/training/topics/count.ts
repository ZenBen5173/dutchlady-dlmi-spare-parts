import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The steps, limits and reasons are those of the
// app's own stock count (src/lib/counts.ts and src/components/count).

const PICTURE = "/training/count-";

export const COUNT: Topic = {
  id: "count",
  title: "Count the stock",
  about: "Count what is really there and explain every difference.",
  poster: `${PICTURE}order.jpg`,
  lessons: [
    {
      id: "why",
      title: "Why we count",
      picture: `${PICTURE}bin.jpg`,
      alt: "An open bin with two boxes of bearings and loose cartons beside them",
      points: [
        { head: "Numbers go wrong slowly", text: "Someone takes 2 and forgets to record it. A box lands in the wrong bin. A wet box is thrown away." },
        { head: "The app believes the number", text: "It says 4 on the shelf, so nobody orders. The shelf has 1. At the next breakdown the machine waits." },
        { head: "A count finds it in time", text: "You compare the shelf with the app, correct the number and learn what went wrong." },
      ],
      keep: "The shelf is the truth. The app only repeats what it was told.",
    },
    {
      id: "start",
      title: "Before you count",
      picture: `${PICTURE}task.jpg`,
      alt: "A stock count task on a clipboard, with five bins to count",
      points: [
        { head: "Read the task", text: "It says which bins to count. Then put on your shoes, vest and gloves." },
        { head: "The parts are locked", text: "Until the count is signed off, nobody can take or add these parts in the app. If someone asks, tell them to wait." },
        { head: "You count blind", text: "The app hides its own number until you have typed yours. If you knew it, you would stop looking when you reached it." },
      ],
      keep: "Nothing goes in or out while you count.",
    },
    {
      id: "order",
      title: "One bin at a time",
      picture: `${PICTURE}order.jpg`,
      alt: "Rack B with a green tag on each bin that is counted. The next bin has none yet",
      points: [
        { head: "Go in shelf order", text: "B2-1, then B2-2, then B2-3. No bin is missed and none is counted twice." },
        { head: "Scan, then count", text: "The scan opens the right part on the handheld. Bins side by side look alike." },
        { head: "Type it at the bin", text: "Save the number before you go on. Five numbers in your head become four." },
      ],
      keep: "Scan, count, type. Then the next bin.",
    },
    {
      id: "boxes",
      title: "Count what is really there",
      picture: `${PICTURE}open.jpg`,
      alt: "An opened box of bearings with some of the cartons missing",
      points: [
        { head: "Sealed box: trust the label", text: "The tape is whole, so all the pieces are inside. Keep it closed." },
        { head: "Cut tape: count inside", text: "The label says how many there were when it arrived, not how many are left." },
        { head: "Loose pieces and the back", text: "Add the single cartons beside the boxes. Then pull the bin right out: small boxes hide behind big ones." },
      ],
      keep: "Sealed boxes, opened boxes, loose pieces, then look behind.",
    },
    {
      id: "belong",
      title: "Things that do not belong",
      picture: `${PICTURE}wrong.jpg`,
      alt: "Two boxes in one bin with different bearing codes on their labels",
      points: [
        { head: "Read the code on every box", text: "6204-2RS and 6204-ZZ come in the same kind of box. Only the letters differ." },
        { head: "Wrong part: move it", text: "Put it back in its own bin. Left where it is, it makes two bins wrong: one too many here, one too few there." },
        { head: "Damaged: red bin", text: "Wet or crushed boxes are not good stock. Take them out and do not count them." },
      ],
      keep: "Count only good stock of the part on the shelf label.",
    },
    {
      id: "again",
      title: "Count again, then find out why",
      picture: `${PICTURE}slip.jpg`,
      alt: "A handwritten slip from the bin: some pieces were taken and not recorded",
      points: [
        { head: "The app asks for a second count", text: "It does when you are 2 or more pieces and at least 5% off, or when the gap is worth RM 500 or more." },
        { head: "Start from zero", text: "Go back to the bin and count every piece again. Do not type the same number from memory." },
        { head: "Look for the reason", text: "A slip of paper, a box next door, something in the red bin. Choose the reason that fits. “Not known” is only for when you have looked and found nothing." },
      ],
      keep: "First count again. Then ask why.",
    },
    {
      id: "honest",
      title: "Never make it fit",
      picture: `${PICTURE}done.jpg`,
      alt: "Five counted bins in rack B, each with a green tag",
      points: [
        { head: "Send what you counted", text: "Changing your number to match the app hides the problem. The next person finds an empty bin." },
        { head: "A difference is not your fault", text: "Finding it is the job. Nobody can fix a gap they can't see." },
        { head: "A second person signs", text: "Send the count for sign-off. Someone who did not count checks it. Only then does the stock change." },
      ],
      keep: "Your count, your reason, their signature.",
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
