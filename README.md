# StoryLab

**Photos and videos in, one story video out.** A phone-first web app (PWA) for making collage videos and
Story-style edits, rendered to MP4 on the device and handed straight to the share sheet.

**Live:** https://storylab.terraseraph.net (open it on your phone, then *Add to Home Screen*).

It's the last step of the ShotDrop → ShotLab → StoryLab workflow, and it works on its own with the camera roll.
The feel it aims for: the grid-collage video makers, the speed of an Instagram Story editor, and Canva's
"pick a layout, it just looks right". The look, icons and layouts are StoryLab's own.

## What it does today

### Actions, by priority

| Tier | Where | Actions |
| --- | --- | --- |
| **Primary** | Always one tap | Add photos & videos · Choose a layout · Play · Export & share |
| **Secondary** | Bottom dock | Add · Layout · Filters · Text · Style · Sound, plus Layers, Undo and Redo at the top |
| **Contextual** | Tap something on the story | Panel: Crop · Filter · Trim · Loop · Sound · Caption · Pop out · Replace · Remove. Floating layer: Adjust · Filter · Into layout · Duplicate · To front. Text: Edit · Adjust · Duplicate · To front · Delete |
| **Tertiary** | Inside the panels | Canvas shape, spacing, corners, border, frame presets, filter strength and adjustments, zoom and position, trim handles, volumes, fades, ducking, story length |

### The stacked menu

The bottom menu is a stack of levels: **Whole story → the thing you selected → a panel**. The level you're in is the
front row. The levels you came from lift behind it as slim frosted strips, each in its own colour, with the tool you
tapped kept lit (so after tapping Layout, the Whole story strip shows Layout lit). Tap a strip to go back to that
level. Strips rise over the bottom of the story instead of pushing it up. Past two strips, older levels fold into a
breadcrumb pill. Colours: amber for the story, blue for panels, pink for layers and text, purple for filters, green
for style, teal for sound. Tools that open another level have a dot.

### Features

