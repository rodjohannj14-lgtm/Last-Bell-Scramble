# Last Bell Scramble

A single-screen school platformer for one or two players, written in plain JavaScript and drawn on an HTML5 canvas. Survive six school periods, then defend your thesis against the school dean.

## The story

It is the last day of the semester. Caryl, Rod, Amber and Louie have made a promise: nobody graduates alone. Between them and the exit are vanishing homework, a blacked-out chem lab, a cafeteria food fight, a yearbook hunt under the dean's lamps and a flooded hallway at the last bell.

## Features

- **Six periods plus a boss:** Homework Hunt, Chem Lab, Cafeteria Chaos, Yearbook Sneak, Last Bell and Thesis Madness.
- **Four students, four powers:** Caryl freezes the clock, Rod reveals every item, Amber slips past lamps and dogs, Louie dashes on his skateboard.
- **One or two players** on the same keyboard, sharing hearts in co-op.
- **Modes:** Story Mode, Two-Player Mode, Level Select, Two-Player Boss and a Daily Challenge with a twist.
- **Normal and Difficult** settings, including a two-phase boss fight.
- **Random platform layouts** every period, always checked so every platform can be reached.
- **16 stickers** to earn and **outfits** to unlock.
- **Accessibility options:** high contrast, reduced motion, colour letters, relaxed timers, adjustable game speed and screen reader announcements.
- **No image or audio files:** every sprite is drawn in code and all music and sound effects are synthesised with the Web Audio API.

## How to run

No install or build step is needed.

1. Download or clone this repository.
2. Open `index.html` in a modern browser (Chrome, Edge, Firefox or Safari).

If your browser blocks anything when opening the file directly, serve the folder instead:

```bash
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## Controls

These are the defaults. You can change them in **Options → Controls**.

| Action | Player 1 / Story | Player 2 |
| --- | --- | --- |
| Run | `A` `D` (or arrow keys in Story) | `←` `→` |
| Jump (hold for higher) | `W` or `Space` | `↑` |
| Drop through a platform | `S` | `↓` |
| Use power | `Q` or `Left Shift` | `/` or `Right Shift` |
| Throw at the boss | `E` | `Enter` or `.` |
| Answer a quiz | `1`–`4` or tap | `1`–`4` or tap |
| Pause | `P` or `Esc` | |
| Full screen | `F` | |
| Music / sound effects | `N` / `M` | |

## How the game saves data (CRUD)

The game stores everything in the browser's `localStorage`, so it demonstrates all four CRUD operations:

| Operation | Where in the game | Example in `game.js` |
| --- | --- | --- |
| **Create** | Save a new high score, earn a sticker, auto-save a Story day | `list.push(entry); saveScores();` |
| **Read** | High Scores board, Sticker Book, Continue button | `JSON.parse(localStorage.getItem('lbs-scores') \|\| '{}')` |
| **Update** | Rename a score, remap a key, improve a best grade | `en.name = v; saveScores();` |
| **Delete** | Options → Manage data: delete a score or reset progress | `SCORES[m].splice(i, 1); saveScores();` |

## Project structure

```
last-bell-scramble/
├── index.html   # page, canvas, and the How to Play, Options and name-entry pop-ups
├── game.js      # all game logic, drawing, audio and saving (~3,000 lines)
└── README.md
```

## Built with

- JavaScript (no frameworks or libraries)
- HTML5 Canvas 2D API
- Web Audio API
- `localStorage`
- Google Fonts: Bagel Fat One and Patrick Hand
