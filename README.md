# StoryLab

**Photos and videos in, one story video out.** A phone-first web app (PWA) for making collage videos and
Story-style edits, rendered to MP4 on the device and handed straight to the share sheet.

**Live:** https://terraseraph.github.io/StoryLab/ (open it on your phone, then *Add to Home Screen*).

It's the last step of the ShotDrop → ShotLab → StoryLab workflow, and it works on its own with the camera roll.
The feel it aims for: the grid-collage video makers, the speed of an Instagram Story editor, and Canva's
"pick a layout, it just looks right". The look, icons and layouts are StoryLab's own.

## What it does today

| Step | What you get |
| --- | --- |
| **Add** | Pick up to 9 photos and videos at once (JPEG, PNG, WebP, HEIC, MP4, MOV, WebM). Your selection order is kept. |
| **Auto layout** | The layout is chosen to fit your media: portrait clips go into tall slots, landscape into wide ones. 26 layouts for 1–9 items, including grids, stacks, big top/left, picture-in-picture, reaction, brick and featured centre. |
| **Layout picker** | Each preview is drawn from your own media. Canvas sizes: 9:16, 4:5, 1:1, 16:9. |
| **Arrange** | Drag inside a tile to reframe it, pinch (or scroll on a computer) to zoom, hold and drag one tile onto another to swap. |
| **Crop & position** | Per panel: Fill or Fit, zoom 100–600 %, left/right and up/down sliders, rotate 90°, flip, reset. |
| **Filters** | 9 looks (Warm, Cool, Punch, Faded, Vintage, Mono, Noir, Comic, Pop) with strength, plus brightness, contrast, saturation and warmth. Set one for the whole story, and give any panel its own. Previews use your own media. Text and frames are never filtered. |
| **Per clip** | Crop, filter, trim (filmstrip and handles), loop or hold the last frame, use this clip's sound, add a caption in this panel, replace, remove. |
| **Text** | Four fonts, plain/label/outline styles, eight colours. Drag to move, pinch to scale, twist to rotate. It snaps to the centre lines and to level. *Caption* drops a label inside the selected panel; new titles step down the canvas instead of piling up. |
| **Style** | Frame presets (Clean, Comic, Gallery, Soft, Sticker), background colour, spacing, corner radius, panel border width and colour, and story length for photo-only stories. |
| **Sound** | Any clip's sound with volume. A music track (MP3, M4A, WAV and so on) with start point, volume, and fade in/out; it loops under longer stories. A voiceover recorded over the story, with volume and automatic ducking of the other sound while you talk. |
| **Undo** | Undo and redo for every edit; each gesture is one step. |
| **Drafts** | The story autosaves on the device (IndexedDB) and survives a reload or app switch. |
| **Export** | MP4, H.264 at 30 fps, AAC sound, 1080p or 720p, with progress and Cancel. |
| **Share** | The system share sheet (Instagram, TikTok, Messages, Photos…) where the browser can share files; *Save video* everywhere. |

Keyboard on desktop: Ctrl/⌘+Z and Shift+Ctrl/⌘+Z to undo and redo, Space to play, arrows to nudge text, Enter to edit it,
Delete to remove it.

## How it works

- **One renderer.** `src/render.ts` draws a frame of the story onto a canvas. The live preview and the export
  both call it, so the export matches what you saw.
- **Downscale by slot.** A clip is never decoded bigger than the tile it fills (`decodeWidth` in `src/media.ts`).
  In a 3×3 grid on a 1080-wide story, each clip decodes at about 360 px wide, so nine 4K clips cost roughly the same as one.
  The preview goes further and decodes at the on-screen size. Decoders are re-chosen only when a tile needs at
  least 2× more or less detail, so pinching doesn't thrash them.
