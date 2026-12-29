#!/bin/sh
# Installs one release of the walkable game, and its daily backup, as agents of whoever runs this. Runs on the server, and may be
# run again at any time, also with an older release to go back to it. It never touches saves, except to copy them first.
#
# Everything is made ready before the game that runs is stopped, and if the new one does not answer, the last one is put back.
# It listens on this machine only. Other people reach it through Tailscale, which has the certificate: see ops/README.md.
set -eu
RELEASE="${1:?which release}"; APP="$HOME/Applications/WalkableGame"; LABEL="com.example.walkablegame"; PORT=6873
SAVES="$HOME/Library/Application Support/WalkableGame/saves"; LOGS="$HOME/Library/Logs/WalkableGame"; AGENTS="$HOME/Library/LaunchAgents"; DOMAIN="gui/$(id -u)"
OUTSIDE="${WALKABLE_OUTSIDE:-8445}"; SECOND="${WALKABLE_SECOND:-/Volumes/Backup/Backups/WalkableGame}"
RUN_PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"; PATH="$RUN_PATH:$PATH"; GAME="$APP/releases/$RELEASE/prototypes/walkable-game"
die() { echo "install.sh: $*" >&2; exit 1; }
NODE="$(command -v node)" || die "there is no node here"
for one in agy codex plutil curl; do command -v "$one" > /dev/null || die "there is no $one here"; done
[ -f "$GAME/serve.mjs" ] || die "there is no release $RELEASE"
"$NODE" --check "$GAME/serve.mjs" || die "release $RELEASE cannot be read"
mkdir -p "$SAVES" "$LOGS" "$AGENTS"; chmod 700 "$SAVES" "$(dirname "$SAVES")"
# One at a time.
LOCK="$APP/.installing"; mkdir "$LOCK" 2>/dev/null || die "another install is under way, or was cut short: if not, remove $LOCK"; trap 'rmdir "$LOCK"' EXIT

# The name Tailscale knows this machine by. Without it the game still runs, for this machine alone.
NAME="$(tailscale status --json 2>/dev/null | "$NODE" -e 'let t="";process.stdin.on("data",(d)=>t+=d).on("end",()=>{try{console.log(JSON.parse(t).Self.DNSName.replace(/\.$/,""))}catch{console.log("")}})')"
HOSTS="${NAME:+$NAME:$OUTSIDE}"

agent() { # label, log, more settings as JSON, and then the program and its words
  label="$1"; log="$2"; more="$3"; shift 3
  LABEL_="$label" LOG_="$LOGS/$log.log" MORE_="$more" APP_="$APP" PATH_="$RUN_PATH" SAVES_="$SAVES" HOSTS_="$HOSTS" SECOND_="$SECOND" "$NODE" -e '
    const e = process.env; console.log(JSON.stringify({ Label: e.LABEL_, ProgramArguments: process.argv.slice(1), WorkingDirectory: e.APP_, StandardOutPath: e.LOG_, StandardErrorPath: e.LOG_,
      EnvironmentVariables: { PATH: e.PATH_, WALKABLE_SAVES: e.SAVES_, WALKABLE_HOSTS: e.HOSTS_, WALKABLE_SECOND: e.SECOND_ }, ...JSON.parse(e.MORE_) }));' "$@" > "$AGENTS/$label.plist.new"
  plutil -convert xml1 "$AGENTS/$label.plist.new" || die "$label cannot be written down"
}
# With --telemetry-lan a companion program on the home network may read the telemetry on port 6876, with its token, and nothing else.
# An agent and not a daemon: agy and codex keep their sign-in with the user, and a daemon has none.
agent "$LABEL" game '{"RunAtLoad":true,"KeepAlive":true,"ThrottleInterval":10,"ExitTimeOut":200}' "$NODE" "$GAME/serve.mjs" --telemetry-lan
agent "$LABEL.backup" backup '{"StartCalendarInterval":{"Hour":4,"Minute":30}}' "$NODE" "$GAME/ops/backup.mjs" "$SAVES"
if [ -f "$SAVES/accounts.json" ]; then echo "==> the saves as they are before this release"; "$NODE" "$GAME/ops/backup.mjs" "$SAVES" --here-only || die "they could not be copied, so nothing was changed"; fi

stop() { launchctl bootout "$DOMAIN/$1" 2>/dev/null || true; n=0; while launchctl print "$DOMAIN/$1" > /dev/null 2>&1; do n=$((n + 1)); [ "$n" -gt 210 ] && return 1; sleep 1; done; }
start() { n=0; until launchctl bootstrap "$DOMAIN" "$AGENTS/$1.plist"; do n=$((n + 1)); [ "$n" -gt 5 ] && return 1; sleep 2; done; }
# It answers, and what answers is this release and no other.
answers() { n=0; until curl -sf --max-time 3 "http://127.0.0.1:$PORT/health" > /dev/null && launchctl print "$DOMAIN/$LABEL" | grep -q "state = running"; do n=$((n + 1)); [ "$n" -gt 40 ] && return 1; sleep 1; done; launchctl print "$DOMAIN/$LABEL" | grep -q "$1"; }

WAS="$(readlink "$APP/current" 2>/dev/null || true)"; WAS="${WAS#releases/}"
for one in "$LABEL" "$LABEL.backup"; do [ ! -f "$AGENTS/$one.plist" ] || cp -p "$AGENTS/$one.plist" "$AGENTS/$one.plist.last"; done
stop "$LABEL" || die "the game that runs does not stop; nothing was changed"
if curl -s --max-time 3 "http://127.0.0.1:$PORT/health" > /dev/null; then [ -n "$WAS" ] && start "$LABEL"; die "something else listens on port $PORT"; fi
for one in "$LABEL" "$LABEL.backup"; do mv "$AGENTS/$one.plist.new" "$AGENTS/$one.plist"; done
if ! { start "$LABEL" && answers "$RELEASE"; }; then
  echo "install.sh: release $RELEASE does not answer; the end of $LOGS/game.log:" >&2; tail -n 15 "$LOGS/game.log" >&2 || true; stop "$LABEL" || true
  [ -n "$WAS" ] && [ -f "$AGENTS/$LABEL.plist.last" ] || die "and there is no earlier one to go back to"
  for one in "$LABEL" "$LABEL.backup"; do mv "$AGENTS/$one.plist.last" "$AGENTS/$one.plist"; done
  start "$LABEL" && answers "$WAS" && die "release $WAS runs again"; die "and release $WAS does not start either"
fi
ln -sfn "releases/$RELEASE" "$APP/current"; stop "$LABEL.backup" || true; start "$LABEL.backup" || die "release $RELEASE runs, but its DAILY BACKUP COULD NOT BE SET: run this again"
echo "==> release $RELEASE runs, on this machine's port $PORT${HOSTS:+, and will go by https://$HOSTS once Tailscale serves it}"
[ ! -f "$SAVES/first-door.txt" ] || echo "==> nobody is its administrator yet: the way in is in $SAVES/first-door.txt"
# The last few releases are kept, and always the one before this.
ls -t "$APP/releases" | tail -n +6 | while read -r old; do case "$old" in "$RELEASE" | "$WAS") ;; *) rm -rf "$APP/releases/$old" ;; esac; done
