import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so the steps always name what is really on the page. */
export const social: Record<string, Partial<PageCopy>> = {
  "social-image-resizer": {
    faq: [["What is the difference between the two fit modes?", "Fill, crop edges trims the photo to fill the whole size. Show all, add bars keeps the full photo and fills the rest with your bar colour."], ["Which sizes are included?", "Instagram post, portrait and story, X post and header, LinkedIn post and banner, YouTube thumbnail and banner, a link preview, 16:9 and 9:16."], ["Do the guides appear in the saved image?", "Yes, if you leave them on. Turn off Show what the site may cover before you download."], ["What format is the output?", "PNG. It needs a recent browser."]],
  },
  "instagram-story-maker": {
    faq: [["Why turn the guides off before saving?", "The marks are drawn on the picture itself, so they are saved with it. Turn off Show what Instagram covers before you download."], ["What is the story size?", "1080 x 1920 pixels, a 9:16 vertical image."], ["Can I use it for Reels?", "The size is the same 9:16, so it works as a cover or still, but this tool makes images, not video."], ["Is my photo uploaded?", "No."]],
  },
  "x-header-maker": {
    faq: [["How accurate is the avatar guide?", "It is approximate, because the exact position changes with screen size."], ["Is the guide saved in the image?", "Only if you leave it on. Turn off Show where your photo sits before you download."], ["What size is the header?", "1500 x 500 pixels."], ["Is my photo uploaded?", "No. It stays in your browser."]],
  },
  "youtube-banner-maker": {
    faq: [["What is the safe area?", "A central 1546 x 423 pixel box that stays visible on phones, desktops and TVs. The rest may be cropped on smaller screens."], ["Is the guide saved in my banner?", "Only if you leave it on. Turn off Show the area every screen sees before you download."], ["What size is the banner?", "2560 x 1440 pixels."], ["Is my photo uploaded?", "No, it stays in your browser."]],
  },
  "linkedin-post-image-maker": {
    faq: [["What size is the image?", "1200 x 627 pixels."], ["Can I use my brand colors?", "Yes. Type a hex code such as #0a66c2 into Background, Fades into or Text colour."], ["Can it make a profile banner?", "Use the LinkedIn banner maker for the 1584 x 396 profile banner."], ["Is anything uploaded?", "No."]],
  },
  "linkedin-banner-maker": {
    faq: [["What size is a LinkedIn banner?", "This tool makes 1584 x 396 pixels."], ["Will my profile picture cover the text?", "Possibly on the left side. There is no guide in this tool, so keep the headline short, or move it with Line up text under More settings."], ["What if my photo is the wrong shape?", "Under More settings, set Photo to Fill the picture to crop it, or Show all of it to keep everything."], ["Is the photo sent to a server?", "No."]],
  },
  "caption-formatter": {
    faq: [["Why do my line breaks disappear on Instagram?", "Some apps trim empty lines. A line holding an invisible character is not empty, so it stays."], ["Which should I pick, invisible or dot?", "Invisible looks cleaner. A dot is visible, but is a fallback if the invisible one shows oddly."], ["How many hashtags are allowed?", "The tool warns above 30 to start with. Change Hashtag limit under More settings, or leave it empty for no warning."], ["Do I need to copy the whole output?", "Yes. The invisible characters are part of the text."]],
  },
  "hashtag-formatter": {
    faq: [["Why use CamelCase?", "Capitals mark each word, as in #SummerSale, so tags are easier to read and to read aloud."], ["What happens to duplicates?", "Repeated hashtags are dropped. If you set Keep at most under More settings, the ones cut are listed as skipped."], ["What if nothing can be used?", "If no usable tags are found the tool shows a message."], ["Does it suggest popular hashtags?", "No. It only formats the words you give it."]],
  },
  "carousel-splitter": {
    keyword: "carousel splitter",
    more: ["split image for instagram carousel", "seamless carousel maker", "panorama splitter", "instagram swipe post"],
    title: "Carousel Splitter: Cut a Wide Photo Into Swipe Slides",
    desc: "Cut one wide picture into slides that join up when people swipe. Choose the number of slides and their shape. Your picture is not uploaded.",
    h1: "Carousel splitter",
    intro: "Drop a wide photo or design and get it back as slides that carry on from one to the next. Choose how many slides you want and whether they are portrait, square or tall. The picture is cut on your device and never uploaded.",
    faq: [["What size should my picture be?", "Wide. For three square slides, a picture three times as wide as it is tall fits exactly. Other shapes are cropped to fit."], ["In what order do I post the slides?", "Post them in number order, starting with the first, so the picture runs from left to right."], ["Why does my slide look soft?", "A small picture is enlarged to reach the slide width. Start from a larger picture, or set Slide width to As large as the picture allows."], ["Can I get all slides in one file?", "Yes. Turn on Add a ZIP of all slides under More settings."]],
    related: ["social-image-resizer", "instagram-post-maker", "caption-formatter", "image-compressor"],
  },
  "link-in-bio-page-generator": {
    keyword: "link in bio page generator",
    more: ["free link in bio page", "bio link page maker", "one page link website", "link page html"],
    title: "Link in Bio Page Generator: Free HTML Page",
    desc: "Make your own link in bio page with your name, picture and links. You get one web page file to host where you like. No account needed.",
    h1: "Link in bio page generator",
    intro: "Fill in your name, a short bio and your links, add a picture if you like, and get a small web page as one file. You put the file on your own web space, so there is no monthly plan and no one else's logo. Everything is made on your device.",
    faq: [["Do I get a web address?", "No. You get a file called index.html. Upload it to any web host and use the address your host gives you."], ["How many links can I add?", "Up to 30. Web, email and phone links work. Write mailto: before an email address and tel: before a phone number."], ["Is my picture uploaded?", "No. It is placed inside the page file on your device."], ["Can I change the page later?", "Yes. Make a new file with your changes and upload it over the old one."]],
    related: ["qr-code-generator", "profile-picture-maker", "open-graph-image-maker", "meta-tag-generator"],
  },
};
