# Prove It

**you know it? prove it.**

A survival quiz game master that lives on a [Fly.io Sprite](https://sprites.dev). You run a dark hallway of doors, one question per door. Answer right and the door opens and you speed up. Answer wrong or too slow and it slams shut. Clear every door on a floor and the elevator takes you up to a harder one. 500 players start. One wrong answer and you're out.

Built for [Fly.io Hacksgiving 2026](https://fly.io/hacksgiving/).

## Three arenas, one engine

- **Fandom.** Pick an anime, movie, show or book (or type any title) and prove you really know it, at casual, fan or real-one difficulty.
- **Study.** Upload a PDF or paste your notes, pick a chapter range, and survive it. Headings like "Chapter 2" become the ranges.
- **Articles.** Paste a link and prove you actually read it. Writers can drop a badge at the end of a post to reward true readers.

## Why it's an agent, not a quiz

The game master lives on its own always-on computer and remembers you:

- **It remembers what killed you.** Replays come back harder on the topics you missed, and the final round throws every miss back at you with half the time and one life.
- **It sets the pace.** Every question gets its own clock, 3 to 12 seconds, based on difficulty and your history, so you never settle into a rhythm.
- **It runs the chaos.** Random surges (double points, half the time), blackouts (the question shows for one second) and glitches (the darkness freezes for a free question).
- **It keeps your record.** Your files, weak spots, win streak and rank (Contestant, Survivor, Veteran, Watcher, Game Master) live on the Sprite's disk, so dying knocks you back down.
- **Game Day.** The same set of questions for everyone, once a day, so players can compare how far they got.

## How it uses Sprites

- Runs as a Sprite service that starts on boot, restarts on crash and wakes on HTTP requests (`scripts/sprite-setup.sh`).
- Questions are written by an LLM through the **Sprites OpenRouter connector** (an Ollama Cloud connector works too). The gateway attaches the key, so no API key lives on the Sprite.
- Player records, uploaded notes and the death log persist on the Sprite's filesystem.
- A built-in question bank keeps the game moving if the model is slow.

## Look and scenes

Editorial thriller: paper, ink and one red. Instrument Serif and JetBrains Mono, served from the app itself. The only character is the player silhouette.

- **The Corridor**: one black door. The red gap at its edge is the clock and closes as time runs out. Right answer: the door swings open and you walk through to the next one. Wrong or slow: it slams and the hallway goes black.
- **Thin Ice**: eight pairs of panes into the distance. Left is true, right is false. A wrong step cracks the pane in red.
- **Tug of War**: one rope, you against a ghost of a past player drawn as a dashed outline.
- **Lights Out**: the same hallway with the lights cut. One pool of light that shrinks with the clock.
- **The elevator** between floors: doors shut, the shaft rushes past, the floor number rolls up.

Doors come in three kinds: four choices, true or false, and typed doors where you type the answer into a chat-style box (case, spacing and one slip are forgiven). Higher tiers and higher floors get more typed doors.

Motion and sound: a red fuse down the screen edge, tunnel vision in the last 2 seconds, a screen kick and afterimage on fast answers, a drone that rises, a heartbeat, an uneven tick, a split second of silence before the result.

The lobby shows the game master's log: what the agent just read, built and threw away (`/api/log`).

## LLM path (Sprites OpenRouter connector)

The game talks to the model only through a Sprites connector gateway URL. The live Sprite uses the **Sprites OpenRouter connector** (`LLM_PROVIDER=sprites-openrouter` plus `SPRITES_CONNECTION_ID`) with a chain of free models (`baidu/ernie-5.5-flash-preview:free`, `nvidia/nemotron-3.5-lightning:free`, `google/gemma-4-31b-it:free`, `openrouter/free`), a short timeout per model and fallback on 429. Batches are prefetched and cached on disk because free models are rate limited. `sprites-ollama` works the same way. No provider key lives in the code or the repo. For testing while the connector account has no credits, `GROQ_KEY_FILE` can point at a key file outside the repo; remove that env var to turn the test fallback off.

## Run it

On a Sprite, from the repo folder:

```bash
LLM_PROVIDER=sprites-openrouter SPRITES_CONNECTION_ID=conn_xxx ./scripts/sprite-setup.sh
```

Locally:

```bash
npm start            # uses OLLAMA_API_KEY, OPENROUTER_API_KEY, or a mock model
```

Node 20+. No other dependencies to run the server.

## Coming next

- YouTube arena: paste a video link and prove you watched it.
- Ghost races against real past runs in Tug of War.

## Credits

Built by [@miretti47](https://x.com/miretti47) for Fly.io Hacksgiving. MIT license.