- **Decode and encode** use [Mediabunny](https://mediabunny.dev) on top of WebCodecs (hardware-accelerated on phones).
  Each clip is one sequential frame stream (`VideoStream`): playing forward steps the decoder, and seeking restarts it.
- **Filters are one WebGL shader** (`src/looks.ts`), applied per panel to the already-downscaled frame before it is
  drawn. So they cost little, look the same on iPhone (where Canvas `filter` isn't reliable), and never touch the text.
- **Sound is one Web Audio graph** (`src/audio.ts`): the clip sound, music and voiceover, with fades and ducking as gain
  curves. The preview plays it live on an `AudioContext`, and the export renders the same graph on an `OfflineAudioContext`,
  so what you hear is what you get.
- **WebAssembly fills the gaps,** loaded only on devices that need it:
  - **AAC audio**, via `@mediabunny/aac-encoder` (FFmpeg's encoder as WASM), on browsers whose WebCodecs can't encode AAC (Safari, Firefox).
  - **HEIC photos**, via `libheif-js`, on browsers that can't decode HEIC natively. Safari decodes them itself.
- **PWA**: installable, and works offline after the first visit (the service worker caches the app and the WASM).
  Everything runs on the device; nothing is uploaded.

```
src/
  model.ts       project document (items, slot order, texts, sound, style)
  layouts.ts     the 26 layouts and best-fit picking
  render.ts      drawStory(): shared by preview and export (fit, rotate, flip, borders, text)
  looks.ts       filters: presets + adjustments as one WebGL shader
  audio.ts       clip sound + music + voiceover mix (preview and export)
  media.ts       import, HEIC fallback, decode-size rule, VideoStream
  compositor.ts  one downscaled decoder per visible clip, looks applied
  player.ts      live preview loop and audio scheduling
  export.ts      frame-by-frame MP4 encode, share and save
  draft.ts       autosave in IndexedDB (media, music, voice)
  Stage.tsx      canvas gestures
  Sheets.tsx     layout / trim / text / export panels
  Panels.tsx     filters / crop / style / sound panels
  App.tsx        screens and docks
```

## Tested

| Where | Result |
| --- | --- |
| Edge (Chromium), Windows desktop, automated | Import of 2 videos and a photo, auto layout, layout switch, text, playback, export. Output: 1080×1920 H.264, 120 frames, AAC 48 kHz, 4.0 s, in 0.9 s. Pan, long-press swap, trim, undo/redo and draft restore all pass. 9 clips: 1080p export in 1.5 s. |
| Comic strip, automated (Edge) | Video, still and video stacked; Comic frame preset; Comic look on the story and Noir on the middle panel (Fit, rotated, 130 %); caption and title; music and a recorded voiceover. The export (1080×1920, 120 frames, stereo AAC) matches the preview. With the voiceover playing, the music is 12 dB lower and the clip sound 9 dB lower. Photos and videos keep their orientation with filters on. Music and looks survive a reload. |
| Android Chrome, real phone | Next: see the device checklist |
| iPhone Safari and installed PWA | Next: see the device checklist |

### Device checklist (run on one Android and one iPhone)

1. Pick 3 camera-roll videos (one iPhone HEVC HDR clip, one landscape, one portrait) and one HEIC photo. All four open.
2. Play the preview. It is smooth, with sound from the first clip.
3. Export at 1080p. It completes; note the time. Cancel part-way through also works.
4. Share to Instagram Stories and to Messages. Both accept the file, and the sound is in sync.
5. Save video. The file lands in Photos (iOS) or Downloads (Android) and plays.
6. Swipe the app away and reopen it. *Continue your story* brings the draft back.
7. Nine clips at 1080p: the export completes without the tab reloading.

A device that fails step 1 for HEVC shows the codec name in the error message. That device then needs a WASM
HEVC decoder, which is the next WASM module to add.

## Next, in order

1. **Real-device pass** using the checklist above. Fix what it finds.
2. **Comic extras**: speech and thought bubbles with tails, halftone dots, slanted panel layouts.
3. **Stickers and drawing**: emoji, shapes, arrows, freehand brush, all drawn by the shared renderer.
4. **ShotLab `.cube` LUTs** as extra looks.
5. **Free layers**: lift a tile out of the grid and place, scale and rotate it anywhere; layer list with lock and hide.
6. **Templates**: polaroid, scrapbook and before/after splits, with borders and blurred backgrounds.
7. **Render in a worker** (OffscreenCanvas) so the UI stays responsive during long exports.
8. **ShotLab handoff**: send selected ShotLab exports straight into a new story.
9. **Timeline**: clip offsets, sequencing, transitions and keyframes, built on the same project document.

## Develop

```bash
npm install
npm run dev        # http://localhost:5173, also on your LAN (--host)
npm run build      # typecheck + production build in dist/
npm run icons      # regenerate PWA icons from public/icon.svg
```

WebCodecs needs a secure context: use `localhost`, or HTTPS on a phone (the GitHub Pages deploy, or a tunnel).
Every push to `main` deploys to GitHub Pages through `.github/workflows/deploy.yml`.

## Licences

StoryLab is MIT. Bundled: Mediabunny (MPL-2.0), @mediabunny/aac-encoder (MPL-2.0; contains FFmpeg, LGPL),
libheif-js (LGPL-3.0), React (MIT), idb-keyval (Apache-2.0).
