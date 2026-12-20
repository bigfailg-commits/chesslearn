# ChessLearn

ChessLearn is a browser-based chess learning and practice site. This repository can later be renamed from `racingggame` to `ChessLearn`.

## Features

- Legal chess movement powered by [chess.js](https://github.com/jhlywa/chess.js), including check, checkmate, castling, en passant and promotion.
- Play against a lightweight local search AI or play two-player on the same device.
- Optional 3, 5 and 10 minute clocks.
- Move history, undo, board flip and PGN download.
- Guided replay lines for the Italian Game, Vienna Game and Caro-Kann Defence.
- A mate-in-one starter puzzle.
- A local position review tool with a small minimax practice engine.
- Private friend rooms using PeerJS/WebRTC. One player creates a six-character room code; the other joins it. Both players need an internet connection and must be online at the same time.
- Local practice statistics stored in the browser.

## Run locally

Open `index.html` in a modern browser while connected to the internet. The site imports chess.js and PeerJS from public CDNs. For local development, a simple static server is recommended, but no build step or npm install is required.

## Publish with GitHub Pages

1. Open the repository on GitHub.
2. Go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to **GitHub Actions**.
4. The included workflow deploys the site automatically after pushes to `main`.
5. When the workflow succeeds, open the URL shown in Settings → Pages.

## Current limitations

This is a static beta, not a Chess.com replacement yet. It has no user accounts, password system, global matchmaking, persistent server-side games, moderation tools or global ELO leaderboard. Private friend rooms use the PeerJS public signalling service and a direct WebRTC connection; availability depends on that external service and browser/network support. Local practice stats stay in the current browser.

The built-in AI and analysis are lightweight minimax search for learning and casual play. They are not Stockfish and should not be treated as engine-grade analysis.

## Main files

- `index.html`: page structure.
- `styles.css`: responsive visual design.
- `app.js`: chess rules, board interaction, AI, lessons, puzzles and peer rooms.