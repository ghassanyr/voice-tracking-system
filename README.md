# Voice Tracking System

A local web app that keeps podcast guests on time. A host and one guest each wear a microphone. The app detects who is speaking, runs a stopwatch only while the guest speaks, and shows it next to the target time for the current question. Both people watch one shared screen.

## Status

In development. Steps 1 to 6 of the project steps are implemented: audio input and test mode, channel-based detection with tolerances, the stopwatch and session screen, recording and podcast storage, the settings page, voice-based detection with voice samples, and the guided setup check with automatic strategy selection. Auto-advance is available as an optional setting. Validation with the real microphone hardware remains pending. The voice strategy has had one short test with a single microphone.

## Getting started

### Prerequisites

- Node.js
- pnpm
- pm2

### Install and build

```bash
pnpm install
pnpm build
```

### Development

```bash
pnpm dev
```

To check the code with ESLint:
```bash
pnpm lint
```

### Run locally with pm2

The app is served on port 2000.
```bash
pm2 start ecosystem.config.cjs
```

Then open http://localhost:2000.

To stop it, or to remove it from pm2:
```bash
pm2 stop voice-tracking-system
pm2 delete voice-tracking-system
```

## Features

- A stopwatch that runs only while the guest speaks, shown next to the target time for the current question.
- Color feedback: green, then yellow when time is running out, then red when over the target.
- Automatic speaker detection with two interchangeable strategies, chosen by a guided setup check.
- A setup screen for the podcast title, the questions and a target guest time per question.
- Audio recording (audio only) with the results saved per podcast.
- A settings page.
- A test mode that works without the real microphones.

## How it works

1. The host creates a podcast: a title, a list of questions, and a target guest time per question. The list is fixed once the session starts.
2. The app detects who is speaking and drives the stopwatch.
3. The host moves to the next question with a button or keyboard shortcut, and can go back to the previous question or pause the stopwatch. With the optional auto-advance setting (off by default), the app moves on by itself when the host talks for a few seconds after the guest has answered. The host always ends the last question by hand.
4. The audio and the results are saved in the podcast's folder.

### Stopwatch

- Runs only while the guest speaks.
- Freezes, and stays visible, when the guest stops.
- Accumulates if the guest returns to the same question.
- Resets on the next question.
- Keeps counting up, in red, after the target time is passed.
- Can be paused and resumed by the host.
- Can be reset to 0 for the current question by the host. Other questions keep their time.
- Going back to a previous question continues from that question's saved time.
- Starts counting only after the host has talked for the start delay, or has moved to the next question. Until then the screen shows "Sunucu bekleniyor".
- The voice strategy decides about 1.5 seconds late (half of `voiceWindowSeconds`). The screen shows the stopwatch that much later, so the shown time never goes back when the guest stops. The saved times are not delayed. With the channel strategy there is no delay.

### Colors

Each question has a suggested answer duration in whole minutes. The stopwatch box is:

- Green while there is time left.
- Yellow when 30 seconds or less remain. The number of seconds is a setting (`yellowRemainingSeconds`), editable from the gear icon in the top right corner.
- Red once the duration is passed. The overtime is shown as well.

### Session screen

- Starting the session also starts listening on the chosen microphones.
- The question number and text are shown in a large box above the stopwatch. The target time is shown next to the stopwatch.
- A host box and a guest box sit between them (and, larger, on the setup page). A box fills with color while that mic hears a voice, and gets a thick border once the speech is confirmed after the start delay.
- Keyboard shortcuts: Space for the next question, Z for the previous question, P to pause or resume the stopwatch, R to reset the current question's time. Hovering over a button shows its shortcut.
- After the last question, a closing screen slides in: "Sorularımız bu kadardı, cevaplarınız için teşekkürler". The host can still go back from it.
- The recording begins when "Oturumu başlat" is pressed, so an introduction before that is not in it.

### Tolerances

Two separate, configurable tolerances, roughly 2 to 3 seconds by default:

- **Start delay:** speech must continue for N seconds before the guest counts as speaking. The timer is then backdated to the real start of the speech.
- **Stop delay:** silence must last N seconds before the guest counts as stopped. Those seconds are counted as guest time, and so are the first seconds of the host taking over.

A sound that is not confirmed yet is forgotten after a short gap (`maxSpeechGapSeconds`), so separate coughs or "hı hı"s do not add up to speech.

