import type { UiFile } from "./types";

/** Settings many sound and video tools share. */
type Fields = NonNullable<UiFile[string]["fields"]>;
type Field = Fields[string];
const wav: Field = { label: "WAV quality", more: true, choices: { "16": "16-bit, smallest", "24": "24-bit, studio", "32": "32-bit float" }, help: "16-bit suits almost everything. 32-bit float never clips loud parts." };
const rate: Field = { label: "Sample rate", more: true, help: "44,100 Hz is CD quality." };
const volume: Field = { label: "Volume", control: "slider", slider: { min: 0.05, max: 1, step: 0.05, ends: ["Quiet", "Loud"] } };
const fade = (label: string): Field => ({ label, unit: "s", control: "slider", slider: { min: 0, max: 10, step: 0.5 } });
const curve: Field = { label: "Fade shape", more: true, choices: { smooth: "Smooth", linear: "Steady", exponential: "Slow start" } };
const sound: Field = { label: "Keep the sound" };
const saveAs: Field = { label: "Save as", more: true, choices: { auto: "Pick for me", webm: "WebM", mp4: "MP4" }, help: "Not every browser can write MP4. If yours cannot, choose WebM." };
const fps: Field = { label: "Frames per second", more: true, help: "30 looks smooth. Fewer can look choppy." };
const quality: Field = { label: "Quality", more: true, choices: { high: "Best picture", balanced: "Balanced", small: "Smaller file" } };
const clock = "Seconds, or minutes and seconds like 1:30.";
const from: Field = { label: "Start", more: true, placeholder: "0", help: clock };
const till: Field = { label: "End", more: true, placeholder: "The end", help: "Leave empty to go on to the end." };