| | |
| --- | --- |
| **Start** | Pick up to 16 photos, videos and GIFs (JPEG, PNG, WebP, HEIC, GIF, MP4, MOV, WebM) from your gallery, or from **Files** (the system file picker: Drive, Downloads, other cloud apps), or start with a blank canvas. The Add panel remembers Gallery or Files. |
| **Choose a layout** | Right after import: big swipeable previews made from your media, with the suggested layout first and the one in the middle playing live. The layouts (regular, comic and manga) fit 1–16 items, on any of seven canvas shapes: 9:16, 4:5, 3:4, 1:1, 4:3, 16:9 and 21:9. A chip on the story shows the current layout and reopens the picker. A Style row tries the frame presets (Clean, Comic, Gallery, Soft, Sticker) on every preview at once. Below that, your media as thumbnails: tap one to switch it between *in the layout* and *on top* (floating); the layouts update to match. |
| **Dividers** | Every layout that tiles the story is a tree of cuts, so each divider moves on its own: drag its handle to resize the panels either side, tap it and drag its ends to tilt it, double-tap to straighten. Works in Choose a layout (on the live preview) and in the editor (on the selected panel, or everywhere while Layout is open). |
| **Comic & manga pages** | Slanted-panel layouts for 2–6 items (Slash, Lean, Comic, Manga, Action). Panels are real polygons: the spacing between them stays even along the slant, corners round, borders follow the edges, and taps and the selection ring follow the shape. |
| **Arrange** | Drag inside a panel to reframe it, pinch (or scroll) to zoom, hold a panel and drag it onto another to swap. |
| **Floating layers** | Photos, animated GIFs, videos and colour blocks on top of the layout, like text: drag, pinch to resize, twist to rotate, with opacity. *Pop out* turns a panel into a floating layer, and *Into layout* puts it back. |
| **Layers list** | Everything in the story, top to bottom: tap to select something that's covered, drag to reorder, hide, lock or delete. Panels and the background are listed too. |
| **Colour** | Solid and gradient colour panels, colour blocks, and gradient backgrounds. No media needed. |
| **Adjust like ShotLab** | With Filters, Style or Adjust open, the story is the slider. Slide sideways to change the value, up or down to switch setting, with a haptic tick each step and a firm one at zero. Tap the story to hide the controls. The panel shows one setting at a time with a big thumb slider. |
| **Crop & position** | Per panel: Fill or Fit, zoom 100–600 %, left/right and up/down, rotate 90°, flip, reset. |
| **Filters** | 9 looks (Warm, Cool, Punch, Faded, Vintage, Mono, Noir, Comic, Pop) with strength, plus brightness, contrast, saturation and warmth. For the whole story or one item. Previews use your own media. Text and frames are never filtered. |
| **Text** | Seven fonts (Bold, Poster, Serif, Hand, Round, Typewriter, Mono), seven styles (Plain, Label, Blocks, Outline, Neon, Shadow, Gradient), alignment and ten colours. Drag, pinch, twist; snaps to the centre lines and to level. *Caption* drops a label inside the selected panel. |
| **Animation** | Text and stickers can Pop, Fade, Slide up or Typewriter in (replayed each time the story starts), or keep Wiggling, Pulsing or Bouncing. Rendered into the export. |
| **Stickers** | Emoji, original icons (heart, star, sparkle, burst, bolt, flame, crown, pin, music, sun, moon, arrow…), tags (location, mention, hashtag, song, time) and comic bubbles (speech, thought, shout) with your words. |
| **Style** | Frame presets previewed on your story (Clean, Comic, Gallery, Soft, Sticker), colour or gradient background, spacing, corners, panel border width and colour. |
| **Length** | Auto (the longest clip, up to the Longest story setting: 15 s unless changed in More, remembered on the device) or any length up to it: tap the time next to the scrubber, or set it on the export screen. Shorter clips hold their last frame or loop. |
| **Sound mix** | Mix any clips' sound, each with its own switch and volume, plus a music track (start point, volume, fades, loops under longer stories) and a recorded voiceover with automatic ducking. Level meters show what's playing; every clip with sound has a badge on the story that dances while it's heard (tap it to mute). Videos loop with their sound by default. |
| **Speed** | Per clip, 0.25× to 3×; picture and sound together. |
| **Playback** | Autoplays when you open the editor. Play and the time live in the top bar; tap the time to drop down a timeline with a big scrubber and the story length. A thin Stories-style line along the top of the story shows progress and can be dragged. |
| **Motion** | Springy sheets, toolbars, selection ring, toasts, layout carousel and layer list (Motion for React), respecting the system's reduced-motion setting. |
| **Undo, drafts** | Undo and redo for every edit (each gesture is one step). The story autosaves on the device and survives a reload. |
| **Updates** | The app checks for a new version on open, when you come back to it, and every 30 minutes. When one is ready it shows *New version ready · Reload*; your story is saved, so reloading picks up where you left off. |
| **Photo or video** | A switch in the top bar. Auto makes a photo while everything is still and a video once anything moves or makes sound (a video, GIF, animated text or sticker, music, voiceover). In photo mode the story holds still and the time pill picks the frame the photo is taken from. |
| **More** | Stats for nerds (frame time, fps, dropped frames, heap used / total / max, decoders and decoded pixels against the budget, preview copies, canvas, audio, storage, device), Preview quality (Saver / Balanced / Sharp decode budget) how many preview copies are made at once (1–3), Longest story, and the Playback lab: originals playing live (Auto or
0–6), back off when frames drop, catch-up frames per second, copy size and frame rate, decoder for copies (Auto,
Hardware, Software), and *Test this phone* (how many 1080p videos it decodes at once, and which hardware/software
decoders it has). Only settings you change are remembered on the device. |
| **Export & share** | Video (MP4, H.264 at 30 fps, AAC sound) or a Photo (JPEG or PNG of any moment you pick), at 1080p or 720p, with progress and Cancel. Length sits on one line; quality, exact length, format and sources are under *Advanced*. Tap back (or *Keep editing*) and the export carries on: the Export button shows its % and then *Ready*. Then the share sheet (Instagram, TikTok, Messages…) where supported, and *Save video* everywhere. |

Keyboard on desktop: Ctrl/⌘+Z and Shift+Ctrl/⌘+Z to undo and redo, Space to play, Esc to deselect, arrows to nudge
a layer, Enter to edit text, Delete to remove a layer. The mouse wheel zooms a panel or resizes a layer.

## How it works

- **One renderer.** `src/render.ts` draws a frame of the story onto a canvas. The live preview and the export
  both call it, so the export matches what you saw.
- **Downscale by slot.** A clip is never decoded bigger than the tile it fills (`decodeWidth` in `src/media.ts`).
  In a 3×3 grid on a 1080-wide story, each clip decodes at about 360 px wide, so nine 4K clips cost roughly the same as one.
  The preview goes further and decodes at the on-screen size. Decoders are re-chosen only when a tile needs at
  least 2× more or less detail, so pinching doesn't thrash them.
- **Preview proxies.** After import, each big video gets a small copy (360 px on its short side by default, low
  bitrate, a keyframe a second, the Longest story length from its trim start) made in the background, two at a time
  by default, one at a time while two or more originals play live (`src/proxies.ts`). Previews play the copies.
