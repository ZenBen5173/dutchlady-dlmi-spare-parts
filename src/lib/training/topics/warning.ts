import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. When a warning comes follows machineWatch.ts
// (2 times normal and 3 or more in 30 days; under 40% of the usual life). Tags and hold shelf are our own proposal.

const PICTURE = "/training/warning-";

export const WARNING: Topic = {
  id: "warning",
  title: "Act on a machine warning",
  about: "A machine uses more parts than normal. Find out why, tell the right people and keep good stock.",
  poster: `${PICTURE}bench.jpg`,
  lessons: [
    {
      id: "warning",
      title: "What the warning means",
      picture: `${PICTURE}tray.jpg`,
      alt: "A blue tray on the workbench with five old bearings, each with a tag that says how long it ran",
      points: [
        { head: "Too many", text: "A machine used at least 2 times its normal number of one part in 30 days, and 3 or more." },
        { head: "Too early", text: "A part is normally changed at a steady pace. This one had to be changed again after less than 40% of that time." },
        { head: "It does not say what is broken", text: "The app only sees that something is unusual. You find out why. Maintenance does the repair." },
      ],
      keep: "A warning is a question: why so many?",
    },
    {
      id: "record",
      title: "First check the record",
      picture: `${PICTURE}bin.jpg`,
      alt: "An open bin with three boxes, each label showing the number of pieces and the batch",
      points: [
        { head: "Count the bin", text: "Add up the pieces on every box. Compare the total with the number in the app." },
        { head: "More in the bin than in the app", text: "Then a record is wrong. Maybe one job was saved twice, or someone typed 4 instead of 1." },
        { head: "Compare with the job cards", text: "The card says how many bearings were really changed. If the record says more, correct the record." },
      ],
      keep: "Is the record right? Ask that before you blame a machine.",
    },
    {
      id: "burnt",
      title: "Water and heat",
      picture: `${PICTURE}rust-heat.jpg`,
      alt: "Left: a bearing full of brown rust. Right: a bearing with blue and purple steel and black, dry grease",
      points: [
        { head: "Brown rust and pale, milky grease: water", text: "Water got past the seal. Machines are washed often, so look for the word wet on the job cards." },
        { head: "Blue or purple steel: heat", text: "Steel changes colour when it gets very hot. The grease turns black and hard." },
        { head: "Heat often means no grease", text: "Without grease, steel rubs on steel. Look for hot, burnt or no grease on the cards." },
      ],
      keep: "Brown is water. Blue is heat.",
    },
    {
      id: "dents",
      title: "Hammer marks and normal wear",
      picture: `${PICTURE}dents-even.jpg`,
      alt: "Left: a bearing with bright dents and a crack in its outer ring. Right: a clean bearing with golden grease",
      points: [
        { head: "Bright dents on the ring: bad fitting", text: "Someone hit the bearing in with a hammer. That damages the balls and the ring before the first day." },
        { head: "Clean steel and golden grease: normal", text: "This one simply did its work. Every bearing wears out in the end." },
        { head: "Look at several", text: "One old bearing can mislead you. When most of them show the same damage, you know more." },
      ],
      keep: "Turn it over, use the magnifier, then compare.",
    },
    {
      id: "batch",
      title: "One batch or different batches",
      picture: `${PICTURE}batch.jpg`,
      alt: "Left: a seal with the name PRECISON, one letter missing. Right: used boxes with their batch numbers",
      points: [
        { head: "All bad ones from one batch", text: "Then the parts are probably bad, not the machine. A wrong name or rough steel makes it more certain." },
        { head: "Bad ones from different batches", text: "Then it is not the supplier. Something at the machine kills good bearings." },
        { head: "Read every digit", text: "Batch S2489 and S2498 are not the same. The boxes look alike." },
      ],
      keep: "Same damage and same batch: suspect the parts.",
    },
    {
      id: "tell",
      title: "Keep the evidence and say the facts",
      picture: `${PICTURE}keep.jpg`,
      alt: "The tray of old bearings with a green and white tag that says keep, do not throw away",
      points: [
        { head: "Never throw the old parts away", text: "Maintenance and the supplier want to see them. Tag them, so nobody else cleans them up." },
        { head: "Say what you saw", text: "How many, which part, since when and what they look like. “5 bearings since 1 November, all rusty inside” helps." },
        { head: "Do not say how to repair it", text: "Water, heat or fitting: tell maintenance. Bad batch: tell the supplier, and tell maintenance too." },
      ],
      keep: "Facts and old parts. Leave the repair to maintenance.",
    },
    {
      id: "hold",
      title: "Put bad stock on hold",
      picture: `${PICTURE}hold.jpg`,
      alt: "The hold shelf with two boxes that carry a red on hold tag",
      points: [
        { head: "Tag every box of the bad batch", text: "If one stays in the bin, the next person takes it and the machine stops again." },
        { head: "Leave the other batches", text: "They are good. The next breakdown needs them." },
        { head: "Then look at what is left", text: "Stock on hold does not count. If the good stock is below the reorder point, order more." },
      ],
      keep: "Bad batch out, good stock in, enough for the next job.",
    },
  ],
  questions: [
    { id: "q1", lesson: "warning", ask: "The warning says: 5 used in 30 days, normally 1. What do you know for sure?", options: ["The records show far more use than normal", "The machine has a broken shaft", "The supplier has sent bad bearings", "Somebody has taken bearings home"], why: "The app compares records. It sees that something is unusual, but not why." },
    { id: "q2", lesson: "warning", ask: "A bearing normally lasts 60 days. The new one lasted 9 days. Only 2 were used this month. Is there a warning?", options: ["Yes, it failed far too early", "No, 2 is too few for a warning", "No, not before 60 days are over", "Yes, but only if the machine stopped"], why: "There are two kinds: too many, and too early. 9 days is less than 40% of 60." },
    { id: "q3", lesson: "record", ask: "You get a warning. What do you check first?", options: ["If the record agrees with the bin", "If the machine sounds different", "If another supplier is cheaper", "If the bearing can be repaired"], why: "A wrong record gives a warning too. Counting takes two minutes." },
    { id: "q4", lesson: "record", ask: "The app says 3, but you count 5 in the bin. Job WR-2231 is in the record twice, both with 2 pcs. What happened?", options: ["One job was saved two times", "Two pieces came back from the machine", "The last delivery was too big", "Two different jobs used 2 each"], why: "The same job twice, and exactly 2 too many in the bin. The bearings were never taken." },
    { id: "q5", lesson: "burnt", ask: "The old bearing has brown spots inside and pale, milky grease. What does that tell you?", options: ["Water got in", "It ran without grease", "It was hit with a hammer", "It is simply old"], why: "Rust needs water. Grease mixed with water turns pale and milky." },
    { id: "q6", lesson: "burnt", ask: "The steel is blue and purple, and the grease is black and hard. Which job card fits?", options: ["“Shaft too hot to touch, no grease came out.”", "“Wet inside, stopped after the wash.”", "“Fitted by hammer, noisy from the start.”", "“Yearly service, all 4 changed.”"], why: "Blue steel means great heat. Without grease, steel rubs on steel and gets hot." },
    { id: "q7", lesson: "dents", ask: "Three old bearings have bright dents on the outer ring. They come from three batches. Who do you tell?", options: ["Maintenance, because of how they were fitted", "The supplier, because the parts were weak", "Nobody, dents are normal after use", "The cleaners, because of the washing"], why: "Dents on the ring come from hitting it. Three batches means the supplier is not the reason." },
    { id: "q8", lesson: "dents", ask: "All 4 old bearings have clean steel and golden grease. The card says: yearly service. What do you do?", options: ["Note why, and mark the warning as checked", "Put the rest of the stock on hold", "Ask maintenance to open the machine", "Report the supplier for bad quality"], why: "Nothing is wrong. A planned service changes the whole set at once, and the app only sees the number." },
    { id: "q9", lesson: "batch", ask: "Four bad bearings all came from batch S2489. A good old one came from K2712. What do you think first?", options: ["Batch S2489 is bad", "The machine breaks every bearing", "K2712 is the next to fail", "The boxes were mixed up in the store"], why: "Only one batch failed, and another one worked in the same machine. That points to the parts." },
    { id: "q10", lesson: "batch", ask: "The job card says: “Our guess: bad bearings again?” The rusty ones come from three batches. What do you believe?", options: ["The rust and the batches, not the guess", "The guess, because the fitter was there", "The guess, because it is on the card", "Neither, until the next one fails"], why: "A guess is not a fact. Rust in three batches means water at the machine, not bad parts." },
    { id: "q11", lesson: "tell", ask: "Someone wants to clear the bench and throw the old bearings away. What do you say?", options: ["Keep them until maintenance has seen them", "Fine, there is a photo of one of them", "Keep only the best looking one", "Fine, the job cards say enough"], why: "The damage on the old parts is the proof. Once they are gone, nobody can check the cause." },
    { id: "q12", lesson: "tell", ask: "Which message helps maintenance most?", options: ["“A3S Filler: 5 bearings since 1 Nov, 4 rusty inside, kept on the bench.”", "“The filler is eating bearings again, please do something about it.”", "“Please change the shaft and the cover on the A3S Filler today.”", "“We have a problem with bearings, call me when you have some time.”"], why: "It says which machine, how many, since when, what was seen and where the parts are." },
    { id: "q13", lesson: "hold", ask: "Batch S2489 is bad. The bin has two boxes of S2489 and one of S2498. What goes on hold?", options: ["The two boxes of S2489", "All three boxes, to be safe", "Only the box that is open", "None, until the supplier answers"], why: "S2498 is another batch and is good. If you hold it too, there is nothing for the next breakdown." },
    { id: "q14", lesson: "hold", ask: "The app shows 11 in stock, but 8 of them are on hold. The reorder point is 5. What do you do?", options: ["Order more, only 3 good ones are left", "Nothing, 11 is well above 5", "Take 2 back from hold to reach 5", "Wait until the good ones are used"], why: "Stock on hold can't be used. 11 minus 8 is 3, and that is below 5." },
  ],
};
