# Launch video

The landing-page video (`frontend/public/launch/runwrapped-launch.mp4`) is real
app footage, recorded from the production build in mock mode.

`record.js` drives Edge with Playwright frame by frame: a fake clock runs the
page's JS (three.js, GSAP) and CSS animations are stepped by hand, 1/30 s per
screenshot. So the output is a smooth 30 fps even on a slow laptop. The mock
runner is renamed to "Alex" for the public video.

## Re-record

```sh
cd frontend && npm run build && npx vite preview --port 5175
# in a folder with playwright-core and ffmpeg-static installed:
node record.js <outDir>            # all clips: titles outro hub race board month
node record.js <outDir> board      # just one
```

Each clip is a folder of `f00000.jpg…` frames at 30 fps. The cut used:

| clip   | frames          | speed |
|--------|-----------------|-------|
| titles | all (9.6 s)     | 1×    |
| hub    | 0–61            | 1×    |
| race   | 0–119, 120–665, 666–755 | 1×, 1.45×, 1× |
| board  | all             | 1×    |
| month  | all             | 1×    |
| outro  | all (5 s)       | 1×    |

Crossfades: titles→hub 0.35 s, month→outro 0.4 s; hard cuts otherwise.
Soundtrack: `frontend/public/run-wrapped-song.mp3` (the site's own track),
faded out over the last 2 s. Web file: 1280×720, x264 CRF 27, AAC 128k,
`+faststart`.