When both people speak at once (overlap), the current state is kept. The voice strategy cannot hear an overlap: it always picks one person.

## Speaker detection

Detection has two interchangeable strategies behind one interface. The tolerances apply to both.

1. **Channel strategy (primary).** Compares the level of each channel using an AudioWorklet. Used when the microphones arrive as separate channels, either as two devices or as one device with two channels (swappable). When both channels are above the noise floor and one is `bleedRatio` times louder, the quieter one is treated as mic bleed.
2. **Voice strategy (fallback, built in v1).** Compares a single mixed channel with a voice sample of each person, using spectral features and, when the two voices clearly differ, pitch. The session cannot start without a sample from both the host and the guest: the host's sample alone was not enough on a real recording. Both read a short text on the "Ses örnekleri" page. The samples must come from the microphone used in the session. No audio is kept from them, and they are cleared when the page is reloaded.

A guided setup check detects the audio setup and picks the strategy:

- Two distinct channels: channel strategy.
- Two identical channels: voice strategy.
- One mono channel: voice strategy.
- One silent channel (probably a microphone that is off): no strategy is chosen. Check the microphones and run it again, or choose the input by hand.
- Unclear: no strategy is chosen. Talk in turn and run it again, or choose the input by hand.

How the check works:

- It is started with the "Kurulum kontrolü" button on the setup page. The button appears only for a single device ("Tek cihaz, iki kanal" or "Tek cihaz, tek kanal"), not for "İki mikrofon".
- The host talks for `setupCheckSeconds` (3 seconds by default) while the guest is quiet. Then the host stops, and the guest talks for the same time. Only speech counts, so pauses do not use up the time.
- Two channels count as separate when each person is `setupCheckRatio` times (2 by default) louder on their own side.
- A device with one channel is answered at once, without anyone talking.
- If the host is on the right channel of a device, the channels are swapped automatically.
- When the voice strategy is chosen, the result leads to the voice samples page. The result is also shown on the setup page, next to the strategy in use.

The strategy can be overridden manually in settings. It cannot be changed during a session. On the setup page, "Tek cihaz, tek kanal" selects the voice strategy and the other two inputs select the channel strategy.

Browser echo cancellation, noise suppression and auto-gain must be turned off. They distort the level comparison.

## Scope of v1

In scope:

- One host and one guest.
- Turkish podcasts. The UI text is in Turkish.
- Runs locally on a standard CPU only laptop.
- Audio recording (audio only, no video).

Out of scope:

- Accounts or permissions.
- Transcription.
- A database.
- Automated tests.
- Zod or other runtime schema validation.
- More than two speakers.

## Tech stack

Installed:

- TypeScript
- Next.js (App Router, React)
- Tailwind CSS
- ESLint
- Web Audio API with AudioWorklet (levels)
- Zustand for state
- pnpm and pm2 for building and local hosting
- MediaRecorder with webm (session recording)
- Meyda and pitchy (voice strategy)


## Project layout

- `src/` holds the source code (Next.js App Router).
- `public/` holds static files.
- `ecosystem.config.cjs` is the pm2 configuration.
- `settings.json` and `podcasts/` hold the app's data. They are in the project root and are git-ignored, so they are not part of the repository.

## Data and storage

