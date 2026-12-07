# StoryLab

**Compose a story from photos, videos and graphics, then share it as one video.**

StoryLab is a standalone, phone-first PWA for the final step of the media workflow. Capture with ShotDrop, develop photos in ShotLab, and bring the finished media into StoryLab to assemble share-ready Stories, reels, recaps, and before-and-afters. Camera-roll import works on its own. A later handoff can make sending selected exports from ShotLab a single action.

## The editor

1. **Add media.** Select photos and videos together from the device, paste or drop files on desktop, or add another item at any time. One item fills the canvas. A batch opens in a suggested layout based on count and orientation, with the user's selection order preserved.
2. **Arrange.** Start in a 9:16 Story canvas and swipe through live layout previews made from your own media. Drag to swap slots, pinch to reframe, or lift any item out of its slot to position it freely. A layout change keeps independent overlays, clip edits, and source media intact. Undo restores the prior arrangement.
3. **Style.** Tap an item for its controls. Apply an individual look or a whole-story grade, add typography, stickers, drawing, or music, and reorder everything from a layer drawer.
4. **Share.** Play the entire story in a clean preview, choose the output quality, and render one MP4 on-device. Open the system share sheet where file sharing is supported and offer Save video everywhere the export works. A photo-only composition also renders as a video.

### Full-screen, gesture-first controls

- Use an edge-to-edge canvas with dimmed controls near the edges, away from device and export safe areas. Keep Add, Layers, Undo, Preview, and Export within reach. Use original StoryLab iconography, spacing, and panels that fit the ShotLab family. Only the composition appears in export.
- Tap visible content to select its topmost unlocked layer. Drag to move a free layer or swap two slots in layout mode. Pinch to scale and twist to rotate. In Crop mode, those gestures reframe the media inside its mask. Snap to edges, centre lines, and other objects with temporary guides. Use explicit move, scale, and rotate controls as accessible alternatives.
- Reuse ShotLab's documented adjustment gestures. In Looks or Adjust mode, slide sideways to change the active value, slide vertically to switch settings, and show only the active setting. Tap empty canvas or use Preview to hide controls. Hold the compare control to see the unfiltered version. Mode boundaries keep adjustment swipes from moving layers.
- Tap a video for trim, cover frame, crop, fit, volume, mute, and end behaviour. Tap a photo for crop, fit, looks, and replacement. Both support the same geometry, masks, filters, and stack commands. Use a layer list to select buried objects, rename, duplicate, lock, hide, delete, and move forward or backward. Group layers for common transforms in the expanded editor.
- Provide large touch targets and safe-area insets, plus keyboard selection, arrow-key nudging, accessible tool names, and a reduced-motion preview option.

## Layouts and composition

| Area | Planned tools |
| --- | --- |
| Canvas formats | 9:16 Story, 4:5 portrait, 3:4 portrait, 1:1 square, 16:9 landscape, and a custom ratio in the expanded editor |
| Auto layout | Full bleed, two/three/four stacked, two side by side, three columns, 2×2, 2×3, 3×2, 3×3, and featured-centre grids |
| Featured templates | Large top with two or three below, large left or right with smaller panes, picture-in-picture and reaction overlays, before/after splits, polaroid frames, and scrapbook arrangements |
| Template editing | Live previews, slot swap, cover/contain, individual crop offsets, corner radius, adjustable margins and gaps, borders, solid/gradient/image/blurred backgrounds |
| Freeform | Move, resize, rotate, flip, crop each edge, duplicate, overlap, set opacity, and reorder any photo or video; switch between slots and free layers on the same canvas |
| Looks | Media-only grade across the canvas, an optional effect over the complete composition, and per-layer looks with intensity. Include basic light and colour controls and investigate importing compatible ShotLab .cube exports |
| Story elements | Editable text styles, colour, alignment and backgrounds; shapes, arrows, emoji, stickers, GIFs, cutouts, imported transparent graphics, freehand brushes and eraser |
| Sharing elements | Date, time and manually supplied location labels, captions, @mentions, hashtags, link cards and QR overlays; visual poll, question and countdown cards for composing prompts |
| Audio | Use one clip's sound or mute for the first release. Expand to local music and voiceover, per-clip mix, music in-point, fades, and simple ducking |
| Finish | Rendered cover frame, optional JPEG/PNG still, and later transparent WebM when the selected browser and codec support it |

