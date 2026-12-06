#!/usr/bin/env bash
# Keep enough of the job budget to upload the log if a check wedges.
set -euo pipefail
phase=$1
shift
dir="$RUNNER_TEMP/check-logs"
mkdir -p "$dir"
log="$dir/$phase.log"
remaining=$((CHECK_DEADLINE - $(date +%s)))
if (( remaining <= 0 )); then
  echo "Check budget exhausted before $phase" | tee "$log"
  exit 124
fi

snapshot() {
  date -u
  free -m
  local group
  group=/sys/fs/cgroup$(awk -F: '$1=="0" {print $3}' /proc/self/cgroup)
  if [[ -r "$group/memory.events" ]]; then
    for file in current peak max events; do
      [[ ! -r "$group/memory.$file" ]] || grep -H . "$group/memory.$file"
    done
  fi
  ps -eo pid,ppid,stat,etime,rss,pcpu,comm --forest |
    awk -v root="$$" 'NR == 1 { print; next } $1 == root || child[$2] { child[$1] = 1; print }'
}
(
  timer=
  trap 'kill "$timer" 2>/dev/null || true; exit 0' TERM
  while true; do
    sleep 30 & timer=$!
    wait "$timer"
    snapshot | tee -a "$log"
  done
) &
monitor=$!
trap 'kill "$monitor" 2>/dev/null || true; wait "$monitor" || true' EXIT

status=0
timeout --verbose --kill-after=5s "${remaining}s" "$@" 2>&1 | tee "$dir/$phase-command.log" -a "$log" || status=$?
if (( status != 0 )); then
  echo "$phase exited with status $status" | tee -a "$log"
fi
# Actions uploads each completed step summary separately from the job log.
{
  echo "### $phase (exit $status)"
  echo '```text'
  tail -n 12 "$dir/$phase-command.log"
  if (( status != 0 )); then
    snapshot | tee -a "$log" /dev/stderr
  fi
  echo '```'
} >> "$GITHUB_STEP_SUMMARY"
exit "$status"
