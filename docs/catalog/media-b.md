# media-b  (category media; video. All need browser APIs (HTMLVideoElement, canvas, MediaRecorder, WebCodecs where available), so needsBrowser true; keep the maths (frame times, crop rects, speed factors, grid layout) pure and tested; mark runtime behaviour UNVERIFIED in your report. Be honest in descriptions about format support and "re-encoded in real time".)
Video Metadata | duration, resolution, frame preview
Video Frame Extractor | frames at a time or interval as images (ZIP)
Video Thumbnails | grid of evenly spaced thumbnails
Video to GIF | short clip to animated GIF (needs a GIF encoder: write video-gif.ts or import ../more/images-b helper if it exists by the time you finish; prefer your own small encoder)
Trim Video | cut and re-encode (MediaRecorder from captureStream)
Crop Video | 1:1, 9:16, 4:5, 16:9
Compress Video | lower resolution and bitrate
Resize Video
Remove Audio from Video
Images to GIF | image sequence to GIF [+images] (own encoder or shared one)
Rotate / Flip Video
Change Video Speed | audio pitch kept where the browser allows
Video Converter (WebM / MP4) | re-encode to whatever the browser can encode
Screen Recorder | SKIP (live)
Webcam Recorder | SKIP (live)
