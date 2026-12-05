# media-a  (category media; audio. Pure WAV parsing/writing in Node-testable functions; other formats decode with AudioContext/OfflineAudioContext (needsBrowser). Output WAV.)
Audio Inspector | format, duration, sample rate, channels, tags (ID3v2/RIFF INFO), peaks
Waveform Viewer | PNG waveform image (canvas needsBrowser; pure peak computation tested)
Audio Trimmer | cut a section, WAV
Audio Spectrogram | PNG and dominant pitch (write an FFT, test with a sine)
Extract Audio from Video | WAV (needsBrowser)
Change Audio Volume | gain with fades
Audio Fade In / Out
Change Audio Speed | pitch follows (resample)
Change Tempo (Keep Pitch) | WSOLA or overlap-add
Pitch Shifter | semitones keeping length
Reverse Audio
Normalize Audio | peak target
Remove Silence | threshold, min duration
Stereo ↔ Mono | mix, duplicate, swap, extract channels
Audio to WAV Converter | MP3, M4A, Ogg, FLAC, video audio to 16/24/32-bit WAV
Audio Joiner | merge with gaps or crossfades
Voice Recorder | SKIP (live)
Tone Generator | sine, square, saw, triangle WAV at frequency/duration [+utilities]
White / Pink / Brown Noise | WAV [+utilities]
Frequency Sweep | glide low to high WAV
Binaural Beats | two-tone stereo WAV
DTMF Tone Generator | keypad tones for a number
Metronome | click track WAV with accents, 30-260 BPM [+utilities]
Notes: shared file media-a-wav.ts exports readWav/writeWav/mix helpers; test with synthetic sine buffers. Also export them for media-b to import (media-b may import from ./media-a-wav only after it exists; otherwise write its own).
