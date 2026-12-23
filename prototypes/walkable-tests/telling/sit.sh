#!/bin/zsh
# The four sittings at once: ./sit.sh <folder> <forest seed> <valley seed>
cd "$(dirname "$0")"
for x in "forest $2 a" "forest $2 b" "valley $3 a" "valley $3 b"; do set -- "$1" "$2" "$3"; p=(${=x}); node play.mjs ${=x} "$1/${p[1]}_${p[3]}.json" > "$1/${p[1]}_${p[3]}.log" 2>&1 & done
wait
