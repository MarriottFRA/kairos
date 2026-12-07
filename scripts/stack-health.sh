#!/usr/bin/env bash
# Yearly frontend stack health check (see docs/FRONTEND_STACK.md).
# Compares npm downloads for the same month this year vs last year, relative to React.
# Usage: scripts/stack-health.sh [YYYY-MM]   (default: last full month)
set -euo pipefail

month="${1:-$(date -d "$(date +%Y-%m-01) -1 month" +%Y-%m)}"
y="${month%-*}"; m="${month#*-}"
last_day=$(date -d "$y-$m-01 +1 month -1 day" +%d)
prev_y=$((y - 1))
prev_last_day=$(date -d "$prev_y-$m-01 +1 month -1 day" +%d)
cur="$y-$m-01:$y-$m-$last_day"
prev="$prev_y-$m-01:$prev_y-$m-$prev_last_day"

pkgs=(
  @base-ui/react shadcn tailwindcss
  @tanstack/react-table @tanstack/react-virtual
  exceljs lucide-react
  @mui/material @mui/x-data-grid
)

# --ssl-no-revoke works around corporate TLS inspection on Windows; other curls ignore it.
dl() { curl -s --ssl-no-revoke -m 30 "https://api.npmjs.org/downloads/point/$1/$2" \
       | grep -oE '"downloads":[0-9]+' | cut -d: -f2 || echo 0; }

react_cur=$(dl "$cur" react); react_prev=$(dl "$prev" react)
echo "Window: $prev  vs  $cur   (react: $react_prev -> $react_cur)"
printf "%-26s %14s %14s %8s %10s\n" package prev current growth vs_react
for p in "${pkgs[@]}"; do
  a=$(dl "$prev" "$p"); b=$(dl "$cur" "$p")
  awk -v p="$p" -v a="${a:-0}" -v b="${b:-0}" -v ra="$react_prev" -v rb="$react_cur" 'BEGIN{
    g = (a > 0) ? b / a : 0; r = (a > 0 && ra > 0) ? g / (rb / ra) : 0
    flag = (a > 0 && r < 0.7) ? "  <-- below 0.7" : ""
    printf "%-26s %14d %14d %7.2fx %10.2f%s\n", p, a, b, g, r, flag }'
done
