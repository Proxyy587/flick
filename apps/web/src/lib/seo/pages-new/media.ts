import type { PageCopy } from "../types";

/** Words around the tool pages in this category. Each entry replaces those parts of the older copy, so the steps always name what is really on the page. */
export const media: Record<string, Partial<PageCopy>> = {
  "audio-trimmer": {
    intro: "Play the sound, move the two handles to the part you want and keep only that, whether it is a ringtone, a quote or a clip from a longer take. The result is a WAV file. The cutting happens in your browser, so the sound is not uploaded.",
    faq: [["What format is the result?", "Always WAV, in 16-bit, 24-bit or 32-bit float. It is larger than an MP3, because WAV is not compressed."], ["Can it save an MP3?", "No. For a smaller file, put the result through Audio Compressor, which saves M4A or Ogg."], ["Can I type exact times?", "Yes. Open More settings and type Start and End in seconds, so 1:30 is 90. Leave End empty to keep everything to the finish."], ["Can I keep two separate sections?", "Not at once. Trim each section, then use Audio Joiner."]],
  },
  "audio-spectrogram": {
    faq: [["What does Detail change?", "Sharper in pitch separates close notes but blurs quick changes. Sharper in time does the reverse."], ["Does the strongest pitch work for songs?", "It reports one main pitch for the whole file, so it suits single notes and simple sounds better than full mixes."], ["What size is the picture?", "Up to 1,000 pixels wide and 400 tall. Very short clips give a narrower picture."], ["Is my sound uploaded?", "No. It is measured in your browser and stays on your device."]],
  },
  "audio-fade-in-out": {
    faq: [["Which fade shape should I use?", "Smooth suits most sounds. Steady changes at an even rate, and Slow start stays quiet for longer before it rises."], ["Can I fade the middle of a clip?", "No. Fades apply at the start and end only. Cut sections with Audio Trimmer first."], ["What if the fades are longer than the clip?", "They overlap, and the clip may never reach full volume. Keep them well below the clip length."], ["Is the file uploaded?", "No. It is processed on your device."]],
  },
  "normalize-audio": {
    faq: [["Is this the same as loudness normalization (LUFS)?", "No. It matches the loudest moments, not how loud a sound feels, so two files can still differ to the ear."], ["Does it even out loud and quiet parts?", "No. The whole file is raised or lowered by one amount, so the difference between parts stays the same."], ["Can it make a quiet recording louder?", "Yes, if its loudest moment is below the level you choose. Background noise is raised too."], ["What format does it save?", "WAV only."]],
  },
  "remove-silence-audio": {
    faq: [["Will it cut quiet words by mistake?", "It can if Silence level is too high. Move it towards Only real silence, for example to -50 or -60."], ["What if my recording has background noise?", "Noise above the silence level counts as sound, so the gaps are not cut. Raise the level towards -30 to treat the noise as silence."], ["What does Quiet to leave at each cut do?", "It keeps a short pause at each cut, so the words do not run together. It is under More settings."], ["Does it keep the original format?", "No. The result is a WAV."]],
  },
  "audio-joiner": {
    faq: [["How many files can I join?", "From 2 up to 50 at a time."], ["How do I change the order?", "Drag the files in the list, or use the arrows beside them. They are joined from top to bottom."], ["What is the difference between a pause and a blend?", "A pause puts silence between sounds. A blend fades one sound out while the next fades in, and is used instead of the pause."], ["What format is the result?", "One WAV file called joined.wav. You can add MP3, M4A, Ogg, FLAC, WAV or video files."], ["Is anything uploaded?", "No, joining happens in your browser."]],
  },
  "audio-tone-generator": {
    faq: [["What does each sound choice do?", "Smooth is a pure sine tone, Buzzy is a square wave, Bright is a sawtooth and Soft is a triangle wave."], ["What pitch is concert A?", "440 Hz. It is the starting value."], ["How long can a tone be?", "Up to 3,600 seconds, which is one hour."], ["Is it safe for my ears?", "Start with your speakers or headphones turned down, above all at high pitches, and turn them up slowly."]],
  },
  "white-pink-brown-noise": {
    intro: "Choose a type of noise and a length, listen to it on the page and save it as a WAV you can loop in any player. White noise is a bright hiss, pink is closer to rain and brown is a deep rumble. The noise is made on your device.",
    faq: [["What is the difference between the three?", "White noise has equal energy at every frequency and sounds like hiss. Pink noise has more low sound, like steady rain. Brown noise is deeper still, like a rumble."], ["Is each file different?", "Yes. Fresh random noise is made each time you open the page or change a setting."], ["Will it loop cleanly?", "It is plain noise, so a repeat is rarely noticeable, but there is no special processing for a seamless loop."], ["Does it need the internet?", "No. Once the page is loaded, the noise is made on your device."]],
  },
  "audio-frequency-sweep": {
    faq: [["Which glide should I use?", "Even to the ear spends the same time on each octave, so it is the usual choice for checking speakers. Even in Hz moves by a constant number of Hz per second."], ["Can I sweep downwards?", "Yes. Set Start pitch higher than End pitch."], ["Is this a calibrated measurement?", "No. It makes a clean test tone but does not measure anything. What you hear depends on your speakers."], ["Is anything uploaded?", "No."]],
  },
  "binaural-beats-generator": {
    faq: [["Do I need headphones?", "Yes. Each ear must get its own tone. Through speakers the two tones mix in the air and the effect is lost."], ["Do binaural beats work for sleep or focus?", "Some people find them relaxing, but the scientific evidence is mixed. Treat this as a sound maker, not a treatment."], ["What does the Beat setting do?", "It is the difference in Hz between the two ears. A lower number pulses more slowly. You can type up to 100."], ["How long can it be?", "Up to 7,200 seconds, which is two hours. Long sounds make large files."], ["Is anything sent online?", "No. The WAV is made on your device."]],
  },
  "video-frame-extractor": {
    intro: "Choose a picture every few seconds, a set number spread evenly, or just one. You get JPG or PNG files at the video's full size, and several come together in a ZIP. You can limit it to a part of the video. Nothing is uploaded.",
  },
  "trim-video": {
    intro: "Play the video, move the two handles to the part you want and get a shorter copy. Your browser records that part again as it plays, so it takes about as long as the section you keep, and the tab should stay in front. Nothing is uploaded.",
    faq: [["Can I type exact times?", "Yes. Open More settings and fill in Start and End, in seconds or as 1:30. Leave End empty to keep everything to the finish."], ["Why does it take as long as the clip?", "The browser plays the video and records it again as it goes. That is how this works without uploading anything."], ["Why must the tab stay in front?", "Browsers slow down hidden tabs, which can leave the recording choppy or stalled."], ["Is it lossless?", "No. The video is recorded again, so the picture can lose a little detail. Choose Best picture to limit that."], ["Which formats can I save?", "WebM, or MP4 where your browser can write it."]],
  },
  "crop-video": {
    faq: [["Can I draw my own crop box?", "No. You choose one of four shapes and slide Part to keep along the side that can move."], ["Does the video get stretched?", "No. A section is cut out of the picture and nothing is distorted."], ["Why does it take as long as the video?", "Your browser plays the video and records it again."], ["Is the video uploaded?", "No."]],
  },
  "compress-video": {
    faq: [["How much smaller will it get?", "It depends on the video. Going from 1080 to 720 with Smaller file often helps a lot, but results vary."], ["Can the result be bigger than the original?", "Yes, if your file was already well compressed. The page tells you when the result is noticeably larger."], ["Does it keep the sound?", "Yes, unless you turn off Keep the sound."], ["Is the video uploaded?", "No. Your browser records it again on your device."]],
  },
  "resize-video": {
    faq: [["Do I have to fill in both sides?", "No. Leave one side empty and it is worked out from the other and the video's own shape."], ["Will it stretch my video?", "Only if you turn off Keep the original shape and enter a width and height that do not match it."], ["What is the largest size?", "Up to 7,680 pixels on a side, but a browser may struggle with very large videos."], ["Is anything uploaded?", "No."]],
  },
  "remove-audio-from-video": {
    faq: [["Is the original changed?", "No. You get a new file and your original stays as it is."], ["Why is it not instant?", "Your browser plays the video and records it again, which takes as long as the clip."], ["Will the picture get worse?", "It can lose a little detail. Leave Quality on Best picture to limit that."], ["Is my video uploaded?", "No."]],
  },
  "rotate-flip-video": {
    faq: [["Can I turn it by any angle?", "No. Only by a quarter or half turn, plus the two mirror switches."], ["What if I choose nothing?", "You are asked to choose a turn or a flip first."], ["Is the sound kept?", "Yes, unless you turn Keep the sound off."], ["Is the video uploaded?", "No."]],
  },
  "video-converter": {
    faq: [["Can it convert any video?", "Only videos your browser can play, such as MP4 with H.264 or WebM. If it cannot open a file, you see a message."], ["What if MP4 does not work?", "Some browsers can only write WebM. Choose WebM, or try a recent Chrome, Safari or Edge."], ["Does the picture lose quality?", "A little, because the video is recorded again. Best picture keeps the most detail."], ["Is my video uploaded?", "No."]],
  },
  "subtitle-converter": {
    keyword: "srt to vtt", more: ["vtt to srt", "convert subtitles", "webvtt converter", "subrip to webvtt"],
    title: "SRT to VTT Converter, and VTT Back to SRT", desc: "Turn SRT subtitles into WebVTT or WebVTT into SRT. Timings and line breaks stay the same, and your captions are converted on your device.",
    h1: "Convert subtitles between SRT and VTT",
    intro: "Video sites and players do not all read the same subtitle files. Paste your captions or open the file, and get them in the other format at once. The text, line breaks and timings are kept.",
    faq: [["Which format do I need?", "Web pages use WebVTT (.vtt). Many video players and editors use SRT (.srt). Check what yours asks for."], ["Does it change the timing?", "No. Only the way the times are written changes. To move captions, use Resync Subtitles."], ["Are notes and positions kept?", "No. WebVTT notes, style blocks and position settings are left out. The captions themselves are kept."], ["Are my subtitles uploaded?", "No. They are converted on your device."]],
    related: ["subtitle-resync", "trim-video", "video-converter", "text-diff"],
  },
  "subtitle-resync": {
    keyword: "fix subtitle timing", more: ["subtitles out of sync", "shift subtitles", "delay subtitles", "srt offset"],
    title: "Resync Subtitles: Shift SRT or VTT Timing", desc: "Fix subtitles that show too early or too late. Move every caption by a few seconds, or stretch the timing when it drifts. Works on your device.",
    h1: "Fix subtitles that are out of sync",
    intro: "If captions appear before or after the words are spoken, this moves all of them at once. Paste an SRT or WebVTT file, choose how many seconds to move by and save the corrected file in the same format.",
    faq: [["Which way do I move them?", "If captions show too early, move towards Later. If they show too late, move towards Earlier, which is a negative number."], ["What is Stretch for?", "For subtitles that start right but drift further out as the film goes on, often because of a different frame rate. A value of 1 changes nothing."], ["Can captions be lost?", "Yes. A caption that ends before the start of the video after moving is left out."], ["Are my subtitles uploaded?", "No. The timing is changed on your device."]],
    related: ["subtitle-converter", "trim-video", "change-video-speed", "video-metadata"],
  },
};
