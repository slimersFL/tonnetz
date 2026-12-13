# Tonnetz

A playable [Tonnetz](https://en.wikipedia.org/wiki/Tonnetz) grid. Tap a point for a note, an edge for an interval, or a triangle for a chord. It works with a mouse, with many fingers on a touchscreen, and from the computer keyboard, and it keeps working offline once you've visited it.

**Live site:** `https://<your-username>.github.io/<repo-name>/` (replace with your own link once it's published; see [Deploying](#deploying-to-github-pages)).

## How to play

### The grid

- Moving **right** goes up a perfect fifth (C → G → D …).
- Moving **up-right** goes up a major third (C → E).
- Moving **up-left** goes down a minor third (C → A).
- Every **upward triangle** is a **major** chord (warm tint), and every **downward triangle** is a **minor** chord (cool tint). The chord's name is shown faintly in the middle.

### What you can press

| Where | What sounds |
|---|---|
| A **point** (circle) | That one note |
| An **edge** (line between two points) | Those two notes |
| The middle of a **triangle** | Its three-note chord |

Notes sound while held and stop when released. Neighbouring chords share notes at the same pitch, so moving between them sounds smooth. To move everything up or down, use **Settings → Octave**.

### Play modes (second menu)

| Mode | What it does |
|---|---|
| **Together** | All notes at once. Drag to glide from one zone to another. |
| **Strum** | Press, then drag. Each short drag (about 20 px) adds the next note. Drag **down or right** to go low → high, **up or left** to go high → low. |
| **Flam** | The notes come quickly one after another, low → high. Set the gap (10–150 ms) in Settings. |
| **Arpeggiate** | Cycles through the notes until you let go. Tempo, pattern (Up, Down, Up-Down, Random), rate and octave span are in Settings. Arpeggios on several triangles stay in time with each other. |

Single points always just play their note.

### Desktop vs touch

The site picks a mode for your device, and you can switch it with the **pointer / hand** toggle in the top bar.

- **Desktop**: one cursor. Hovering highlights what you'd play. Keyboard playing is on.
- **Touch**: any number of fingers at once, with bigger targets.

### Computer keyboard (desktop mode)

Every letter key plays a **whole chord**: the triangle marked with its key cap. Each keyboard row is a row of triangles, alternating major and minor, so neighbouring keys are chords that share two notes:

```
Q W E R T Y U I O P
A S D F G H J K L ;
Z X C V B N M , . /
```

- To start with, **D** = F, **F** = Am, **G** = C, **H** = Em and **J** = G.
- Hold several keys to stack chords.
- The keys use the current play mode: Flam and Arpeggiate work as usual, and Strum plays a quick strum (there's no drag).
- The **arrow keys** move the patch around the grid. Left and right move by a fifth, so every key keeps its major or minor quality.

### Recording

Press **●** to start recording and press it again to stop. Press **▶** to play the take back. It plays through whichever instrument and settings are selected *now*, so you can record on piano and replay on synth. You can play along while it replays. The last take is saved in your browser.

### Settings (⚙)

Synth sound (preset, wave, attack/decay/sustain/release, filter, unison), Flam gap, arpeggio options, octave, cell size, chord names, sharps or flats, volume, reverb and light/dark theme. Everything is remembered in your browser. **Reset to defaults** is at the bottom.

## Running it on your computer

The site is plain HTML, CSS and JavaScript with no build step, but it must be served by a web server. Double-clicking `index.html` won't work, because browsers block JavaScript modules loaded from local files.

From this folder:

```
python -m http.server
```

Then open <http://localhost:8000>. (On some systems it's `python3`. Any static file server works.)

You can also **install it as an app**. In Chrome or Edge, choose *Install* from the address bar or menu. On a phone, use *Add to Home Screen*. Once installed, it opens in its own window and works offline.

## Deploying to GitHub Pages

1. Create a **public** repository on GitHub (Pages is free for public repos), e.g. `tonnetz`.
2. Put these files at the **top level** of the repository. `index.html` must be in the root, next to `css/`, `js/`, `vendor/`, `icons/` and the empty `.nojekyll` file.
3. Commit and push to the `main` branch.
4. In the repository on GitHub, go to **Settings → Pages**. Under **Build and deployment → Source**, choose **Deploy from a branch**, then pick **`main`** and **`/ (root)`** and click **Save**.
5. After a minute or so the site is live at `https://<your-username>.github.io/<repo-name>/`. Every push to `main` republishes it. If it doesn't update, check the repository's **Actions** tab for the deployment run.

Things that matter on GitHub Pages:

- **Keep paths relative.** The site lives under `/<repo-name>/`, not `/`, so links are written as `js/main.js`, never `/js/main.js`.
- **HTTPS is required** for browser audio and offline mode. GitHub Pages provides it automatically.
- **`.nojekyll`** tells GitHub to serve the files exactly as they are.
- **After changing any file, bump `CACHE_VERSION` in `sw.js`** (e.g. `tonnetz-v1` → `tonnetz-v2`). Otherwise visitors who already have the offline copy keep seeing the old version.

## Project structure

```
index.html            page layout, top bar, settings drawer
manifest.webmanifest  app name and icons (installable app)
sw.js                 offline cache (bump CACHE_VERSION when you publish changes)
.nojekyll             serve files as-is on GitHub Pages
css/style.css         layout and light/dark themes
vendor/tone.js        Tone.js 15.1.22 (pinned copy, MIT licence)
icons/                app icons
js/
  main.js             wires everything together
  state.js            settings, defaults, saving in the browser
  tonnetz.js          grid maths: pitch classes, triangles, chord names
  hittest.js          which point / edge / triangle is under a finger or cursor
  voicing.js          note names -> actual pitches around the centre octave
  render.js           draws the grid and highlights
  recorder.js         record & replay
  audio/engine.js     audio chain, held-note bookkeeping
  audio/instruments.js  synth, piano and guitar
  modes/              together, strum, flam, arpeggiate
  input/pointer.js    mouse and touch
  input/keyboard.js   computer keyboard
  ui/                 top bar and settings drawer
tests/                automated tests for the logic (optional)
package.json          only used to run the tests
```

### Tests (optional)

With [Node.js](https://nodejs.org/) 18 or later installed:

```
npm test
```

This checks the grid maths, hit detection, voicing, play-mode timing, settings storage, recording and the offline file list. It doesn't install anything and isn't needed to run or publish the site.

## Credits

Sound by [Tone.js](https://tonejs.github.io/) (MIT licence). All instruments are synthesized, and no audio samples are used. See [CREDITS.md](CREDITS.md).
