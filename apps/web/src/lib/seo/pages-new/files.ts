import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so the steps always name what is really on the page. */
export const files: Record<string, Partial<PageCopy>> = {
  "file-compare": {
    faq: [
      ["Does it show every difference?", "No. It reports the first one, plus a note when the sizes differ."],
      ["Can it compare text files line by line?", "Not here. This tool compares raw bytes. Text Diff shows changed lines."],
      ["Two files look the same but are reported different. Why?", "Even a small change such as a line ending, a timestamp or metadata makes the bytes differ."],
      ["Is there a size limit?", "No fixed limit. The files are read in small pieces, so large ones work too but take longer."],
    ],
  },
  "zip-with-password": {
    faq: [
      ["Can the password be recovered?", "No. It is not saved or sent anywhere, so a forgotten password means the ZIP cannot be opened."],
      ["Can people see what is inside without the password?", "They can see the file names but not the contents. Rename the files first if the names give something away."],
      ["Why will the ZIP not open on a Mac or Windows PC?", "The tools built into macOS and Windows may not open a ZIP made with Strong protection. Use Keka, 7-Zip or WinZip."],
      ["Is Opens anywhere safe enough?", "Not for secrets. It uses the older ZIP cipher, which can be broken. Use it only to keep out casual looks."],
    ],
  },
  "file-splitter": {
    keyword: "split large file",
    more: ["file splitter", "cut file into parts", "email size limit", "split zip file"],
    title: "File Splitter: Cut a Big File into Parts",
    desc: "Cut any large file into numbered parts that fit an email limit or a USB stick, and join them again later. Nothing is uploaded.",
    h1: "Cut a large file into smaller parts",
    intro: "Set how large each part may be and get numbered pieces ending in .001, .002 and so on. The parts cannot be opened by themselves. Whoever receives them puts them back together with File Joiner.",
    faq: [
      ["How do I put the file back together?", "Add all the parts to File Joiner. The parts are plain slices, so the commands cat on a Mac or Linux and copy /b on Windows join them too."],
      ["Can I open a single part?", "No. A part is only a slice of the file. You need all of them."],
      ["What if my file is smaller than one part?", "The tool tells you there is nothing to split."],
      ["Is my file uploaded?", "No. It is cut on your device."],
    ],
    related: ["file-joiner", "zip-creator", "pdf-split-by-size", "file-checksum"],
  },
  "file-joiner": {
    keyword: "join split files",
    more: ["join 001 002 files", "combine file parts", "merge split files", "file joiner"],
    title: "File Joiner: Put .001 and .002 Parts Together",
    desc: "Rebuild a file from its numbered parts. The parts are put in order for you, and a gap is reported. Nothing is uploaded.",
    h1: "Join the parts of a split file",
    intro: "If someone sent you a file in pieces ending in .001, .002 and so on, add them all here and get the original file back. You can add them in any order, because the numbers in their names are used.",
    faq: [
      ["Does the order I add them in matter?", "No. The parts are sorted by the number at the end of their names."],
      ["What if a part is missing?", "A gap in the numbers is reported and no file is made. A missing last part cannot be noticed, so check how many parts you were sent."],
      ["Can I rename the parts?", "No. Keep the names as you received them, because the numbers show the order."],
      ["Are my files uploaded?", "No. They are joined on your device."],
    ],
    related: ["file-splitter", "zip-extractor", "file-checksum", "file-compare"],
  },
};
