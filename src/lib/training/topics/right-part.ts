import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The procedure follows DLMI-SP-01.
// Bearing facts are the ISO 15 sizes and the usual maker suffixes.

const PICTURE = "/training/";

export const RIGHT_PART: Topic = {
  id: "right-part",
  title: "Get the right part to a stopped machine",
  about: "A machine is down. Find out which part it needs, take it, record it and hand it over.",
  lessons: [
    {
      id: "job",
      title: "Why spare parts matter",
      picture: `${PICTURE}job.webp`,
      alt: "A parts request on a clipboard, marked urgent",
      idea: "A factory earns only while its machines run. Machines wear out, so parts will fail. A spare parts store exists to turn a long stop into a short one.",
      points: [
        { head: "Downtime costs more than the part", text: "When one machine in a line stops, everything before and after it waits too. The part may be cheap. The waiting is not." },
        { head: "Speed and accuracy pull against each other", text: "Under pressure people skip checks. But a wrong part means the repair is done twice, so a quick check is the faster way." },
        { head: "Every request answers three questions", text: "Which machine, what is wrong, and how many. If one answer is missing, you are guessing." },
      ],
      example: "A job card says: A3S Filler, noisy bearing, 2 pcs. Those few words tell you where the part goes, what to look for and how many to take.",
      keep: "Right part first, then speed.",
    },
    {
      id: "safety",
      title: "Safety in a store",
      picture: `${PICTURE}gear.webp`,
      alt: "Safety shoes, hi-vis vests and gloves on the wall by the door",
      idea: "Most store accidents are ordinary ones: something falls, something moves, something is sharp. Safety gear works because it is worn every time, not only when the job looks dangerous.",
      points: [
        { head: "Things fall", text: "Metal parts are small but heavy. Safety shoes protect the part of you that is under them." },
        { head: "Things move", text: "Trolleys and people share narrow aisles. A hi-vis vest makes you easy to see before you are close." },
        { head: "Hands and parts harm each other", text: "Edges cut and oil irritates skin. It also works the other way: sweat holds salt, and salt starts rust on clean steel." },
      ],
      example: "Our store has a yellow line on the floor. Shoes, vest and gloves go on before it, even if you only need one small box.",
      keep: "Gear is a habit, not a decision.",
    },
    {
      id: "code",
      title: "How a part code works",
      picture: `${PICTURE}worn.webp`,
      alt: "A worn bearing with one digit of its code rubbed away",
      idea: "A part code is a short language. Each group of characters describes one property. If you can read it, you know the part without measuring it, and you can see how two similar parts differ.",
      points: [
        { head: "Numbers describe size", text: "On common ball bearings the last two digits give the hole: from 04 up, multiply by 5 to get millimetres. The digit before them tells how thick the bearing is around that hole." },
        { head: "Letters describe the version", text: "Two parts can have the same size and still not do the same job. 2RS means rubber seals, which keep water out. ZZ means metal shields, which stop dust but not water." },
        { head: "Similar is not equal", text: "Codes are close together because the parts are related, not because you can swap them. One different character is a different part." },
      ],
      example: "6204-2RS has a 20 mm hole (04 x 5) and rubber seals. With the same hole, 6004 is 42 mm outside, 6204 is 47 mm and 6304 is 52 mm.",
      keep: "Read the whole code. Every character means something.",
    },
    {
      id: "measure",
      title: "Identify a part by measuring",
      picture: `${PICTURE}outer.webp`,
      alt: "A digital caliper across the outside of a worn bearing",
      idea: "Labels wear off, but sizes stay. Most standard parts are made to fixed international sizes, so a few good measurements lead you back to the code.",
      points: [
        { head: "Measure what makes it fit", text: "For a round part that is the hole, which sits on the shaft, and the outside, which sits in the housing." },
        { head: "One size is rarely enough", text: "Makers offer several parts with the same hole for light and heavy work. A second size tells them apart." },
        { head: "Use the right side of the tool", text: "A caliper has small jaws for inside sizes and large jaws for outside sizes. Measure across the widest place, or the number is too small." },
      ],
      example: "You measure a 25 mm hole. That fits 6005, 6205 and 6305. The outside is 52 mm, and only 6205 has both.",
      keep: "Two sizes that agree beat one guess.",
    },
    {
      id: "shelf",
      title: "How a store is organised",
      picture: `${PICTURE}rack.webp`,
      alt: "Rack B with blue bins, each with a printed shelf label",
      idea: "Nobody can remember where hundreds of parts are. So a store works like a town: every place has an address, and the system knows what lives at each one.",
      points: [
        { head: "An address goes from big to small", text: "Rack first, then the bay in that rack, then the place in that bay. You narrow it down step by step." },
        { head: "Similar parts live side by side", text: "This makes a store tidy, but it also makes mistakes easy. The neighbour of the right part is often almost the right part." },
        { head: "A scan checks what eyes assume", text: "Your eyes see what you expect. A scanner compares the real label with the job, without expecting anything." },
      ],
      example: "B2-7 is rack B, bay 2, place 7. Places run five across from the top left, so 7 is the second one in the second row.",
      keep: "Go to the address, then let the scan confirm it.",
    },
    {
      id: "box",
      title: "Stock gets old and gets hurt",
      picture: `${PICTURE}damaged.webp`,
      alt: "A box of bearings with a crushed corner and water stains",
      idea: "A part on a shelf looks as if nothing happens to it. But grease dries, rubber hardens and moisture gets in. Good stock keeping means using parts while they are still good.",
      points: [
        { head: "First in, first out", text: "Use what arrived first. Then nothing stays long enough to go bad. The date decides, not the position on the shelf." },
        { head: "The box is a witness", text: "A crushed or wet box tells you what the part went through. Damage inside may be too small to see and still end its life early." },
        { head: "Separate bad stock at once", text: "A bad part left among good ones will be used by somebody in a hurry. It needs its own, clearly marked place." },
      ],
      example: "Boxes from February, May and August are on the shelf. You choose February. If that box is wet, it goes in the red bin and May is next.",
      keep: "The oldest good one.",
    },
    {
      id: "record",
      title: "Why every movement is recorded",
      picture: `${PICTURE}tray.webp`,
      alt: "The green hand-over tray on the store counter",
      idea: "A stock system can't see the shelf. It only knows what people tell it. Each record keeps the number on the screen equal to the number on the shelf.",
      points: [
        { head: "Records decide what is ordered", text: "The system orders when the number gets low. If parts leave without a record, it believes there is enough and does nothing." },
        { head: "Later means never", text: "Memory fades within hours, and the next job pushes it out. A record made at the shelf is complete because everything is in front of you." },
        { head: "A record also explains", text: "With the machine and the reason, use becomes a pattern. That is how a machine that eats too many parts is noticed." },
      ],
      example: "Two bearings are taken and one is recorded. The screen now shows one too many. Nobody notices until a machine is down and the bin is empty.",
      keep: "No part leaves without a record. And it stays in its packet until it is fitted, because dust is its enemy.",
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
};