export const mediaUi: UiFile = {
  "audio-trimmer": {
    layout: "visual", action: "Trim audio", working: "Cutting the sound",
    input: { label: "Drop the sound you want to cut", more: "Add more sounds" }, picker: { kind: "trim", start: "start", end: "end" },
    empty: "Only the part you keep.", next: ["audio-fade-in-out", "audio-joiner"],
    fields: { start: { label: "Start", unit: "s", more: true }, end: { label: "End", unit: "s", more: true, blank: 0, placeholder: "The end" }, bits: { label: "WAV quality", more: true } },
  },
  "audio-tone-generator": {
    layout: "generator", action: "Download tone", working: "Making the tone", live: true,
    empty: "A steady tone at the pitch you choose.", next: ["audio-frequency-sweep"],
    fields: { freq: { label: "Pitch", unit: "Hz", control: "slider", slider: { min: 40, max: 2000, step: 10, ends: ["Low", "High"] }, help: "440 is the note A." }, wave: { label: "Sound", choices: { sine: "Smooth", square: "Buzzy", sawtooth: "Bright", triangle: "Soft" } }, seconds: { label: "Length", unit: "s", control: "stepper" }, amp: { label: "Volume", more: true }, rate: { more: true }, bits: { label: "WAV quality", more: true } },
  },
  "audio-inspector": {
    layout: "check", action: "Read sound details", working: "Reading the sound",
    description: "See a sound file's type, length, channels, tags and how loud it is.",
    input: { label: "Drop a sound file to look inside", more: "Add more sounds" },
    empty: "The type, length, loudness and tags of each sound.", next: ["audio-waveform-viewer", "normalize-audio", "audio-to-wav"],
  },
  "audio-waveform-viewer": {
    layout: "visual", action: "Draw the waveform", working: "Drawing the waveform",
    description: "Turn a sound into a picture of its waveform.",
    input: { label: "Drop the sound you want to draw", more: "Add more sounds" },
    empty: "A PNG picture of the sound wave.", next: ["audio-spectrogram", "audio-trimmer"],
    fields: {
      theme: { label: "Background" },
      fill: { label: "Stretch to fill the height", help: "Helps when the sound is quiet." },
      width: { label: "Picture width", unit: "px", more: true },
      height: { label: "Picture height", unit: "px", more: true },
    },
  },
  "audio-spectrogram": {
    layout: "visual", action: "Draw the spectrogram", working: "Measuring the pitches",
    description: "See which pitches a sound contains over time, and find its strongest one.",
    input: { label: "Drop the sound you want to see", more: "Add more sounds" },
    empty: "A picture with low notes at the bottom and high notes at the top.", next: ["audio-waveform-viewer", "audio-pitch-shifter"],
    fields: {
      size: { label: "Detail", choices: { "1024": "Sharper in time", "2048": "Balanced", "4096": "Sharper in pitch" } },
      range: { label: "Show faint sounds", unit: "dB", control: "slider", slider: { min: 20, max: 120, step: 5, ends: ["Loud only", "Faint too"] } },
      maxFreq: { label: "Highest pitch shown", unit: "Hz", more: true, blank: 0, placeholder: "All", help: "8000 is enough for most voices." },
    },
  },
  "extract-audio-from-video": {
    layout: "file", action: "Take out the sound", working: "Taking out the sound",
    description: "Save the sound of a video as a WAV file.",
    input: { label: "Drop the video whose sound you want", more: "Add more videos" },
    empty: "The sound of your video as a WAV file.", next: ["audio-trimmer", "audio-compressor", "audio-cleaner"],
    fields: { bits: wav },
  },
  "change-audio-volume": {
    layout: "file", action: "Change the volume", working: "Changing the volume",
    description: "Make a sound louder or quieter, and fade it in or out if you like.",
    input: { label: "Drop the sound to make louder or quieter", more: "Add more sounds" },
    empty: "The same sound at the new volume, as a WAV file.", next: ["normalize-audio", "audio-compressor"],
    fields: {
      gainDb: { label: "Volume change", unit: "dB", control: "slider", slider: { min: -30, max: 30, step: 0.5, ends: ["Quieter", "Louder"] }, help: "0 changes nothing. Go up in small steps to avoid distortion." },
      fadeIn: { ...fade("Fade in"), more: true }, fadeOut: { ...fade("Fade out"), more: true }, curve, bits: wav,
    },
  },
  "audio-fade-in-out": {
    layout: "file", action: "Add fades", working: "Fading the sound",
    description: "Let a sound start softly and end softly.",
    input: { label: "Drop the sound you want to fade", more: "Add more sounds" },
    empty: "The same sound with a soft start and end, as a WAV file.", next: ["audio-joiner", "audio-compressor"],
    fields: { fadeIn: fade("Fade in"), fadeOut: fade("Fade out"), curve, bits: wav },
  },
  "change-audio-speed": {
    layout: "file", action: "Change the speed", working: "Changing the speed",
    description: "Play a sound faster or slower. Voices get higher or lower with the speed.",
    input: { label: "Drop the sound to speed up or slow down", more: "Add more sounds" },
    empty: "The sound at the new speed, as a WAV file.", next: ["change-audio-tempo", "audio-pitch-shifter"],
    fields: { factor: { label: "Speed", unit: "×", control: "slider", slider: { min: 0.25, max: 4, step: 0.05, ends: ["Slower", "Faster"] }, help: "1 is normal, 2 is twice as fast." }, bits: wav },
  },
  "change-audio-tempo": {
    layout: "file", action: "Change the tempo", working: "Changing the tempo",
    description: "Speed a recording up or slow it down while voices keep their normal pitch.",
    input: { label: "Drop the sound to speed up or slow down", more: "Add more sounds" },
    empty: "The sound at the new speed with its pitch unchanged, as a WAV file.", next: ["remove-silence-audio", "audio-compressor"],
    fields: { factor: { label: "Speed", unit: "×", control: "slider", slider: { min: 0.5, max: 3, step: 0.05, ends: ["Slower", "Faster"] }, help: "1 is normal. Up to 1.5 sounds cleanest." }, bits: wav },
  },
  "audio-pitch-shifter": {
    layout: "file", action: "Change the pitch", working: "Changing the pitch",
    description: "Make a sound higher or lower without changing its length.",
    input: { label: "Drop the sound to make higher or lower", more: "Add more sounds" },
    empty: "The sound at the new pitch, as a WAV file.", next: ["change-audio-tempo", "audio-compressor"],
    fields: { semitones: { label: "Pitch", unit: "semitones", control: "slider", slider: { min: -12, max: 12, step: 1, ends: ["Lower", "Higher"] }, help: "One semitone is one piano key. 12 is a full octave." }, bits: wav },
  },
  "audio-cleaner": {
    layout: "file", action: "Clean up the sound", working: "Turning down the noise",
    description: "Turn down hiss, hum and fan noise in a recording and bring up its volume.",
    input: { label: "Drop the recording you want to clean", more: "Add more recordings" },
    empty: "The same recording with less background noise, as a WAV file.", next: ["remove-silence-audio", "audio-trimmer", "audio-compressor"],
    fields: {
      strength: { label: "How much to clean", choices: { light: "Light", medium: "Medium", strong: "Strong" }, help: "Strong removes more noise but can make a voice sound hollow." },
      rumble: { label: "Cut low rumble", help: "Wind and bumps on the desk." },
      level: { label: "Bring the volume up to a normal level" }, bits: wav,
    },
  },
  "audio-compressor": {
    layout: "file", action: "Make it smaller", working: "Making the sound smaller",
    description: "Make a sound file much smaller, saved as M4A or Ogg, whichever your browser can write.",
    input: { label: "Drop the sounds you want to make smaller", more: "Add more sounds" },
    empty: "The same sound in a smaller file.", next: ["audio-trimmer", "audio-inspector"],
    fields: {
      bitrate: { label: "Quality", choices: { "160": "Best for music", "96": "Balanced", "48": "Best for speech", "32": "Smallest file" } },
      mono: { label: "Mix to one channel", help: "The same sound on both sides. Fine for speech." },
    },
  },
  "reverse-audio": {
    layout: "file", action: "Reverse the sound", working: "Turning the sound around",
    input: { label: "Drop the sound to play backwards", more: "Add more sounds" },
    empty: "Your sound playing from end to start, as a WAV file.", next: ["change-audio-speed", "audio-joiner"],
    fields: { bits: wav },
  },
  "normalize-audio": {
    layout: "file", action: "Set the volume", working: "Setting the volume",
    description: "Raise or lower a whole recording so its loudest moment sits at the level you choose.",
    input: { label: "Drop the recordings to bring to one level", more: "Add more recordings" },
    empty: "Each recording with its loudest moment at the same level, as a WAV file.", next: ["audio-cleaner", "audio-joiner", "audio-compressor"],
    fields: { target: { label: "Loudest moment", unit: "dB", control: "slider", slider: { min: -20, max: 0, step: 0.5, ends: ["Quieter", "Loudest"] }, help: "-1 suits most recordings." }, bits: wav },
  },
  "remove-silence-audio": {
    layout: "file", action: "Cut the silences", working: "Finding the silent gaps",
    description: "Cut long pauses and quiet gaps out of a recording.",
    input: { label: "Drop the recording with pauses in it", more: "Add more recordings" },
    empty: "A shorter recording without the long pauses, as a WAV file.", next: ["audio-cleaner", "normalize-audio", "audio-compressor"],
    fields: {
      threshold: { label: "Silence level", unit: "dB", control: "slider", slider: { min: -70, max: -20, step: 1, ends: ["Only real silence", "Quiet noise too"] } },
      minLen: { label: "Cut pauses longer than", unit: "s" },
      keep: { label: "Quiet to leave at each cut", unit: "s", more: true, help: "Keeps words from running together." }, bits: wav,
    },
  },
  "stereo-mono-converter": {
    layout: "file", action: "Convert channels", working: "Changing the channels",
    description: "Turn stereo into mono or mono into stereo, swap the sides, or keep just one side.",
    input: { label: "Drop the sound to convert", more: "Add more sounds" },
    empty: "The sound with its left and right sides changed, as a WAV file.", next: ["normalize-audio", "audio-compressor"],
    fields: { mode: { label: "What to do", choices: { mono: "Mix both sides into one (mono)", stereo: "Put the sound on both sides (stereo)", swap: "Swap left and right", left: "Keep only the left side", right: "Keep only the right side" } }, bits: wav },
  },
  "audio-to-wav": {
    layout: "file", action: "Convert to WAV", working: "Converting to WAV",
    input: { label: "Drop the sounds you want as WAV", more: "Add more sounds" },
    empty: "Each sound as a WAV file that almost any program can open.", next: ["audio-trimmer", "audio-joiner"],
    fields: { bits: wav },
  },
  "audio-joiner": {
    layout: "file", action: "Join the sounds", working: "Joining the sounds",
    description: "Join several sounds into one file, with a pause or a smooth blend between them.",
    input: { label: "Drop the sounds you want to join", more: "Add more sounds" },
    empty: "One WAV file with all your sounds, in the order you choose.", next: ["audio-fade-in-out", "normalize-audio", "audio-compressor"],
    fields: {
      gap: { label: "Pause between sounds", unit: "s", blank: 0, placeholder: "None", showIf: { key: "crossfade", is: [0] } },
      crossfade: { label: "Blend into each other", unit: "s", blank: 0, placeholder: "No blend", help: "One sound fades out while the next fades in. Used instead of a pause." }, bits: wav,
    },
  },
  "white-pink-brown-noise": {
    layout: "generator", action: "Download noise", working: "Making the noise", live: true,
    description: "Make steady background noise for sleep, focus or testing, and save it as a sound file.",
    empty: "A steady noise you can play here or save.", next: ["audio-tone-generator", "audio-fade-in-out"],
    fields: { color: { label: "Type of noise", choices: { white: "White: hiss", pink: "Pink: rain", brown: "Brown: rumble" } }, seconds: { label: "Length", unit: "s", help: "60 is one minute." }, amp: volume, stereo: { label: "Different noise in each ear", more: true, help: "Sounds wider on headphones. Makes the file twice as big." }, rate, bits: wav },
  },
  "audio-frequency-sweep": {
    layout: "generator", action: "Download sweep", working: "Making the sweep", live: true,
    description: "Make a tone that glides from low to high, to test speakers and headphones.",
    empty: "A tone that glides from one pitch to another.", next: ["audio-tone-generator", "audio-spectrogram"],
    fields: { from: { label: "Start pitch", unit: "Hz" }, to: { label: "End pitch", unit: "Hz", help: "People hear from about 20 to 20,000 Hz." }, seconds: { label: "Length", unit: "s", control: "stepper" }, amp: volume, mode: { label: "Glide", more: true, choices: { log: "Even to the ear", linear: "Even in Hz" } }, rate, bits: wav },
  },
  "binaural-beats-generator": {
    layout: "generator", action: "Download beats", working: "Making the beats", live: true, start: { seconds: 60 },
    description: "Make a sound with a slightly different tone in each ear. Use headphones.",
    empty: "A stereo sound to play through headphones.", next: ["white-pink-brown-noise", "audio-fade-in-out"],
    fields: { beat: { label: "Beat", unit: "Hz", control: "slider", slider: { min: 0.5, max: 40, step: 0.5, ends: ["Slower", "Faster"] }, help: "The difference between your left and right ear." }, base: { label: "Tone", unit: "Hz", control: "slider", slider: { min: 50, max: 500, step: 5, ends: ["Low", "High"] } }, seconds: { label: "Length", unit: "s", help: "300 is five minutes. Longer sounds take a moment to make." }, amp: volume, rate, bits: wav },
  },
  "dtmf-tone-generator": {
    layout: "generator", action: "Download tones", working: "Dialling the keys", live: true,
    description: "Turn a phone number into the beeps a phone keypad makes.",
    input: { label: "Phone number or keys", control: "line", placeholder: "555-0132", start: "555-0132", help: "Digits, *, # and the letters A to D. Spaces and dashes are skipped." },
    empty: "The keypad beeps for your number.", next: ["audio-tone-generator", "morse-code-translator"],
    fields: { toneMs: { label: "Length of each beep", unit: "ms", control: "slider", slider: { min: 50, max: 500, step: 10, ends: ["Short", "Long"] } }, gapMs: { label: "Pause between beeps", unit: "ms", control: "slider", slider: { min: 0, max: 500, step: 10 } }, amp: { ...volume, more: true }, rate, bits: wav },
  },
  "metronome-click-track": {
    layout: "generator", action: "Download click track", working: "Making the clicks", live: true,
    description: "Make a steady click to practise or record to, at the speed you choose.",
    empty: "A steady click you can play here or save.", next: ["audio-tone-generator", "audio-joiner"],
    fields: { bpm: { label: "Speed", unit: "beats per minute", control: "slider", slider: { min: 30, max: 260, step: 1, ends: ["Slow", "Fast"] } }, beats: { label: "Beats in a bar", control: "stepper", help: "4 for most songs, 3 for a waltz." }, bars: { label: "Number of bars", control: "stepper" }, accent: { label: "Higher click on the first beat" }, rate, bits: wav },
  },
  "video-metadata": {
    layout: "check", action: "Read video details", working: "Reading the video", key: "Length",
    description: "See how long, how large and what shape a video is, with a still picture from it.",
    input: { label: "Drop a video to see its details" },
    empty: "The length, size and shape of your video, and one still picture.", next: ["compress-video", "video-thumbnails"],
    fields: { at: { label: "Take the still picture at", more: true, placeholder: "Near the start", help: clock } },
  },
  "video-frame-extractor": {
    layout: "file", action: "Save the pictures", working: "Taking pictures from the video",
    description: "Save still pictures from a video: one, a set number, or one every few seconds.",
    input: { label: "Drop the video you want pictures from" },
    empty: "Full-size still pictures from your video. Several come in one ZIP.", next: ["video-thumbnails", "image-compressor"],
    fields: {
      mode: { label: "Which pictures", choices: { interval: "Every few seconds", count: "A set number", one: "Just one" } },
      every: { label: "One picture every", unit: "s", showIf: { key: "mode", is: ["interval"] } },
      count: { label: "How many pictures", control: "stepper", showIf: { key: "mode", is: ["count"] }, help: "Spread evenly, 200 at most." },
      start: { label: "Start at", placeholder: "0", help: "The moment to use, or where to begin. Seconds, or minutes and seconds like 1:30." },
      end: { ...till, label: "Stop at", showIf: { key: "mode", is: ["interval", "count"] } },
      image: { label: "Save as", more: true, choices: { "image/jpeg": "JPG, smaller", "image/png": "PNG, sharpest" } },
    },
  },
  "video-thumbnails": {
    layout: "file", action: "Make the overview", working: "Taking small pictures",
    description: "See a whole video at a glance: one picture with small stills from start to end.",
    input: { label: "Drop the video you want an overview of" },
    empty: "One picture with a grid of small stills from your video.", next: ["video-frame-extractor", "image-compressor"],
    fields: { count: { label: "How many stills", control: "stepper" }, cols: { label: "Stills in a row", control: "stepper" }, labels: { label: "Print the time on each still" }, width: { label: "Width of each still", unit: "px", more: true }, image: { label: "Save as", more: true, choices: { "image/png": "PNG", "image/jpeg": "JPG, smaller" } } },
  },
  "video-to-gif": {
    layout: "file", action: "Make a GIF", working: "Making your GIF",
    description: "Turn up to 20 seconds of a video into a moving GIF picture without sound.",
    input: { label: "Drop the video you want as a GIF" },
    empty: "A moving picture you can post or send.", next: ["trim-video", "image-sequence-to-gif"],
    fields: {
      start: { label: "Start at", placeholder: "0", help: clock },
      length: { label: "Length", unit: "s", control: "slider", slider: { min: 0.5, max: 20, step: 0.5 } },
      width: { label: "Width", unit: "px", control: "slider", slider: { min: 100, max: 800, step: 10, ends: ["Smaller file", "Sharper"] }, help: "Never wider than the video itself." },
      fps: { label: "Frames per second", more: true, control: "slider", slider: { min: 1, max: 20, step: 1, ends: ["Smaller file", "Smoother"] } },
      loop: { label: "Repeat forever", more: true },
    },
  },
  "image-sequence-to-gif": {
    layout: "file", order: true, example: { file: ["png", "png"] }, action: "Make a GIF", working: "Making your GIF",
    description: "Turn several pictures into one moving GIF.",
    input: { label: "Drop the pictures you want in the GIF", more: "Add more pictures" },
    empty: "One moving picture that shows your pictures in turn.", next: ["video-to-gif", "gif-frame-extractor"],
    fields: {
      delay: { label: "Show each picture for", unit: "ms", control: "slider", slider: { min: 50, max: 3000, step: 50, ends: ["Faster", "Slower"] }, help: "1000 is one second." },
      sort: { label: "Sort by file name", help: "Turn it off to use the order you added them in." },
      width: { label: "Width", unit: "px", more: true, help: "The first picture sets the shape, and it is never made larger." },
      loop: { label: "Repeat forever", more: true },
    },
  },
  "trim-video": {
    layout: "visual", action: "Trim video", working: "Recording the part you keep",
    description: "Keep only the part of a video you want. Takes about as long as that part plays.",
    input: { label: "Drop the video you want to cut" }, picker: { kind: "trim", start: "start", end: "end" },
    empty: "Only the part of the video you keep.", next: ["compress-video", "video-joiner", "video-to-gif"],
    fields: { start: from, end: till, audio: sound, quality, format: saveAs, fps },
  },
  "crop-video": {
    layout: "visual", action: "Crop video", working: "Recording the cropped video",
    description: "Cut a video to a square, tall or wide shape. Takes about as long as the video plays.",
    input: { label: "Drop the video you want to crop" },
    empty: "Your video in the new shape, without stretching.", next: ["resize-video", "compress-video"],
    fields: {
      ratio: { label: "Shape", choices: { "1:1": "Square 1:1", "9:16": "Tall 9:16", "4:5": "Portrait 4:5", "16:9": "Wide 16:9" } },
      pos: { label: "Part to keep", unit: "%", control: "slider", slider: { min: 0, max: 100, step: 1, ends: ["Left or top", "Right or bottom"] }, help: "50 keeps the middle." },
      audio: sound, quality, format: saveAs, fps,
    },
  },
  "compress-video": {
    layout: "file", action: "Make it smaller", working: "Recording a smaller video",
    description: "Make a video file smaller. Takes about as long as the video plays.",
    input: { label: "Drop the video you want to make smaller" },
    empty: "The same video in a smaller file.", next: ["video-to-size", "trim-video"],
    fields: { height: { label: "Longest side", choices: { "0": "Keep the size", "1080": "1080 px", "720": "720 px", "480": "480 px", "360": "360 px" }, help: "Fewer pixels make a smaller file." }, quality: { ...quality, more: false }, audio: sound, format: saveAs, fps: { ...fps, help: "24 is enough for most videos." } },
  },
  "resize-video": {
    layout: "visual", action: "Resize video", working: "Recording at the new size",
    description: "Change the width and height of a video. Takes about as long as the video plays.",
    input: { label: "Drop the video you want to resize" },
    empty: "Your video at the new size.", next: ["crop-video", "compress-video"],
    fields: { width: { label: "Width", unit: "px", blank: 0, placeholder: "Automatic" }, height: { label: "Height", unit: "px", blank: 0, placeholder: "Automatic", help: "Fill in one side and the other follows." }, keep: { label: "Keep the original shape", help: "With both sides filled in, the video fits inside them without stretching." }, audio: sound, quality, format: saveAs, fps },
  },
  "remove-audio-from-video": {
    layout: "file", action: "Remove the sound", working: "Recording without sound",
    description: "Make a silent copy of a video. Takes about as long as the video plays.",
    input: { label: "Drop the video you want without sound" },
    empty: "The same video without any sound.", next: ["compress-video", "trim-video"],
    fields: { quality, format: saveAs, fps },
  },
  "rotate-flip-video": {
    layout: "visual", action: "Turn the video", working: "Recording the turned video",
    description: "Turn a sideways video upright, or mirror it. Takes about as long as the video plays.",
    input: { label: "Drop the video you want to turn or mirror" },
    empty: "Your video the right way round.", next: ["crop-video", "trim-video"],
    fields: { rotate: { label: "Turn", choices: { "0": "Don't turn", "90": "Right 90°", "180": "Upside down", "270": "Left 90°" } }, flipH: { label: "Mirror left to right" }, flipV: { label: "Flip top to bottom" }, audio: sound, quality, format: saveAs, fps },
  },
  "change-video-speed": {
    layout: "file", action: "Change the speed", working: "Recording at the new speed",
    description: "Speed a video up or slow it down. Takes about as long as the new video plays.",
    input: { label: "Drop the video to speed up or slow down" },
    empty: "Your video at the new speed.", next: ["trim-video", "compress-video"],
    fields: { speed: { label: "Speed", unit: "×", control: "slider", slider: { min: 0.25, max: 4, step: 0.25, ends: ["Slow motion", "Faster"] }, help: "1 is normal, 2 is twice as fast." }, audio: sound, start: { ...from, label: "Keep from" }, end: { ...till, label: "Keep until" }, quality, format: saveAs, fps },
  },
  "video-converter": {
    layout: "file", action: "Convert video", working: "Recording in the new format",
    description: "Save a video as WebM or MP4, if your browser can write it. Takes as long as the video plays.",
    input: { label: "Drop the video you want to convert" },
    empty: "Your video in the format you choose.", next: ["compress-video", "trim-video"],
    fields: { format: { ...saveAs, more: false }, audio: sound, quality, fps },
  },
  "video-to-size": {
    layout: "file", action: "Make it fit", working: "Recording a smaller video",
    description: "Get a video under a size limit for email or chat. Takes at least as long as the video plays.",
    input: { label: "Drop the video that is too big" },
    empty: "Your video, small enough to send.", next: ["trim-video", "compress-video"],
    fields: { mb: { label: "Largest size", unit: "MB", help: "Many email services allow 25 MB. Check yours." }, audio: sound, format: saveAs },
  },
  "video-sound-cleaner": {
    layout: "file", action: "Clean up the sound", working: "Turning down the noise",
    description: "Turn down hiss, hum and fan noise in a video. Takes about as long as the video plays.",
    input: { label: "Drop the video with noisy sound" },
    empty: "The same video with less background noise.", next: ["trim-video", "compress-video"],
    fields: { strength: { label: "How much to clean", help: "Strong removes more noise but can make a voice sound hollow." }, format: saveAs },
  },
  "video-joiner": {
    layout: "file", action: "Merge videos", working: "Joining your videos",
    description: "Join several videos into one. Takes about as long as all of them play.",
    input: { label: "Drop the videos you want to join", more: "Add more videos" },
    empty: "One video with all your clips, in the order you choose.", next: ["trim-video", "compress-video", "video-to-size"],
    fields: { shape: { label: "Picture size", choices: { first: "Same as the first video", "1920x1080": "Wide, 1920 × 1080", "1280x720": "Wide, 1280 × 720", "1080x1920": "Tall, 1080 × 1920", "1080x1080": "Square, 1080 × 1080" }, help: "Clips of another shape get black bars. Nothing is cut off." }, audio: sound, quality, format: saveAs },
  },
  "subtitle-converter": {
    layout: "text", action: "Convert subtitles", working: "Converting", live: true,
    description: "Turn SRT subtitles into WebVTT, or WebVTT into SRT. The timing stays the same.",
    input: { label: "Paste your subtitles", placeholder: "1\n00:00:01,000 --> 00:00:03,500\nHello and welcome." },
    empty: "The same subtitles in the other format, ready to save.", next: ["subtitle-resync"],
    fields: { to: { label: "Convert to", choices: { auto: "The other one", vtt: "WebVTT (.vtt)", srt: "SRT (.srt)" } } },
  },
  "subtitle-resync": {
    layout: "text", action: "Fix the timing", working: "Moving the subtitles", live: true,
    description: "Fix subtitles that show too early or too late.",
    input: { label: "Paste your subtitles", placeholder: "1\n00:00:01,000 --> 00:00:03,500\nHello and welcome." },
    empty: "The same subtitles at the right moment, ready to save.", next: ["subtitle-converter"],
    fields: { seconds: { label: "Move by", unit: "s", control: "slider", slider: { min: -10, max: 10, step: 0.1, ends: ["Earlier", "Later"] }, help: "Type a larger number if they are further out." }, factor: { label: "Stretch", more: true, help: "For subtitles that drift more and more. 1 changes nothing, 0.95904 fits 23.976 to 25 fps, 1.04271 the reverse." } },
  },
};
