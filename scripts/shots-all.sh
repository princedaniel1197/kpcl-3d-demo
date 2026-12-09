#!/bin/sh
# The full set of stills for a visual pass: every chapter, the five theft scenarios, Close phases 0-3, every Build stop,
# the aerials at Presentation quality (for draw-call and triangle counts) and the four north-up reference views.
#   sh scripts/shots-all.sh <outDir>        (serve the build on 5190 first; BASE=... to point elsewhere)
D="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$1"; mkdir -p "$OUT"
node "$D/scripts/shots.cjs" "$OUT" \
  01-mine-a="c=1&t=3" 01-mine-b="c=1&t=14" 02-pit-a="c=2&t=4" 02-pit-b="c=2&t=14" 03-haul-a="c=3&t=6" 03-haul-b="c=3&t=15" \
  04-crusher-a="c=4&t=6" 04-crusher-b="c=4&t=13.5" 04-crusher-c="c=4&t=22.5" \
  05-theft-s1-today="c=5&s=1&m=today&t=8" 05-theft-s1="c=5&s=1&m=system&t=14" 05-theft-s2="c=5&s=2&m=system&t=8" 05-theft-s3="c=5&s=3&m=system&t=13.5" 05-theft-s4="c=5&s=4&m=system&t=8" 05-theft-s5="c=5&s=5&m=system&t=8" \
  06-road-a="c=6&t=2" 06-road-b="c=6&t=9" 06-road-c="c=6&t=18.5" 07-rake-a="c=7&t=3" 07-rake-b="c=7&t=14" 08-plants="c=8&t=10" \
  09-close-p0="c=9&t=14" 09-close-p1="c=9&phase=1&t=4" 09-close-p2="c=9&phase=2&t=4" 09-close-p3="c=9&phase=3&t=4" \
  build-01-pit-a="c=10&stop=pit&t=5.8" build-01-pit-b="c=10&stop=pit&t=10.2" build-02-survey-a="c=10&stop=survey&t=2.6" build-02-survey="c=10&stop=survey&t=7.4" \
  build-03-haul-a="c=10&stop=haul&t=3.4" build-03-haul-b="c=10&stop=haul&t=8" build-04-crossings-a="c=10&stop=crossings&t=1.6" build-04-crossings-b="c=10&stop=crossings&t=6.1" build-04-crossings-c="c=10&stop=crossings&t=10.9" \
  build-05-fibre-a="c=10&stop=fibre&t=2.2" build-05-fibre="c=10&stop=fibre&t=5.1" build-05-fibre-c="c=10&stop=fibre&t=8" build-06-mast-a="c=10&stop=mast&t=4.6" build-06-mast-b="c=10&stop=mast&t=10" \
  build-07-backup-a="c=10&stop=backup&t=3" build-07-backup-b="c=10&stop=backup&t=7" build-08-intake-t75="c=10&t=75" build-08-intake-t80="c=10&t=80" build-08-intake-t85="c=10&t=85" build-09-belt-t94="c=10&t=94" \
  build-10-dispatch-a="c=10&stop=dispatch&t=5.6" build-10-dispatch-b="c=10&stop=dispatch&t=9.6" build-10-dispatch-c="c=10&stop=dispatch&t=12.6" build-11-road="c=10&stop=road&t=6" \
  build-12-majri-b="c=10&stop=majri&t=11" build-12-majri-t129="c=10&t=129" build-13-rake-t137="c=10&t=137" build-13-rake-t144="c=10&t=144" build-14-plants-t148="c=10&t=148" build-14-plants-t154="c=10&t=154" build-14-plants-t159="c=10&t=159" \
  perf-p-mine-a="c=1&t=3&q=p" perf-p-mine-b="c=1&t=14&q=p" perf-p-close="c=9&t=14&q=p" perf-p-close-p1="c=9&phase=1&t=4&q=p" perf-p-road="c=10&stop=road&t=6&q=p" perf-p-survey="c=10&stop=survey&t=7.4&q=p" \
  ref-pit="ref=3118,523,3440"@4 ref-weighbridge="ref=1923,619,860"@4 ref-road="ref=-250,-150,3440"@4 ref-majri="ref=-2311,-657,1720"@4
