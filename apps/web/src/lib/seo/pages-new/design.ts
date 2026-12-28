import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so the steps always name what is really on the page. */
export const design: Record<string, Partial<PageCopy>> = {
  "browser-mockup": {
    faq: [["What file type do I get?", "A PNG for each screenshot. Type transparent as the background colour to place it over your own design."], ["Can I process many screenshots at once?", "Yes. Add several and each gets its own download. For one file, turn on Put several pictures in one ZIP under More settings."], ["Does it show a real website?", "No. It frames the image you add and shows the address text you type, so it does not load or capture any page."], ["Why does it need a recent browser?", "Image decoding and drawing use your browser's built-in image support. AVIF input depends on browser support."]],
  },
  "windows-window-frame": {
    faq: [["Is it an official Microsoft design?", "No. It is a generic frame drawn to resemble a Windows window."], ["What format is the result?", "A PNG for each screenshot. It has a transparent background if you type transparent as the background colour."], ["Can I do a batch?", "Yes. Add several and each gets its own download. For one file, turn on Put several pictures in one ZIP under More settings."], ["Does it need a recent browser?", "Yes, it uses your browser to read images. AVIF support depends on the browser."]],
  },
  "phone-mockup": {
    faq: [["Is it a real iPhone or Pixel?", "No. It is a generic smartphone frame, not any brand's artwork."], ["Will my screenshot be stretched?", "Portrait screenshots taken on a phone suit the frame best."], ["Can the background be transparent?", "Yes. Type transparent as the background colour and the PNG has see-through edges."], ["Does it need a recent browser?", "Yes, it uses your browser to decode images, and AVIF input depends on browser support."]],
  },
  "laptop-mockup": {
    faq: [["Is it a real MacBook?", "No. It is a generic laptop shape, not Apple's or anyone else's artwork."], ["What screenshots look best?", "Wide screenshots, close to the shape of a laptop screen, fit best."], ["What do I get back?", "A PNG for each screenshot. It has a transparent background if you type transparent as the background colour."], ["Does it need a recent browser?", "Yes. It uses your browser to read images, and AVIF support depends on the browser."]],
  },
  "background-generator": {
    faq: [["How large can the image be?", "Each side can be up to 8000 px, and the whole image must be under 40 megapixels."], ["How do I get a different look with the same colors?", "Move the Variation slider, which shows for the Mesh and Noise styles. The same number always gives the same image."], ["Which file types can I save?", "PNG, JPG or WebP. Quality applies to JPG and WebP."], ["Does it use any stock images?", "No. Every image is generated from your settings, so there is nothing to credit or license."]],
  },
  "mesh-gradient-generator": {
    faq: [["How many colors can I use?", "Add two or more under Your own colours in More settings. Otherwise the ready-made set you picked is used."], ["What does Colour blobs do?", "It sets how many soft colour patches are placed. Left empty, there is one per colour."], ["Can I get the same image again?", "Yes. The same colors, size and Variation number always give the same result."], ["Is it free to use commercially?", "The images are generated from your own settings, so you decide how to use them."]],
  },
  "color-picker": {
    intro: "Pick a colour from the box, or type a code or a colour name, and see it as HEX, RGB, HSL, HSV and OKLCH. OKLCH is a newer CSS format that keeps lightness even across colours. The conversion happens on your device.",
    faq: [["Which formats can I type in?", "HEX, RGB, HSL and named CSS colors are the usual inputs. If the tool cannot read what you typed it shows an error instead of guessing."], ["What is OKLCH?", "A CSS color format with lightness, chroma and hue values. It is designed so that equal lightness numbers look about equally light to the eye."], ["Can I pick a colour from the screen?", "The Colour box opens your browser's own colour chooser, and some browsers include an eyedropper there. To get colours from a photo, use the Color Palette Extractor."], ["Is my color data sent anywhere?", "No. The conversion runs entirely on your device."]],
  },
  "box-shadow-generator": {
    faq: [["What does adding layers do?", "Each extra layer is a larger, fainter copy of the shadow. Together they fade out more gradually than one hard-edged shadow."], ["Can I make an inner shadow?", "Yes. Turn on Inner shadow under More settings, and every layer is written with the inset keyword."], ["How do I make a shadow only on the bottom?", "Set Up or down above zero, Left or right to zero, and Grow or shrink to a small minus number."], ["Can I preview it here?", "Yes. The box on the page wears your shadow and changes as you move the sliders."]],
  },
  "svg-viewer": {
    intro: "SVG files can carry scripts and event handlers, which is a risk if you show them on a website. This tool strips those parts, shows you the picture and gives you a cleaned copy to download. The work stays on your device.",
    faq: [["What does it remove?", "Scripts, event handler attributes and unsafe links to outside files. To see what a file contains before cleaning, use the SVG Inspector."], ["Does cleaning change how the image looks?", "Normally not, since drawing shapes are left alone. Anything that depended on a script will stop working."], ["Is this a guarantee of safety?", "It is a useful first filter, not a security audit. Review untrusted SVGs and serve user uploads with care."], ["How large a file can I use?", "Up to 5 MB."]],
  },
  "css-blob-generator": {
    intro: "Move one slider and get a soft, uneven shape made only from a border-radius value, with no image or SVG needed. The same number always gives the same shape, so you can come back to one you like. It runs on your device.",
    faq: [["What does the Shape number do?", "Each number is a different blob, and the same number gives the same blob every time."], ["Can I fill the blob with a gradient?", "Yes. Type a value such as linear-gradient(135deg, #8b5cf6, #ec4899) in the Colour box."], ["Why use border-radius and not SVG?", "A blob from border-radius is one rule of CSS and can be animated, but it has fewer possible shapes than an SVG path."], ["Can I animate it?", "You can animate between two border-radius values with a CSS transition or keyframes."]],
  },
  "css-clamp-generator": {
    faq: [["What does clamp() do?", "It takes a minimum, a preferred value and a maximum. The size follows the preferred value but never goes below or above the limits."], ["Can I use it for spacing as well as fonts?", "Yes. Change CSS property to padding, margin, gap or anything else that takes a length."], ["Why does the result include rem and vw?", "The preferred value mixes a rem part and a viewport-width part so that it grows with the screen."], ["Is there a table of sizes at some screen widths?", "The responsive font calculator shows that table for font sizes."]],
  },
  "px-rem-em-converter": {
    faq: [["How many pixels is 1rem?", "It equals the root font size, 16 pixels by default in most browsers. Change the Root font size option if yours differs."], ["What is the difference between rem and em?", "rem is relative to the root element, while em is relative to the parent element's font size, so em can compound when nested."], ["How are points converted?", "In CSS, 1 point is 4/3 of a pixel, because 72 points make an inch and 96 pixels make an inch."], ["Can I convert many values at once?", "Yes. Put a space between them and each gets its own line."]],
  },
  "tints-and-shades": {
    keyword: "tints and shades generator",
    more: ["shades of a color", "tint generator", "color shades generator", "tailwind color scale"],
    title: "Tints and Shades Generator: 11 Steps From a Hex Code",
    desc: "Turn one hex code into 11 tints and shades, from very light to very dark. Copy them as CSS variables, a Tailwind config or a plain list.",
    h1: "Tints and shades generator",
    intro: "Type a hex code and get eleven steps of that colour, numbered 50 to 950 from very light to very dark. Copy them as CSS variables, as a Tailwind config or as a simple list. It is worked out on your device.",
    faq: [["What is the difference between a tint and a shade?", "A tint is a colour made lighter. A shade is the same colour made darker."], ["What does the simple list add?", "It also shows whether black or white text is easier to read on each step."], ["What does the colour name do?", "It is used in the code, so the name brand gives you variables that start with brand."], ["Which colours can I type?", "A hex code such as #3b82f6. If you have an RGB or HSL value, turn it into hex with the Color Converter first."]],
    related: ["palette-generator", "colour-harmony", "color-converter", "contrast-checker"],
  },
  "colour-harmony": {
    keyword: "colour harmony",
    more: ["complementary colour finder", "matching colours", "triadic colours", "analogous colours"],
    title: "Colour Harmony Finder: See Which Colours Match",
    desc: "Pick one colour and see the colours that go with it: opposite, neighbouring, triadic, square and more. Copy the hex codes as CSS.",
    h1: "Colour harmony finder",
    intro: "Pick a colour and see the ones that sit well beside it on the colour wheel. Show every kind of match at once or only the one you want, and copy the codes as CSS. It is worked out on your device.",
    faq: [["What is a complementary colour?", "It is the colour on the opposite side of the colour wheel. The pair stands out strongly when used together."], ["Which match is the calmest?", "Neighbours. The colours sit next to each other on the wheel, so they blend instead of clashing."], ["Is the text easy to read in these colours?", "Not always. Colours that match can still be hard to read on each other, so test the pair in the Contrast Checker."], ["How is this different from the palette generator?", "This tool shows several kinds of match side by side. The palette generator makes one set, including light to dark shades of one colour."]],
    related: ["palette-generator", "tints-and-shades", "contrast-checker", "color-picker"],
  },
};
