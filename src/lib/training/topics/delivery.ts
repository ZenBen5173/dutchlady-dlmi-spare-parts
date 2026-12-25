import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The order of the work follows DLMI-SP-02 and the
// app's restock orders: Ordered, Goods received, Print labels, On the shelves.

const PICTURE = "/training/delivery-";

export const DELIVERY: Topic = {
  id: "delivery",
  title: "Receive a delivery",
  about: "Check it against the order, spot damage and put it on the right shelf.",
  poster: `${PICTURE}pallet.webp`,
  lessons: [
    {
      id: "why",
      title: "Why receiving matters",
      picture: `${PICTURE}pallet.webp`,
      alt: "Four cartons on a wooden pallet, just delivered",
      idea: "Receiving is the door between a supplier's world and yours. Whatever passes it without a check becomes your stock, and your problem.",
      points: [
        { head: "The first number is copied everywhere", text: "Orders, plans and counts all build on what was entered on arrival. A mistake here is repeated by every step after it." },
        { head: "Mistakes stay hidden", text: "A wrong entry causes no trouble on the day. It shows up weeks later, when someone needs the part." },
        { head: "Proof has a short life", text: "On arrival it is clear who is responsible. With every day that passes it is harder to show that a fault was not yours." },
      ],
      example: "Five pieces arrive and six are entered. All looks fine for a month. Then a machine stops, and the sixth piece does not exist.",
      keep: "Stock is only right if receiving is right.",
    },
    {
      id: "papers",
      title: "Three papers, three different claims",
      picture: `${PICTURE}papers.webp`,
      alt: "A delivery note on a clipboard next to our own purchase order",
      idea: "Buying leaves a trail of papers. Each one is a statement by somebody. Checking a delivery means comparing the statements with each other, and then with what is really there.",
      points: [
        { head: "Purchase order (PO): what we wanted", text: "Written by us. This is what the delivery is measured against." },
        { head: "Delivery note: what they say they sent", text: "Written by the supplier. It is a claim, not a proof. It can be wrong without anybody lying." },
        { head: "Goods received note (GRN): what we found", text: "Written by us after counting. Stock and payment should follow this one." },
      ],
      example: "The delivery note says PO-0047, so you open PO-0047, not PO-0074 from the same supplier. When you have counted, the app makes GRN-0047.",
      keep: "Wanted, claimed, found. Trust only the last one.",
    },
    {
      id: "outside",
      title: "What a signature means",
      picture: `${PICTURE}crushed.webp`,
      alt: "The back of a carton with a crushed corner and water stains",
      idea: "A signature on a delivery note moves responsibility from the carrier to you. Without remarks it says: everything arrived, and it looked fine.",
      points: [
        { head: "Check what can be seen now", text: "You can't check every part while the driver waits. You can check the number of cartons, who they are for and the state of each one." },
        { head: "Damage hides", text: "People put the good side to the front. Corners and the back tell you more, so look at every side." },
        { head: "Write first, then sign", text: "A remark written before the signature is evidence. A complaint afterwards is only an opinion." },
      ],
      example: "The note says 3 cartons and 4 arrive. One is addressed to another company, and one has a wet corner. Both facts go on the note, the wrong carton goes back, and then you sign.",
      keep: "Look first, write second, sign last.",
    },
    {
      id: "open",
      title: "Count and compare",
      picture: `${PICTURE}open.webp`,
      alt: "An open carton on the workbench with small bearing packets on brown paper",
      idea: "The outside tells you how the goods travelled. Only the inside tells you what they are. Three things can differ from the order: the kind, the number and the condition.",
      points: [
        { head: "Count without the answer in mind", text: "If you know what the number should be, you tend to find it. Count first, then compare." },
        { head: "Mixed goods look uniform", text: "A row of equal boxes suggests equal contents. Packing errors are usually a single odd piece, so read each code." },
        { head: "Finish one before you start the next", text: "Two open cartons become one pile. Then nobody can say what came in which. Cut only the tape, so the blade never reaches the parts." },
      ],
      example: "A carton should hold six 6204-2RS. Five are right and one says 6204-ZZ. The size is the same, but it is another part.",
      keep: "Read, count, write down. One carton at a time.",
    },
    {
      id: "problems",
      title: "When something is not right",
      picture: `${PICTURE}cage.webp`,
      alt: "A red wire cage with the sign On hold, do not use",
      idea: "A delivery that does not match is normal, not a disaster. What matters is that the difference is written down and the doubtful parts can't be used by mistake.",
      points: [
        { head: "Record reality, not the plan", text: "Only usable parts are stock. Missing, wrong and damaged ones are reported, so the supplier can replace them." },
        { head: "Isolate anything doubtful", text: "A marked and locked place does what a verbal warning can't: it still works when you are not there." },
        { head: "Judge by what may happen", text: "Some damage grows. Moisture inside a packet can become rust weeks later, so a wet part is treated as a damaged part." },
      ],
      example: "Two wet packets hold bearings that still shine. They are entered as damaged and go in the ON HOLD cage with a tag.",
      keep: "If you would not put it in a machine, keep it off the shelf.",
    },
    {
      id: "label",
      title: "A label is the memory of a box",
      picture: `${PICTURE}labels.webp`,
      alt: "A small label printer with three printed box labels coming out",
      idea: "Once a box is closed, nobody can see what is in it. From then on everybody trusts the label, so a wrong label is worse than none.",
      points: [
        { head: "It answers three questions", text: "What is it, how many are there, and since when is it here." },
        { head: "The date controls the order of use", text: "Without a date nobody can use the oldest first." },
        { head: "Match contents, not position", text: "Labels come out of a printer in some order. That order says nothing about the boxes in front of you. The code on the parts does." },
      ],
      example: "Three boxes and three labels lie on the bench. You read 6005-2RS on the pieces, and only then take the label with 6005-2RS.",
      keep: "Read the part, then choose the label.",
    },
    {
      id: "shelve",
      title: "Putting stock away",
      picture: `${PICTURE}bin.webp`,
      alt: "An open bin with two older boxes in front and the new box behind them",
      idea: "People take what is easiest to reach. So the way you fill a shelf decides which part is used first. A good system makes the right choice the easy one.",
      points: [
        { head: "New goods go behind", text: "If older stock is in front, first in, first out happens without anybody thinking about it." },
        { head: "Confirm the place", text: "A part in the wrong place is lost, even though it is in the building. Check the shelf label before you put it down." },
        { head: "Finished means finished", text: "Others act on the status you set. Set it when the last box is in place, not when it is nearly done." },
      ],
      example: "A bin has two older boxes. You pull them forward, put the new one behind, and press All on the shelves when every box of the order is in its bin.",
      keep: "Oldest in front, and done only when it is done.",
    },
  ],
  questions: [
    { id: "d1", lesson: "outside", ask: "The driver is in a hurry and says: “Just sign, you can check it later.” What do you do?", options: ["Check the cartons outside first, then sign", "Sign now and check them when the driver has left", "Sign now and write “not checked” in the app", "Ask the driver to come back tomorrow"], why: "Checking the outside takes a few minutes. After a clean signature, the supplier can say the damage happened here." },
    { id: "d2", lesson: "outside", ask: "One carton has a wet, crushed corner. The driver is still there. What comes first?", options: ["Write it on the delivery note before you sign", "Sign, then take a photo and call the supplier", "Put it aside and tell the buyer at the end of the day", "Open it, and sign if the parts look fine"], why: "The remark on the signed note is your proof that it arrived like this." },
    { id: "d3", lesson: "outside", ask: "The delivery note says 3 cartons. You count 4. What do you do?", options: ["Read every label to find the one that is not ours", "Keep all 4, extra parts are always useful", "Change the note to 4 cartons and sign it", "Open all 4 and keep what we ordered"], why: "The fourth one may be for another company. Write it on the note and give it back to the driver." },
    { id: "d4", lesson: "papers", ask: "Which paper tells you what we asked the supplier to send?", options: ["The purchase order", "The delivery note", "The goods received note", "The courier's label"], why: "The purchase order is ours. The delivery note only says what the supplier thinks it sent." },
    { id: "d5", lesson: "papers", ask: "The delivery note says PO-0047. The handheld shows PO-0047 and PO-0074 from the same supplier. What now?", options: ["Open PO-0047, digit by digit the same", "Open PO-0074, because it is the newest", "Open either, the supplier is the same", "Open both and share the parts between them"], why: "With the wrong order, two orders are wrong: one looks finished, and the other never arrives." },
    { id: "d6", lesson: "open", ask: "We ordered 6 pieces. The delivery note says 6. You count 5 in the carton. What do you enter?", options: ["5 good and 1 missing", "6, because the delivery note says 6", "6, and tell the supplier later", "Nothing until the last one arrives"], why: "The app must show what is really on the shelf. The missing one is a matter for the supplier." },
    { id: "d7", lesson: "open", ask: "We ordered 6204-2RS. One packet in the carton says 6204-ZZ. The size is the same. What is it?", options: ["A wrong part: put it on hold", "A good part: the size decides", "A good part with a newer name", "A damaged part: its seal is gone"], why: "ZZ has metal shields and 2RS has rubber seals. On a machine that is washed, water gets into a ZZ." },
    { id: "d8", lesson: "problems", ask: "Two packets are wet, but the bearings inside look shiny. What do you do with them?", options: ["Enter them as damaged and put them on hold", "Dry them and put them on the shelf", "Put them in front so they are used first", "Enter them as good, with a note for the fitter"], why: "Water can start rust where you can't see it. A bearing that fails early stops the machine again." },
    { id: "d9", lesson: "problems", ask: "Why do wrong parts go into the ON HOLD cage and not on a free shelf?", options: ["So nobody takes them by mistake", "So the supplier can count them", "Because the shelves are full", "Because the app has no bin for them"], why: "In a breakdown people are in a hurry. A part they can reach is a part they may use." },
    { id: "d10", lesson: "why", ask: "You entered 6 pieces, but only 5 came. Who notices, and when?", options: ["The fitter who needs the last one, during a breakdown", "The app, at the end of the same day", "The supplier, when they send the invoice", "Nobody, because the next order corrects it"], why: "The app believes you. It shows one piece that is not there, so nobody orders in time." },
    { id: "d11", lesson: "label", ask: "Three boxes are packed and three labels are printed. How do you choose the label for a box?", options: ["Read the code on the pieces in the box", "Use the order in which they were printed", "Compare the size of the boxes", "Take the label with the same number of pieces"], why: "The boxes look alike and two can hold the same number. Only the code tells you which part it is." },
    { id: "d12", lesson: "label", ask: "What is the date on a box label for?", options: ["To see which box is the oldest and use it first", "To know when the warranty of the part ends", "To know when the box was last counted", "To see which driver brought it"], why: "It is the day the box was received. Grease and rubber get old, so the oldest box is used first." },
    { id: "d13", lesson: "shelve", ask: "The bin has two older boxes at the back and free space in front. Where does the new box go?", options: ["Behind the older ones, after you move them forward", "In front, because there is space", "On top of them, so everyone sees it", "In the empty bin next to it"], why: "People take from the front. If the new box is there, the old ones stay behind until they are no good." },
    { id: "d14", lesson: "shelve", ask: "Two boxes are on the shelf and one is still on the workbench. A colleague asks you to finish the order in the app. What do you do?", options: ["Shelve the last box, then press All on the shelves", "Press it now and shelve the box after lunch", "Press it now, two of three is almost all", "Press it now and leave a note on the box"], why: "Everyone who reads “On the shelves” will look in the bin. It must be there." },
  ],
};