Elements such as links, mentions, polls, and countdowns render as graphics in the video. Add live actions in the destination app if it supports them. Animated stickers, captions, text, and simple entrance effects should render into the exported video. Use bundled original or appropriately licensed assets and user-supplied audio.

## Playback and export

- All media starts together by default. Photos and static elements stay visible throughout. The default duration follows the longest trimmed video, with a short starting duration for stills-only projects. Offer shortest-clip and custom duration, and per-clip freeze, loop, or clear when a short clip ends. Preserve the user's chosen audio source and handle its end independently from the picture.
- Keep clip trims in the selected clip's panel, with start/end handles and a shared play/pause and scrub control for review. Reserve the advanced timeline for sequencing, clip offsets, split edits, and keyframes in a later release.
- Target 1080×1920 at 30 fps for 9:16 with H.264 MP4 and AAC when audio is enabled. Provide a 720p option and use the selected aspect ratio for other outputs. Show progress, allow cancellation, and retain the draft when a render fails. Support share-sheet delivery after rendering and retain a download fallback.
- Start with JPEG, PNG, WebP, and common H.264 MP4/MOV inputs. Test HEIC, HEVC MOV, WebM, animated GIF, portrait rotation metadata, variable frame rates, HDR-to-SDR, and mixed audio tracks on target devices before advertising support. Show actionable feedback for media the device cannot decode.

## Engineering plan

- **Project document.** Version a local document with canvas settings, a media bin, ordered layers, template slot assignments, per-layer transforms and effects, source trim, end behaviour, and project audio. Keep original assets separate from edits. Use stable IDs for replacement and ordering, and reserved time fields for later offsets. Persist local drafts and media blobs with IndexedDB or OPFS where suitable. Recover missing media by relinking.
- **Rendering.** Start with a shared composition model and rendering functions for preview and export. Use Canvas for clipping, transforms, text and layer ordering. Prototype GPU-backed filters as needed. Advance video frames and audio from one project clock, and render export frames at explicit timestamps. Keep preview and output aligned on crop, masks, colours, fonts, boundaries, and layer order.
- **Encoding.** Prototype WebCodecs and Mediabunny for local decode, encoding and MP4 assembly. Probe supported codec configurations before export. Move rendering and encoding off the UI thread where supported. Evaluate targeted WASM decoders or encoders for gaps that matter on real devices. Keep those modules lazy-loaded and bound frame queues and memory use so multiple phone clips can render reliably.
- **PWA.** Static HTTPS deployment, installable shell, offline reopening after initial caching, and local media processing. Verify browser and installed-PWA behaviour separately on Android Chrome and iPhone Safari, then desktop. Preserve original files on import and export.
- **Pipeline handoff.** Use ordinary file exports first. Later support opening selected ShotLab renders using file sharing or a deliberate integration. Keep capture, development, and composition independently usable.

## Delivery milestones

| Milestone | Exit criteria |
| --- | --- |
| Export prototype | Render three overlapping portrait/landscape phone clips and a still into one local 1080p MP4 with a clean composite and audible, synced selected audio on the target Android and iPhone browsers. Record output time, peak memory, supported inputs, and share/download behaviour |
| First usable editor | Mixed import, auto layouts, freeform, layer ordering, per-video trim and audio selection, project and layer looks, text, stickers, undo/redo, draft recovery, and share-ready MP4. Test a three-clip camera-roll-to-share workflow against a 30-second target on reference devices |
| Full story toolkit | Expand templates to nine media slots subject to device validation, add the remaining layout treatments, overlay tools and animation, local music/voiceover, captions, accessibility polish, and upstream handoff |
| Advanced timing | Add timeline sequencing, start offsets, keyframes, and transitions on top of the same project document and renderer |

Verify with mixed media, overlapping layers, differing clip lengths, silent videos, replacement and layout undo, interruption during export, app reopen, and photo-only video. Check exported playback and audio sync outside the editor, including the OS share sheet and target social apps. Record which mobile inputs or output options still need a fallback.

## References

- [ShotLab](https://github.com/terraseraph/ShotLab) documents the mobile gesture model and upstream photo workflow.
- [WebCodecs](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API) and [Mediabunny media writing](https://mediabunny.dev/guide/writing-media-files) describe the browser export building blocks.