- **Live originals and catch-up frames.** While a clip waits for its copy, the biggest panels play the original live,
  up to a limit counted in 1080p videos (a 4K clip counts as 4; `src/live.ts`). Auto starts from *Test this phone*
  (or the phone's memory: 8 GB → 3) and backs off one when frames drop, coming back after 10 s smooth. The other
  waiting clips show frames grabbed near the play time, one clip at a time, aimed ahead by how long a grab takes.
  A ring in each waiting panel's corner shows its copy's progress, and a note says "Preparing 4 videos · 3 playing live".
- **Smart export sources.** For each clip the export uses the preview copy if it's at least as sharp as its panel
  needs at the export size (a 3×3 grid at 1080p needs 360 px: exactly the copy), the original if only one or two clips
  need more, and otherwise a copy made at the size the panel needs ("Preparing clips 2 of 4"). So many videos never
  means many full-size decoders. *Originals* on the export screen always reads the full files.
- **Sound windows.** Only the part of a clip's sound the story can reach is decoded, so long clips stay cheap.
  Preview copies already being made are finished first (with progress); ones still waiting are skipped in favour of a
  short export copy covering only the story's length, and preview copies pause until the export is done.
  While exporting, the preview releases its decoders so the export can use them all.
- **A decode budget for previews.** All the clips on screen share a pixel budget per frame (about 1.2 MP in the
  editor, 0.35 MP in Choose a layout and the photo preview), so the more videos, the smaller each one decodes. The
  preview canvas renders at most 2x, and Choose a layout only plays its middle card once a swipe settles. The export
  ignores the budget and decodes every clip at full size.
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
  MenuStack.tsx  the stacked menu (levels, strips, breadcrumb pocket, colours)
  model.ts       project document (items, slot order, layers, sound, style, length)
  layouts.ts     the regular and comic layouts, best-fit picking
  split.ts       panels as a tree of cuts: polygons, insets, dividers, move/tilt
  Dividers.tsx   divider handles (editor and picker)
  render.ts      drawStory(): shared by preview and export (fit, rotate, flip, borders, text)
  looks.ts       filters: presets + adjustments as one WebGL shader
  audio.ts       clip sound + music + voiceover mix (preview and export)
  media.ts       import, HEIC fallback, decode-size rule, VideoStream
  compositor.ts  one downscaled decoder per visible clip, looks applied
  player.ts      live preview loop and audio scheduling
  export.ts      frame-by-frame MP4 encode, share and save
  draft.ts       autosave in IndexedDB (media, music, voice)
  Stage.tsx      canvas gestures, gutter handles, selection ring
  AdjustSurface  the story as a slider (ShotLab-style), and the one-setting panel control
  specs.ts       the settings that surface edits (filters, style)
  LayoutPicker   the Choose-a-layout step
  LayersSheet    the layer list
  AddSheet       what can be added
  Sheets.tsx     layout / trim / text / length / export panels
  Panels.tsx     filters / crop / colour / style / sound panels
  App.tsx        screens and docks
```

## Tested

| Where | Result |
| --- | --- |
| Edge (Chromium), Windows desktop, automated | Import of 2 videos and a photo, auto layout, layout switch, text, playback, export. Output: 1080×1920 H.264, 120 frames, AAC 48 kHz, 4.0 s, in 0.9 s. Pan, long-press swap, trim, undo/redo and draft restore all pass. 9 clips: 1080p export in 1.5 s. |
| Comic strip, automated (Edge) | Video, still and video stacked; Comic frame preset; Comic look on the story and Noir on the middle panel (Fit, rotated, 130 %); caption and title; music and a recorded voiceover. The export (1080×1920, 120 frames, stereo AAC) matches the preview. With the voiceover playing, the music is 12 dB lower and the clip sound 9 dB lower. Photos and videos keep their orientation with filters on. Music and looks survive a reload. |
| v0.3, automated (Edge, local dev) | Import → Choose a layout (suggested first, swipe, use) → resize panels by dragging a gutter → GIF on top, resized by sliding on the story and switched to Opacity by sliding down → colour panel with a gradient → title → Layers list (hide, order) → Warm filter, strength set by sliding on the story → length 10 s → export: 1080×1920, 300 frames, AAC, with the GIF animating. Blank canvas with colour panels, a colour block and text exports and survives a reload. No page errors. |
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
2. **Gestures pass on a real phone**: pinch and twist on layers and panels, gutter dragging, and the adjust surface with haptics.
3. **Comic extras**: speech and thought bubbles with tails, halftone dots, slanted panel layouts.
4. **Stickers and drawing**: emoji, shapes, arrows, freehand brush, all drawn by the shared renderer.
5. **ShotLab `.cube` LUTs** as extra looks.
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
