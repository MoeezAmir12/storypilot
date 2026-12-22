# Walkthrough video spec

The rules both walkthrough agents follow. They need no other skill or agent.

## Output, fixed

- ONE video per run: 1920×1080, 60 fps, 3600 frames, 60.000 s. No vertical or square cutdowns.
- H.264 High, yuv420p, BT.709, CRF about 16, AAC 48 kHz stereo.
- `<slug>-<workflow|dev>-60s.mp4`. A revision in the same folder adds `-v2`, `-v3`; never overwrite one.
- The working folder is `<walkthroughs.root>/<slug>/<workflow|dev>/<yyyy-mm-dd>/`, holding `plan.md`, `source/`,
  `project/`, `out/` and `qa/`. The dashboard finds the finished file in `out/`.

## Audience

Product and QA, watching on a laptop. The video explains a flow: who acts, in what order, which button moves the work on,
where each decision goes, which status results. It is an explainer, not an ad: no hook, no call to action, no claim the
source does not make.

## Source truth

- On-screen text is either a **label**, copied word for word from the source and checked by `verify-labels.cjs`, or
  **framing copy** the agent writes: chapter numbers, "+4 more tasks", "Built · Pending", the end card. Framing copy
  never names a task, role, button, status or screen the source does not.
- Workflow: the source is the task plan map. Dev: the running app (its captured text), then the map.
- Never name a person. Never show real customer data: capture sample data only.

## Structure (3600 frames)

| Part | Frames | Shows |
|---|---|---|
| Intro | 0–239 | The story's title and the scope |
| 8 to 12 chapters | 240–3239, at least 240 each | One task or one group of tasks each, in the story's order |
| Close | 3240–3599 | The scope covered (workflow), or Built · Pending (dev), then a still hold of at least 90 frames |

## Stack

- Remotion with `@remotion/three` and React Three Fiber, in `project/` only. Pin exact versions in the plan. Companies
  above Remotion's free limit need its Company License: say so in the report.
- Three layers, back to front: a WebGL world for depth, slabs and light; HTML panels in a CSS 3D layer driven by the
  same pure camera function; flat titles, captions and callouts on top. Interface text is always HTML, never a texture,
  so it stays sharp at every zoom.
- All copy, labels, colours, timings, camera keys and voice lines live in `src/config.ts`, with the labels also written
  to `config.labels.json` for the check.
- Every frame is a pure function of `useCurrentFrame()`: no timers, no CSS transitions, no unseeded randomness, no
  network at render time. Fonts are local files, loaded before frame 0.

## Frame, type and motion

- Keep everything inside 96 px at the sides and 54 px at the top and bottom.
- Headlines at least 64 px, chapter labels 40, captions 40, chips and callouts 28, interface text 20 on screen once the
  camera has settled. Contrast at least 4.5:1. Text that must be read faces the camera within 20 degrees.
- Captions: two lines of 42 characters at most, never over interface text. Old and new text never overlap.
- Nothing moves linearly. Entrances take about 30 frames, exits about 18, full-frame camera moves at least 48.
- Anything important is readable for at least 90 frames.
- The cursor moves on a curve, and every click presses the button (1 → 0.96 → 1 over 8 frames).
- Colours and type come from the project's own interface when it has one; otherwise a light neutral with one accent.

## Voice and sound

- A local voice (`scripts/tts-kokoro.py`), one file per line, at most 2.5 words per second. Without Kokoro installed,
  make the video with captions and music only, and say so. Never send the script to an outside service without a yes.
- Spell out what the voice would misread (SKU → "S K U"), and list the respellings in the plan.
- Music is original and generated from a seed, 8 to 10 dB under the voice. Never use copyrighted music.
- The finished mix is −16 LUFS ±1.5, with a true peak at or below −1 dBTP.
- Say in the report that the voice is AI-generated.

## Checks on the finished file

- `node <storypilot>/walkthroughs/scripts/qa-video.cjs <mp4> --json qa/qa-video.json`: format, length, loudness, and
  black or frozen stretches.
- `node <storypilot>/walkthroughs/scripts/verify-labels.cjs project/config.labels.json <source…>`: every label.
- A contact sheet, looked at frame by frame:
  `ffmpeg -i <mp4> -vf "fps=1/5,scale=640:-1,tile=4x3" -frames:v 1 qa/contact.png`. Nothing cut off, no overlap, no
  placeholder, every label legible, captions clear of the interface.
- With the sound off, the flow still makes sense.

At most two rounds of fixes after the last check; then deliver, and list what remains. If the same render error comes
back three times, stop and report it.