- **settings.json:** all settings. The settings page (gear icon) is built from `src/settings/setting-fields.ts`, and the server only accepts the values listed there. Includes the tolerances, `yellowRemainingSeconds`, `bleedRatio`, `maxSpeechGapSeconds`, mic sensitivity, the room-noise floor and how it is measured (`noiseMeasureSeconds`, `noiseFloorMultiplier`), the strategy choice and the setup check (`setupCheckSeconds`, `setupCheckRatio`). Also includes `autoAdvance` and `autoAdvanceSeconds`, and `voiceSampleSeconds` and `voiceWindowSeconds` for the voice strategy. The voice strategy's tuning values are there as well (`voiceMinSpeechSeconds`, `voicePitchDifference`, `voicePitchClarity`, `voicePitchMinHz`, `voicePitchMaxHz`, `voiceMinSampleSeconds`, `voiceMinPitchSeconds`, `voiceMinPitchSpread`), in the "Ses tabanlı yöntem" section of the settings page. The settings page also shows a live level bar for the host and the guest while an input is listening. More settings will be added later, so the structure must make adding one easy. Missing keys fall back to the defaults in `src/settings/settings.ts`, and the file is created from those defaults on first run.
- **Setup draft:** the setup screen keeps the title and questions in the browser's localStorage, so a reload does not lose them. "Temizle" clears it. This is only a convenience in that browser; the podcast folder is the real record.
- **podcasts/<sanitized title>/:** one folder per podcast, created when the session starts, containing one JSON file and the audio file.
  - `podcast.json` holds the setup (title, questions, target times), the actual guest time per question (`guestSeconds`) and `endedAt`, the time the closing screen opened. It is saved on every question change and when the closing screen opens. A save that fails is tried again every 2 seconds until it succeeds, and the session screen shows a warning meanwhile. The file is written through a temporary file so it is never left half written.
  - `audio.webm` is the recording, audio only, with the host on the left channel and the guest on the right. In voice strategy sessions both channels hold the same mixed sound, and `audioChannels` in `podcast.json` says `both` for left and right. MediaRecorder hands over a piece every 3 seconds and each piece is appended to the file, so a crash loses only the last seconds. A piece that fails is tried again until it is saved.
  - The recording covers the whole session, also when no source is giving audio (no microphone, only the test buttons, or a test file that has ended). The browser produces no recording data while nothing is connected, so a source that always plays silence stays connected to the recording.
  - The recording pauses on the closing screen and continues in the same file if the host goes back. Pauses are not in the recording.
  - When the closing screen opens, the recording's duration is written into the file's header, so players show the length and can seek. If the host goes back and ends again, the duration is updated. A retried request after a lost answer does not add it twice. If the server cannot write the duration, it is skipped after 3 tries, so the recording goes on and only the header lacks the duration. A session left without reaching the closing screen (the tab is closed or reloaded) keeps its audio, but has no duration in the header.
  - If the browser cannot record webm, the folder and `podcast.json` are still created and the times are saved, without audio (`audioFile` is `null`). The session screen says so.
  - The top left corner of the session screen shows "Kayıt" only once audio has really been saved to the file. If no audio arrives for 9 seconds while recording, it shows a warning instead.
  - Titles are sanitized for file names (Turkish letters become plain letters, everything else becomes "-"). Duplicate titles get "-2", "-3" and so on, so one podcast never overwrites another.

## Test mode

A recorded two-channel audio file (left is the host, right is the guest) can stand in for the real microphones. It goes through the same processing as a live two-channel device. The session screen also has buttons that simulate the host, the guest or silence. Only one input runs at a time. With the voice strategy, a one-channel file works as well, and the voice samples can also be taken from files. The setup check can also listen to a test file instead of a device. In a test file the host must be on the left channel: the check says so if it is not, and does not swap the channels.

A single microphone, such as the laptop's, can be used with the voice strategy ("Tek cihaz, tek kanal").

## Known risks

- **The microphone hardware is unverified.** The microphones are a wireless kit with one USB receiver. It is not known whether it outputs two separate channels or one mixed signal. This is why the voice strategy is part of v1. Two strategies guarantee there is always a path for any audio setup, but they do not guarantee that each path is accurate on the real hardware. Validation with the real microphone set is the final step of the project.
- **The voice strategy is the weaker one.** Pitch and simple spectral features may struggle with similar voices, overlap or laughter. Expect to tune it. With similar voices, a change of speaker can be noticed a few seconds late. When people take turns every few seconds, the guest time can come out too high.
- **The receiver may process audio before the browser sees it** (noise gate, gain, ducking). This cannot be turned off from the browser.

## Documents

- **Voice Tracking System report** (`VoiceTrackingSystem_Rapor.docx`, Turkish). The current source of truth for the project.
- **Proje Adımları** (`VoiceTrackingSystem_ProjeAdimlari.docx`, Turkish). The detailed project steps with sub-tasks, deliverables and dependencies. It splits the report's six steps into seven. Where the two differ, the report's high-level description still stands, and the difference should be raised with the team.

The task distribution (section 6 of the report) is intentionally empty for now.

## Future work

- Better voice differentiation (more than two speakers).
- A local database.
- Possibly transcription.

These are not part of v1.

## Working with AI agents

Agents working on this project should read [AGENTS.md](AGENTS.md) first.


