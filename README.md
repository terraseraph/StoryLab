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
| **Arrange** | Drag inside a tile to reframe it, pinch to zoom, hold and drag one tile onto another to swap. |
| **Per clip** | Trim (filmstrip and handles), loop or hold the last frame, use this clip's sound, refit, replace, remove. |
| **Text** | Four fonts, plain/label/outline styles, eight colours. Drag to move, pinch to scale, twist to rotate. It snaps to the centre lines and to level. |
| **Style** | Background colour (presets or any colour), spacing between tiles, corner radius, and story length for photo-only stories. |
| **Sound** | Pick which clip's sound plays, or none. |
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
- **WebAssembly fills the gaps,** loaded only on devices that need it:
  - **AAC audio**, via `@mediabunny/aac-encoder` (FFmpeg's encoder as WASM), on browsers whose WebCodecs can't encode AAC (Safari, Firefox).
  - **HEIC photos**, via `libheif-js`, on browsers that can't decode HEIC natively. Safari decodes them itself.
- **PWA**: installable, and works offline after the first visit (the service worker caches the app and the WASM).
  Everything runs on the device; nothing is uploaded.

```
src/
  model.ts       project document (items, slot order, texts, sound, style)
  layouts.ts     the 26 layouts and best-fit picking
  render.ts      drawStory(): shared by preview and export
  media.ts       import, HEIC fallback, decode-size rule, VideoStream
  compositor.ts  one downscaled decoder per visible clip
  player.ts      live preview loop and sound sync
  export.ts      frame-by-frame MP4 encode, share and save
  draft.ts       autosave in IndexedDB
  Stage.tsx      canvas gestures
  Sheets.tsx     layout / style / sound / trim / text / export panels
  App.tsx        screens and docks
```

## Tested

| Where | Result |
| --- | --- |
| Edge (Chromium), Windows desktop, automated | Import of 2 videos and a photo, auto layout, layout switch, text, playback, export. Output: 1080×1920 H.264, 120 frames, AAC 48 kHz, 4.0 s, in 0.9 s. Pan, long-press swap, trim, undo/redo and draft restore all pass. 9 clips: 1080p export in 1.5 s. |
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
2. **Looks**: a whole-story colour grade and per-clip looks, written as WebGL shaders so they work the same in
   Safari (Canvas `filter` isn't reliable there). Import ShotLab `.cube` LUTs.
3. **Stickers and drawing**: emoji, shapes, arrows, freehand brush, all drawn by the shared renderer.
4. **Music and voiceover**: a local audio file or a recording, mixed with the clip sound, plus fades.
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
