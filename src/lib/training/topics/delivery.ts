import type { Topic } from "../topic";

// Words only: the pictures are photographs of our own 3D store room. The order of the work follows DLMI-SP-02 and the
// app's restock orders: Ordered, Goods received, Print labels, On the shelves.

const PICTURE = "/training/delivery-";

export const DELIVERY: Topic = {
  id: "delivery",
  title: "Receive a delivery",
  about: "Check it against the order, spot damage and put it on the right shelf.",
  poster: `${PICTURE}pallet.jpg`,
  lessons: [
    {
      id: "why",
      title: "Why receiving matters",
      picture: `${PICTURE}pallet.jpg`,
      alt: "Four cartons on a wooden pallet, just delivered",
      points: [
        { head: "The stock starts here", text: "The app adds what you enter. If you enter 6 and 5 came, the app is wrong from the first day." },
        { head: "A mistake shows up late", text: "Nobody sees it today. They see it when a machine has stopped and the bin is empty, or has the wrong part in it." },
        { head: "Now is the time to complain", text: "While the driver is still here, it is easy to show what is missing or broken. Next week it is your word against theirs." },
      ],
      keep: "Stock is only right if receiving is right.",
    },
    {
      id: "papers",
      title: "Three papers, three jobs",
      picture: `${PICTURE}papers.jpg`,
      alt: "A delivery note on a clipboard next to our own purchase order",
      points: [
        { head: "Purchase order (PO)", text: "What we asked for. Its number, like PO-0047, is on every paper of this order." },
        { head: "Delivery note", text: "What the supplier says is in the cartons. It is a promise, not a proof. You check it." },
        { head: "Goods received note (GRN)", text: "What you really counted. The app makes it when you press Goods received, with the same number: GRN-0047." },
      ],
      keep: "First match the order number and the supplier.",
    },
    {
      id: "outside",
      title: "Check outside before you sign",
      picture: `${PICTURE}crushed.jpg`,
      alt: "The back of a carton with a crushed corner and water stains",
      points: [
        { head: "Count the cartons", text: "Compare with the number on the delivery note. Read each label: a carton for another company goes back with the driver." },
        { head: "Look at every side", text: "Turn each carton once around. A crushed or wet corner often sits at the back." },
        { head: "Write it, then sign", text: "Write what is missing, damaged or not ours on the delivery note. Your signature without remarks says that everything was fine." },
      ],
      keep: "No remark, no claim. Look first, sign last.",
    },
    {
      id: "open",
      title: "Open it and count",
      picture: `${PICTURE}open.jpg`,
      alt: "An open carton on the workbench with small bearing packets on brown paper",
      points: [
        { head: "Cut only the tape", text: "Use a safety cutter, and cut away from your hand. A long blade goes through the parts too." },
        { head: "Read every code", text: "6204-2RS and 6204-ZZ have the same size, but they are different parts. One wrong piece can lie between right ones." },
        { head: "Count the pieces", text: "Do not copy the number from the delivery note. Count, and compare with the order." },
      ],
      keep: "One carton at a time: read, count, write down.",
    },
    {
      id: "problems",
      title: "Missing, wrong or damaged",
      picture: `${PICTURE}cage.jpg`,
      alt: "A red wire cage with the sign On hold, do not use",
      points: [
        { head: "Enter what really came", text: "Missing, wrong and damaged pieces are not stock. Only the good ones are added." },
        { head: "Put them on hold", text: "Wrong and damaged pieces go in the red tray, and then in the ON HOLD cage with a tag. There nobody takes them by mistake." },
        { head: "A wet box counts as damaged", text: "The bearing inside may look fine today and rust next month." },
      ],
      keep: "If you would not put it in a machine, keep it off the shelf.",
    },
    {
      id: "label",
      title: "Label every box",
      picture: `${PICTURE}labels.jpg`,
      alt: "A small label printer with three printed box labels coming out",
      points: [
        { head: "Print labels in the app", text: "After Goods received, the order has a button to print one label for each new box." },
        { head: "What the label says", text: "Box number, part code, the date it was received, and the pieces. The square code is for the scanner." },
        { head: "Right label, right box", text: "Read the code on the pieces, then choose the label. A wrong label sends a wrong part to a machine." },
      ],
      keep: "No box goes on a shelf without its own label.",
    },
    {
      id: "shelve",
      title: "Oldest in front",
      picture: `${PICTURE}bin.jpg`,
      alt: "An open bin with two older boxes in front and the new box behind them",
      points: [
        { head: "Go to the bin on the screen", text: "Read the bin label before you put anything in it. Neighbours look alike." },
        { head: "New box behind", text: "Move the older boxes to the front and put the new one behind them. People take what is in front." },
        { head: "Then finish the order", text: "Press All on the shelves only when every box is in its bin. Others trust that and come to look for it." },
      ],
      keep: "First in, first out.",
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
