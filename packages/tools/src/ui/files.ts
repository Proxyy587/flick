import type { UiFile } from "./types";

export const filesUi: UiFile = {
  "file-checksum": {
    layout: "check", action: "Work out the checksum", working: "Reading your files", live: true, show: "list",
    input: { label: "Drop the file you want to check", more: "Add more files" },
    empty: "The file's SHA-256, SHA-1 and SHA-512 codes, to compare with the download page.", next: ["file-compare", "file-inspector", "hash-generator"],
    description: "Check that a download arrived whole by comparing its SHA-256, SHA-1 or SHA-512 code.",
    fields: { expected: { label: "Code from the download page", placeholder: "Paste it here to compare", help: "Optional. The last line of the result says whether it matches." } },
  },
  "file-inspector": {
    layout: "check", action: "Find the file type", working: "Reading the first bytes", live: true,
    input: { label: "Drop a file to find out what it is", more: "Add more files" },
    empty: "What kind of file it really is, whatever its name says.", next: ["file-checksum", "hex-viewer", "mime-type-lookup"],
    description: "Find out what kind of file you have by looking inside it, not at its name.",
  },
  "batch-file-renamer": {
    layout: "file", action: "Rename the files", working: "Renaming your files",
    input: { label: "Drop the files you want to rename", more: "Add more files" },
    empty: "Copies of your files with their new names. The originals are not changed.", next: ["zip-creator", "folder-overview", "duplicate-file-finder"],
    description: "Give many files new names at once: swap words, add text or number them.",
    fields: {
      find: { label: "Find in the names", placeholder: "IMG_", help: "Capital letters count. The ending, such as .jpg, stays as it is." },
      replace: { label: "Replace with", placeholder: "Holiday-", help: "Leave empty to delete what was found." },
      prefix: { label: "Add before the name" }, suffix: { label: "Add after the name" },
      numbering: { label: "Number the files", help: "Adds -001, -002 and so on." },
      start: { label: "First number", control: "stepper", showIf: { key: "numbering", is: [true] } },
      lower: { label: "Change to small letters", more: true },
    },
  },
  "zip-creator": {
    layout: "file", action: "Make a ZIP", working: "Packing your files",
    input: { label: "Drop the files you want in one ZIP", more: "Add more files" },
    empty: "One ZIP file with everything you added.", next: ["zip-with-password", "zip-extractor", "file-splitter"],
    description: "Pack several files into one ZIP that is easy to send.",
  },
  "zip-extractor": {
    layout: "file", action: "Open the ZIP", working: "Taking the files out",
    input: { label: "Drop the ZIP you want to open" },
    empty: "The files from inside the ZIP, ready to save.", next: ["archive-browser", "zip-creator", "batch-file-renamer"],
    description: "Take all the files out of a ZIP, or only the ones you name.",
    fields: { output: { label: "Give me", choices: { files: "Separate files", zip: "One new ZIP" } }, pick: { label: "Only these files", more: true, placeholder: "*.png\nreport", help: "One per line: part of a name, or *.png for every PNG. Leave empty for all." } },
  },
  "archive-browser": {
    layout: "check", action: "Look inside", working: "Reading the list", live: true,
    input: { label: "Drop a ZIP to see what is inside" },
    empty: "The name and size of every file in the ZIP, without opening it.", next: ["zip-extractor", "file-size-analyzer"],
    description: "See the name and size of every file in a ZIP without unpacking it.",
  },
  "file-size-analyzer": {
    layout: "file", action: "See what takes space", working: "Adding up the sizes", live: true, show: "text",
    input: { label: "Drop your files on this page, or paste a list of sizes", placeholder: "2048 photos/a.jpg\n5242880 photos/b.png", help: "A pasted list needs one file per line: its size in bytes, a space, its name." },
    empty: "Which files and file types take the most space.", next: ["duplicate-file-finder", "folder-overview", "zip-creator"],
    description: "See which of your files, and which kinds of file, take the most space.",
    fields: { top: { label: "Biggest files to list", control: "stepper" } },
  },
  "duplicate-file-finder": {
    layout: "check", action: "Find the copies", working: "Comparing your files", live: true,
    input: { label: "Drop the files you want to compare", more: "Add more files" },
    empty: "Groups of files that are exact copies, and the space they waste. Nothing is deleted.", next: ["find-duplicate-images", "file-size-analyzer", "file-compare"],
    description: "Find files that are exact copies of each other, even when their names differ.",
  },
  "file-compare": {
    layout: "check", action: "Compare the files", working: "Comparing the files", live: true,
    input: { label: "Drop the two files you want to compare", more: "Add the other file" },
    empty: "Whether the two files are exactly the same, and where they first differ.", next: ["text-diff", "pdf-compare", "file-checksum"],
    description: "Check whether two files are exactly the same, and where they first differ.",
  },
  "folder-overview": {
    layout: "check", action: "Count the files", working: "Sorting your files", live: true,
    input: { label: "Drop the files you want to count", more: "Add more files" },
    empty: "How many files of each kind you have, and their total size.", next: ["file-size-analyzer", "duplicate-file-finder", "batch-file-renamer"],
    description: "See how many files of each kind you have, and how much space they take.",
  },
  "hex-viewer": {
    layout: "file", action: "Show the bytes", working: "Reading the bytes", live: true, show: "text",
    input: { label: "Drop a file on this page, or type some text", placeholder: "Hello", start: "Hello, Flick! 0123456789" },
    empty: "The raw bytes, with the readable letters beside them.", next: ["file-inspector", "hex-decoder", "text-ascii-codes"],
    description: "See the raw bytes of a file or text as hex, with the readable letters beside them.",
    fields: {
      search: { label: "Find", placeholder: "PNG", help: "Type text, or hex: followed by pairs, such as hex: 89 50 4e 47." },
      offset: { label: "Start at byte" }, length: { label: "Bytes to show", help: "Up to 65,536 at a time." },
      width: { label: "Bytes on each line", more: true },
    },
  },
  "file-splitter": {
    layout: "file", action: "Split the file", working: "Cutting the file",
    input: { label: "Drop the file that is too big" },
    empty: "Numbered parts, each small enough to send. Keep them all to rebuild the file.", next: ["file-joiner", "zip-creator", "pdf-split-by-size"],
    description: "Cut a big file into numbered parts that fit an email or a USB stick, and join them again later.",
    fields: { size: { label: "Size of each part", unitFrom: { key: "unit" } }, unit: { label: "Size in" } },
  },
  "file-joiner": {
    layout: "file", order: false, action: "Join the parts", working: "Joining the parts",
    input: { label: "Drop all the parts: .001, .002 and so on", more: "Add more parts" },
    empty: "The original file, rebuilt. The parts are put in order by their numbers.", next: ["file-splitter", "file-checksum", "zip-extractor"],
    description: "Rebuild a file from its numbered parts (.001, .002). It tells you if there is a gap in the numbers.",
  },
  "zip-with-password": {
    layout: "file", action: "Lock in a ZIP", working: "Locking your files",
    input: { label: "Drop the files you want to lock", more: "Add more files" },
    empty: "One ZIP that asks for your password before it opens.", next: ["password-generator", "encrypt-file", "pdf-protect"],
    description: "Pack files into a ZIP that needs a password to open. The file names can still be seen.",
    fields: {
      password: { label: "Password", required: true, help: "A forgotten password cannot be recovered." },
      mode: { label: "Protection", choices: { aes: "Strong", classic: "Opens anywhere" }, help: "Strong uses AES-256 and needs an app such as 7-Zip or Keka to open. The other kind can be cracked." },
    },
  },
};
