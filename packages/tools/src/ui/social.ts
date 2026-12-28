import type { UiEntry, UiFile } from "./types";

/** The drawing tools share one set of design settings; only size, words and the guide differ. */
const look = (guides?: { label: string; help: string }): NonNullable<UiEntry["fields"]> => ({
  bg: { label: "Background", control: "color" }, bg2: { label: "Fades into", control: "color", help: "Pick the same colour twice for a flat background." }, textColor: { label: "Text colour", control: "color" },
  font: { label: "Font", choices: { sans: "Clean", serif: "Classic", mono: "Typewriter" } },
  ...(guides ? { guides } : {}),
  align: { label: "Line up text", more: true }, vertical: { label: "Text position", more: true },
  photoFit: { label: "Photo", more: true, choices: { cover: "Fill the picture", contain: "Show all of it" } }, darken: { label: "Darken the photo", more: true, unit: "%", control: "slider", slider: { min: 0, max: 90, step: 5 } },
});
const card = (action: string, start: string, empty: string, next: string[], more: Partial<UiEntry> = {}): UiEntry => ({
  layout: "visual", action, working: "Drawing your picture", live: true, input: { label: "Headline", control: "line", more: "Add a photo", start }, empty, next, fields: look(), ...more,
});

export const socialUi: UiFile = {
  "instagram-post-maker": {
    layout: "visual", action: "Download post", working: "Drawing your post", live: true,
    input: { label: "Headline", control: "line", more: "Add a photo", start: "Ship faster with Flick" },
    empty: "A square picture, ready to post.", next: ["instagram-story-maker", "caption-formatter"],
    fields: { bg: { label: "Background", control: "color" }, bg2: { label: "Fades into", control: "color", help: "Pick the same colour twice for a flat background." }, textColor: { label: "Text colour", control: "color" }, font: { label: "Font", choices: { sans: "Clean", serif: "Classic", mono: "Typewriter" } }, align: { more: true }, vertical: { more: true }, photoFit: { more: true }, darken: { label: "Darken the photo", more: true, unit: "%", control: "slider", slider: { min: 0, max: 90, step: 5 } } },
  },
  "social-image-maker": card("Download picture", "Your headline here", "A picture with your headline, ready to post.", ["social-image-resizer", "caption-formatter"], {
    description: "Put a headline on a photo or a colour, in the shape your post needs.",
    fields: { ratio: { label: "Shape", choices: { "instagram-post": "Square", "story-9x16": "Tall 9:16", "square-16x9": "Wide 16:9", "instagram-portrait": "Portrait 4:5" } }, ...look() },
  }),
  "instagram-story-maker": card("Download story", "New this week", "A tall picture, ready for your story.", ["instagram-post-maker", "caption-formatter"], {
    description: "Make a tall 1080 x 1920 story from a headline and an optional photo.",
    fields: look({ label: "Show what Instagram covers", help: "Turn it off before you download, or the marks are saved too." }),
  }),
  "x-post-image-maker": card("Download picture", "Big news today", "A wide picture, ready to post on X.", ["x-header-maker", "thread-splitter"], { description: "Make a 1600 x 900 picture for a post on X from a headline and an optional photo." }),
  "x-header-maker": card("Download header", "Hello, I make things", "A header for your X profile.", ["profile-picture-maker", "x-post-image-maker"], {
    description: "Make a 1500 x 500 header for your X profile from a headline and an optional photo.",
    fields: look({ label: "Show where your photo sits", help: "A rough guide. Turn it off before you download, or it is saved too." }),
  }),
  "linkedin-post-image-maker": card("Download picture", "We are hiring", "A picture, ready for your LinkedIn post.", ["linkedin-banner-maker", "carousel-splitter"], { description: "Make a 1200 x 627 picture for a LinkedIn post from a headline and an optional photo." }),
  "linkedin-banner-maker": card("Download banner", "I help teams ship", "A banner for your LinkedIn profile.", ["profile-picture-maker", "linkedin-post-image-maker"], { description: "Make a 1584 x 396 banner for your LinkedIn profile from a headline and an optional photo." }),
  "youtube-thumbnail-maker": card("Download thumbnail", "I tried it for 30 days", "A thumbnail with large, easy-to-read words.", ["youtube-banner-maker", "image-compressor"], { description: "Make a 1280 x 720 video thumbnail with big, outlined words." }),
  "youtube-banner-maker": card("Download banner", "New videos every Friday", "A banner for your YouTube channel.", ["youtube-thumbnail-maker", "profile-picture-maker"], {
    description: "Make a 2560 x 1440 banner for your YouTube channel from a headline and an optional photo.",
    fields: look({ label: "Show the area every screen sees", help: "Turn it off before you download, or the box is saved too." }),
  }),
  "open-graph-image-maker": card("Download picture", "Your page title", "The picture people see when they share your link.", ["open-graph-generator", "meta-tag-generator"], { description: "Make the 1200 x 630 picture that shows when someone shares a link to your website." }),
  "social-image-resizer": {
    layout: "visual", action: "Download picture", working: "Resizing your photo", live: true, each: true,
    description: "Fit photos to the right size for Instagram, X, LinkedIn, YouTube and link previews.",
    input: { label: "Drop the photos you want to post", more: "Add more photos" },
    empty: "Your photo in the size the site asks for.", next: ["image-compressor", "caption-formatter"],
    fields: {
      size: { label: "Where will you post it?" }, fit: { label: "How to fit", choices: { cover: "Fill, crop edges", contain: "Show all, add bars" } },
      bg: { label: "Bar colour", control: "color", showIf: { key: "fit", is: ["contain"] } },
      guides: { label: "Show what the site may cover", more: true, help: "Turn it off before you download, or the marks are saved too.", showIf: { key: "size", is: ["instagram-story", "x-header", "youtube-banner"] } },
    },
  },
  "profile-picture-maker": {
    layout: "visual", action: "Download picture", working: "Cropping your photo", live: true, each: true,
    description: "Turn a photo into a round or square profile picture.",
    input: { label: "Drop a photo of yourself", more: "Add more photos" },
    empty: "A round or square profile picture.", next: ["pad-to-square", "background-remover"],
    fields: { shape: { label: "Shape", choices: { round: "Round", square: "Square" } }, zoom: { label: "Zoom", unit: "%", control: "slider", slider: { min: 100, max: 400, step: 5 }, help: "Zooms into the middle of the photo." }, size: { label: "Picture size", unit: "px", more: true }, border: { label: "Ring around it", unit: "px", more: true, control: "slider", slider: { min: 0, max: 100, step: 1 } }, borderColor: { label: "Ring colour", more: true, control: "color" } },
  },
  "social-character-counter": {
    layout: "check", action: "Count", working: "Counting", live: true, key: "none",
    description: "See whether your text fits the limits of X, Instagram, LinkedIn, TikTok, YouTube, SMS and more.",
    input: { label: "Your post", placeholder: "Type or paste your text" },
    empty: "How much room is left on each site.", next: ["thread-splitter", "caption-formatter"],
  },
  "caption-formatter": {
    layout: "text", action: "Tidy the caption", working: "Tidying", live: true,
    description: "Keep the empty lines in an Instagram caption and tidy its hashtags.",
    input: { label: "Your caption", placeholder: "Write or paste your caption" },
    empty: "Your caption with its spacing kept.", next: ["social-character-counter", "hashtag-formatter"],
    fields: { blank: { label: "Empty lines", control: "select", choices: { braille: "Keep with an invisible character", dot: "Keep with a dot", none: "Leave as they are" } }, hashtags: { label: "Hashtags", control: "select", choices: { end: "Move to the end, no repeats", keep: "Leave where they are" } }, maxTags: { label: "Hashtag limit", more: true, blank: 0, placeholder: "No limit", help: "Extra hashtags are never removed." } },
  },
  "line-break-formatter": {
    layout: "text", action: "Keep line breaks", working: "Working", live: true,
    description: "Stop apps from removing the empty lines in your post or bio.",
    input: { label: "Your post", placeholder: "Write or paste your post" },
    empty: "The same post with empty lines that stay.", next: ["caption-formatter", "social-character-counter"],
    fields: { char: { label: "Fill empty lines with", control: "select", choices: { braille: "Invisible character (works almost everywhere)", filler: "Another invisible character", dot: "A dot you can see" } }, collapse: { label: "Turn several empty lines into one" } },
  },
  "hashtag-formatter": {
    layout: "text", action: "Make hashtags", working: "Making hashtags", live: true,
    description: "Turn words or phrases into clean hashtags without repeats.",
    input: { label: "Words or phrases", placeholder: "open source, web design" },
    empty: "Clean hashtags, ready to paste.", next: ["caption-formatter", "extract-hashtags"],
    fields: { style: { label: "Style", choices: { camel: "#SummerSale", lower: "#summersale" } }, sep: { label: "Layout" }, max: { label: "Keep at most", more: true, blank: 0, placeholder: "All" }, accents: { label: "Remove accents", more: true, help: "é becomes e." } },
  },
  "thread-splitter": {
    layout: "text", show: "list", action: "Split into posts", working: "Splitting", live: true,
    description: "Cut long text into posts that fit X, Threads, Bluesky or Mastodon.",
    input: { label: "Your long text", placeholder: "Paste the whole text" },
    empty: "Your text as a row of posts, each within the limit.", next: ["social-character-counter", "x-post-image-maker"],
    fields: { platform: { label: "Where will you post it?", choices: { x: "X", threads: "Threads", bluesky: "Bluesky", mastodon: "Mastodon" } }, numbering: { label: "Post numbers", choices: { suffix: "At the end", prefix: "At the start", none: "None" } } },
  },
  "carousel-splitter": {
    layout: "visual", action: "Download slides", working: "Cutting the slides", live: true, start: { zip: false },
    description: "Cut one wide picture into slides that join up when people swipe.",
    input: { label: "Drop one wide picture" },
    empty: "Slides to post in order, so the picture carries on with each swipe.", next: ["caption-formatter", "image-compressor"],
    fields: { slides: { label: "Number of slides", control: "stepper" }, shape: { label: "Slide shape", choices: { "4:5": "Portrait 4:5", "1:1": "Square", "9:16": "Tall 9:16" } }, width: { label: "Slide width", more: true, choices: { "1080": "1080 px, for Instagram", "1350": "1350 px", keep: "As large as the picture allows" }, help: "A small picture is enlarged and may look soft." }, format: { label: "Save as", more: true, choices: { png: "PNG, sharpest", jpeg: "JPG, smaller" } }, zip: { label: "Add a ZIP of all slides", more: true } },
  },
  "link-in-bio-page-generator": {
    layout: "document", show: "page", action: "Download page", working: "Building your page", live: true,
    description: "Make a small web page with all your links, to put in your bio. You host the file yourself.",
    input: { label: "Drop a picture of yourself, if you like", more: "Add your picture" },
    empty: "One web page file with your links.", next: ["qr-code-generator", "open-graph-image-maker"],
    groups: [{ name: "Your page", open: true }, { name: "Look" }], start: { name: "", bio: "", links: "" },
    fields: {
      name: { label: "Name or brand", group: "Your page", required: true, placeholder: "Asha Verma" }, bio: { label: "Short bio", group: "Your page", placeholder: "Product designer. Notes on craft." },
      links: { label: "Links", group: "Your page", required: true, control: "rows", columns: [{ label: "Button text", placeholder: "My portfolio" }, { label: "Address", placeholder: "example.com/work" }], help: "For email, write mailto: before the address." },
      theme: { label: "Page colours", group: "Look" }, accent: { label: "Button colour", group: "Look", control: "color" }, style: { label: "Button style", group: "Look" },
    },
  },
};
