# Catnap Quilt leaderboard server

A small Cloudflare Worker with a D1 database. It runs on Cloudflare's free plan.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cryptoconn/catnap-quilt/tree/main/server)

After deploying, put the server's address into `leaderboard.json` in the root of this repository:

    { "api": "https://catnap-leaderboard.YOUR-NAME.workers.dev" }

The web version and the Android app both read that file. While `api` is empty, the game hides the leaderboard.

## How ranking works

- Only the daily quilt counts, and only a player's first finish per day.
- 1000 points, minus 1 per second, 50 per hint and 100 per wrong cat, but never less than 100. Lost and restarted attempts add up.
- Week (Monday to Sunday) and month are the sum of the daily points. Ties go to the faster player.
- The server checks the solution and works out the points itself. It cannot prove that a time is real.

## What is stored

A random player id, a hash of its secret key, a made-up cat name (as word numbers), a coat colour and the daily results. No accounts, no free text and no IP addresses. "Leave and delete my results" in the game removes all of it.

## Notes

- `src/daily.js` holds the daily solutions until the end of 2029.
- Local test: `npm install && npx wrangler dev`
