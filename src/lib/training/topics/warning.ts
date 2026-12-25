import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. When a warning comes follows machineWatch.ts
// (2 times normal and 3 or more in 30 days; under 40% of the usual life). Tags and hold shelf are our own proposal.

const PICTURE = "/training/warning-";

export const WARNING: Topic = {
  id: "warning",
  title: "Act on a machine warning",
  about: "A machine uses more parts than normal. Find out why, tell the right people and keep good stock.",
  poster: `${PICTURE}bench.webp`,
  lessons: [
    {
      id: "warning",
      title: "What a warning can and can't tell you",
      picture: `${PICTURE}tray.webp`,
      alt: "A blue tray on the workbench with five old bearings, each with a tag that says how long it ran",
      idea: "Every machine uses parts at its own steady pace. A change in that pace is often the first sign of trouble, long before anybody hears or sees it. That is what a warning looks for.",
      points: [
        { head: "Compare with itself, not with others", text: "Five parts a month can be normal for one machine and alarming for another. Only its own history tells you." },
        { head: "Two signs: too many and too soon", text: "Either more parts are used than normal, or one part lasts much shorter than the ones before it." },
        { head: "A signal is not a cause", text: "The numbers show that something changed. Why it changed has to be found by a person looking at real things." },
      ],
      example: "Our app warns when a machine uses at least 2 times its normal number in 30 days, and 3 or more. Or when a part lasts less than 40% of its usual time.",
      keep: "A warning is a question, not an answer.",
    },
    {
      id: "record",
      title: "Doubt the data first",
      picture: `${PICTURE}bin.webp`,
      alt: "An open bin with three boxes, each label showing the number of pieces and the batch",
      idea: "A warning is made from records, and records are made by people. Before you look for a fault in a machine, make sure that the event really happened.",
      points: [
        { head: "Check the cheapest explanation first", text: "Counting a bin takes minutes. Opening a machine takes hours. Start where being wrong costs least." },
        { head: "Use two sources that don't depend on each other", text: "The shelf and the system can't make the same mistake. If they disagree, one record is wrong." },
        { head: "Know the usual typing mistakes", text: "The same job saved twice, or one digit wrong, looks just like heavy use." },
      ],
      example: "The app shows 3 and the bin holds 5. One job is in the record twice, with 2 pieces each. The machine never used them.",
      keep: "Is it true? Ask that before you ask why.",
    },
    {
      id: "burnt",
      title: "Reading damage: water and heat",
      picture: `${PICTURE}rust-heat.webp`,
      alt: "Left: a bearing full of brown rust. Right: a bearing with blue and purple steel and black, dry grease",
      idea: "A failed part carries the story of its failure. Colour is the easiest thing to read, because water and heat each change steel and grease in their own way.",
      points: [
        { head: "Water leaves brown and milky", text: "Rust forms where water touches steel. Grease mixed with water turns pale and milky. The question is then how the water got in." },
        { head: "Heat leaves blue and black", text: "Hot steel turns yellow, then purple, then blue. Grease burns black and hard." },
        { head: "Heat is often a result", text: "Steel doesn't get hot by itself. Usually it is rubbing, and most often because the grease was missing." },
      ],
      example: "A bearing is brown inside, and the job card says it stopped after the wash. Another is blue, and its card says no grease came out. Each time, two clues agree.",
      keep: "Brown is water. Blue is heat.",
    },
    {
      id: "dents",
      title: "Reading damage: force and normal wear",
      picture: `${PICTURE}dents-even.webp`,
      alt: "Left: a bearing with bright dents and a crack in its outer ring. Right: a clean bearing with golden grease",
      idea: "Not every early failure starts while the machine runs. Some parts are damaged on the day they are fitted. And some old parts are not damaged at all: they simply did their work.",
      points: [
        { head: "Force leaves local marks", text: "A blow makes bright dents in one place. Wear is even all the way around." },
        { head: "Every part has a life", text: "Clean steel and golden grease at the end mean that all was well. Planned replacement is not a failure." },
        { head: "One part is a story, several are a pattern", text: "A single part can mislead you. If most show the same damage, you can start to trust it." },
      ],
      example: "Three old bearings have bright dents on the outer ring, and a card says “fitted by hammer”. The ring was hurt before the first day of work.",
      keep: "Look at all sides, then compare several.",
    },
    {
      id: "batch",
      title: "Is it the part or the place?",
      picture: `${PICTURE}batch.webp`,
      alt: "Left: a seal with the name PRECISON, one letter missing. Right: used boxes with their batch numbers",
      idea: "When parts fail early there are two suspects: the parts themselves, or the machine they work in. A batch number separates the two, because it tells you which parts were made together.",
      points: [
        { head: "Same batch, many failures", text: "What they share is where they were made. That points to the parts. A wrong name or rough finish makes it stronger." },
        { head: "Different batches, same failure", text: "What they share is where they worked. That points to the machine." },
        { head: "Look for the exception", text: "One good part from another batch in the same machine tells you more than another bad one." },
      ],
      example: "Four bad ones come from batch S2489, and a good one from K2712 ran in the same machine. The batch is the suspect. Read each digit: S2498 is a different batch.",
      keep: "Ask what the failed ones have in common.",
    },
    {
      id: "tell",
      title: "Report so that others can act",
      picture: `${PICTURE}keep.webp`,
      alt: "The tray of old bearings with a green and white tag that says keep, do not throw away",
      idea: "You see one side of the problem, and others see the rest. A good report gives them your facts without your guesses mixed in, and keeps the proof for them.",
      points: [
        { head: "Evidence can't be replaced", text: "Once the old parts are thrown away, nobody can check anything. Mark them, so that a tidy colleague doesn't clean them up." },
        { head: "Facts before opinions", text: "How many, which part, since when, what it looks like, where it is now. A guess that sounds like a fact sends people the wrong way." },
        { head: "Send it to the one who can change it", text: "Water, heat and fitting belong to maintenance. Bad parts belong to the supplier, and maintenance should know too." },
      ],
      example: "“A3S Filler: 5 bearings since 1 November, 4 rusty inside, kept on the bench.” One line, and everything needed is in it.",
      keep: "Say what you saw. Leave the repair to those who repair.",
    },
    {
      id: "hold",
      title: "Contain the problem",
      picture: `${PICTURE}hold.webp`,
      alt: "The hold shelf with two boxes that carry a red on hold tag",
      idea: "Finding a bad batch does not stop it. As long as the parts can be reached, someone will use them. Containing means: bad stock can't be used, and good stock still can.",
      points: [
        { head: "All of it", text: "One box that is missed is enough to repeat the failure. Look in every place the batch could be." },
        { head: "Only it", text: "Blocking good parts as well feels safe, but it creates the next shortage." },
        { head: "Then count what is left", text: "Parts on hold are in the building but not available. Order by what is available." },
      ],
      example: "Two boxes of S2489 get a red tag, and S2498 stays in the bin. The app shows 11, 8 are on hold, so 3 are left. The reorder point is 5: time to order.",
      keep: "Bad out, good in, and enough for the next job.",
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
