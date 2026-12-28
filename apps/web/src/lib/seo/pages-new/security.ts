import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so the steps always name what is really on the page. */
export const security: Record<string, Partial<PageCopy>> = {
  "secret-key-generator": {
    desc: "Make a random secret key or token in hex, Base64 or Base64URL, from 8 to 128 bytes long. Made on your device with secure randomness.",
  },
  "passphrase-generator": {
    desc: "Make random multi-word passphrases that are easy to remember. Pick 3 to 12 words and what goes between them. Runs on your device.",
    intro: "A passphrase strings together random common words, which makes it long enough to be strong yet easier to remember than a jumble of symbols. The words are picked with your browser's secure random source. Nothing is sent anywhere, and nothing is stored.",
    faq: [["How strong is a passphrase from this tool?", "Each word adds about 10.9 bits of strength, so five words give roughly 54 bits and more words give more. Every word is picked at random."], ["Is this the same as Diceware?", "It follows the same idea of random words from a list, but it uses its own list of common English words, not the standard Diceware list."], ["Are my passphrases saved or uploaded?", "No. They are made on your device and disappear when you close the page."], ["Can I choose the words myself?", "No. The words are random on purpose. A phrase you pick yourself is far easier to guess."]],
  },
  "random-string-generator": {
    faq: [["Is it truly random?", "It uses your browser's cryptographic random source, and every character in your set is equally likely."], ["What does Use only these characters do?", "Only the characters you type there are used, in place of the letter, number and symbol choices. Repeated characters count once."], ["Is it safe for passwords?", "The randomness is suitable. For account passwords, the Password Generator has settings made for that."], ["How many strings can I make at once?", "Up to 100, each up to 1,024 characters long."], ["Are the strings uploaded or saved?", "No. They are made on your device and gone when you close the page."]],
  },
  "random-hex-generator": {
    faq: [["How long is the result?", "Two characters for each byte, plus anything you put between the bytes. 16 bytes gives 32 characters."], ["Is it secure enough for keys?", "Yes, if it is long enough. It uses your browser's cryptographic random source, and 32 bytes (64 characters) is a common choice."], ["How is it different from the Base64 key tool?", "The randomness is the same but it is written differently. Hex uses only 0-9 and a-f, so it is longer than Base64 for the same number of bytes."], ["Is anything uploaded?", "No. The values are made on your device."]],
  },
  "totp-generator": {
    faq: [["Where do I find the secret key?", "When you set up 2FA, many sites show a QR code with a text key beside it. Paste that text. An otpauth:// link works too."], ["Should I use this instead of an authenticator app?", "For testing, yes. For everyday logins an app on a separate device is safer, because a key on the same computer weakens the second step."], ["Why does my code not match?", "Check that your computer clock is right, and that the digits, code length and method under More settings match your service. Most use 6 digits, 30 seconds and SHA-1."], ["Does the code update by itself?", "No. It is worked out when you enter the key or change a setting. If it has run out, clear the box and paste the key again."], ["Is my key uploaded?", "No. The code is worked out on your device."]],
  },
  "privacy-risk-scanner": {
    keyword: "check document for personal data", more: ["find personal data in text", "scan pdf for sensitive data", "aadhaar pan finder", "pii checker"],
    title: "Find Private Details in a Text or PDF", desc: "Check a text or PDF for Aadhaar, PAN, GSTIN, IFSC, card and phone numbers and email addresses before you share it. It stays on your device.",
    h1: "Check for private details before you share",
    intro: "Paste a text or open a PDF and see which personal numbers and addresses are in it. The list shows them partly hidden, with the page they are on for a PDF. It looks for Indian ID, tax, bank and mobile numbers, plus payment cards and emails.",
    faq: [["Will it find everything?", "No. It finds numbers and emails that fit a known pattern. Names, home addresses and handwriting are not detected, so read the document yourself too."], ["Does it work on scanned PDFs?", "Only if the PDF has real text in it. For a scan made of pictures, turn the pictures into text first."], ["Does it remove what it finds?", "No, it only reports. Use Text Redactor for a text, or the PDF redaction tool for a PDF."], ["Which phone numbers does it know?", "Indian mobile numbers, with or without 91 in front. Numbers from other countries are usually not found."], ["Is my document uploaded?", "No. It is read on your device."]],
    related: ["text-redactor", "pdf-redact", "pdf-remove-metadata", "exif-viewer"],
  },
  "hmac-generator": {
    keyword: "hmac generator", more: ["hmac sha256", "webhook signature check", "verify hmac signature", "api request signing"],
    title: "HMAC Generator and Webhook Signature Checker", desc: "Sign a message with a secret key using HMAC SHA-256, 384, 512 or SHA-1, or check a webhook signature. Your key stays on your device.",
    h1: "Make or check an HMAC signature",
    intro: "Services such as payment providers sign their webhooks so you can tell they are genuine. Enter the message and the shared secret key to get the same signature, or paste the one you received to see whether it matches.",
    faq: [["Why does my signature not match?", "The message must be exactly what was sent, down to spaces and line breaks. Check the method and how the key is written as well."], ["Can I paste a signature that starts with sha256=?", "Yes. The part before the = sign is ignored, and both hex and Base64 signatures are accepted."], ["Which method should I use?", "Use the one your service names. SHA-256 is the most common, and SHA-1 is only there for older systems."], ["Is my secret key sent anywhere?", "No. Signing happens on your device, and the key is not saved."]],
    related: ["hash-generator", "jwt-signer", "secret-key-generator", "token-inspector"],
  },
};
