# Catnap Quilt

A cat logic puzzle: put exactly one cat in every row, column and patch of the quilt, and no two cats may touch, not even diagonally.

Play: https://cryptoconn.github.io/catnap-quilt/

- 500 levels from 5×5 to 10×10, a daily quilt and freshly generated quick quilts
- English and German
- Optional leaderboard for the daily quilt: day, week and month (see `server/`)
- Works offline after the first visit (service worker), progress is stored in the browser

`index.html` is the whole game in one file. `sw.js` caches it for offline play.
