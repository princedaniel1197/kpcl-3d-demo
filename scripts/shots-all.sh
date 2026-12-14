#!/bin/sh
# The full set of stills for a review pass: every chapter, the four theft scenarios on screen (s=1, 4, 5, 6;
# s=2 and s=3 are hidden, outside the base scope), the Close card, and every Build stop.
#   sh scripts/shots-all.sh <outDir>        (serve the build on 5190 first; BASE=... to point elsewhere)
D="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$1"; mkdir -p "$OUT"
node "$D/scripts/shots.cjs" "$OUT" \
  01-mine-a="c=1&t=3" 01-mine-b="c=1&t=14" 02-pit-a="c=2&t=4" 02-pit-b="c=2&t=14" 03-haul-a="c=3&t=6" 03-haul-b="c=3&t=15" \
  04-crusher-a="c=4&t=6" 04-crusher-b="c=4&t=13.5" 04-crusher-c="c=4&t=22.5" \
  05-theft-s1-today="c=5&s=1&m=today&t=8" 05-theft-s1="c=5&s=1&m=system&t=14" 05-theft-s4="c=5&s=4&m=system&t=8" 05-theft-s5="c=5&s=5&m=system&t=8" \
  05-theft-s6-today="c=5&s=6&m=today&t=10" 05-theft-s6-a="c=5&s=6&m=system&t=15" 05-theft-s6-b="c=5&s=6&m=system&t=29" 05-theft-s6-c="c=5&s=6&m=system&t=37&tab=caught" \
  06-road-a="c=6&t=2" 06-road-b="c=6&t=9" 06-road-c="c=6&t=18.5" 07-stockyard-a="c=7&t=3" 07-stockyard-b="c=7&t=20" 08-plants="c=8&t=10" \
  09-close-a="c=9&t=3" 09-close-b="c=9&t=14" \
  build-01-pit-a="c=10&stop=pit&t=5.8" build-01-pit-b="c=10&stop=pit&t=10.2" \
  build-02-haul-a="c=10&stop=haul&t=3.4" build-02-haul-b="c=10&stop=haul&t=8" \
  build-03-hopper-a="c=10&stop=crusher-intake&t=3" build-03-hopper-b="c=10&stop=crusher-intake&t=8" build-03-hopper-c="c=10&stop=crusher-intake&t=11" \
  build-04-weighbridges-a="c=10&stop=dispatch&t=3.4" build-04-weighbridges-b="c=10&stop=dispatch&t=6.6" build-04-weighbridges-c="c=10&stop=dispatch&t=12.6" \
  build-05-road="c=10&stop=road&t=6" \
  build-06-majri-a="c=10&stop=majri&t=5.8" build-06-majri-b="c=10&stop=majri&t=11" build-06-majri-c="c=10&stop=majri&t=15.2" \
  build-07-everything-a="c=10&stop=everything&t=12" build-07-everything-b="c=10&stop=everything&t=28.6" build-07-everything-c="c=10&stop=everything&t=36"
