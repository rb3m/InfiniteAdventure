#!/bin/sh
# Installs Infinite Adventure as a LaunchAgent. Runs *on the server*, either from
# scripts/deploy.sh over SSH or by hand from the install prefix.
#
# Idempotent: run it again after a deploy and it re-renders the plist and
# restarts the service. It never touches campaign data.
set -eu

LABEL="com.example.infiniteadventure"
PREFIX="${INFINITE_PREFIX:-$HOME/Applications/InfiniteAdventure}"
LOGDIR="$HOME/Library/Logs/InfiniteAdventure"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
TEMPLATE="$PREFIX/$LABEL.plist.template"
BINARY="$PREFIX/infinite"
DATA_ROOT="$HOME/Library/Application Support/InfiniteAdventure"
DOMAIN="gui/$(id -u)"

# The PATH handed to the service, and through it to agy. Ordered deliberately:
# agy's own install location is not on the login PATH, let alone launchd's.
SERVICE_PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.bun/bin:/usr/bin:/bin:/usr/sbin:/sbin"

say() { printf '%s\n' "$*"; }
die() { printf 'install.sh: %s\n' "$*" >&2; exit 1; }

# --- checks ------------------------------------------------------------------

[ -x "$BINARY" ]     || die "no executable at $BINARY — run scripts/deploy.sh first"
[ -f "$TEMPLATE" ]   || die "no plist template at $TEMPLATE"
[ -d "$PREFIX/Web" ] || say "warning: $PREFIX/Web is missing; the browser interface will not load"

say "$("$BINARY" version 2>/dev/null || echo "infinite ?") → $PREFIX"

# `serve` refuses to start without a password, and KeepAlive would turn that
# refusal into a crash loop. Check before bootstrapping rather than after.
if ! grep -q '"passwordHash"[[:space:]]*:[[:space:]]*"[^"]' "$DATA_ROOT/config.json" 2>/dev/null; then
    die "no password set. Run:  $BINARY set-password"
fi

# --- render ------------------------------------------------------------------

mkdir -p "$LOGDIR" "$HOME/Library/LaunchAgents"

# `|` as the sed delimiter because every replacement is a path.
sed -e "s|__LABEL__|$LABEL|g" \
    -e "s|__PREFIX__|$PREFIX|g" \
    -e "s|__HOME__|$HOME|g" \
    -e "s|__LOGDIR__|$LOGDIR|g" \
    -e "s|__PATH__|$SERVICE_PATH|g" \
    "$TEMPLATE" > "$PLIST.new"

plutil -lint "$PLIST.new" >/dev/null || die "rendered plist is not valid — left at $PLIST.new"
mv "$PLIST.new" "$PLIST"
say "wrote $PLIST"

# --- (re)start ---------------------------------------------------------------

# bootout is expected to fail the first time; there is nothing loaded yet.
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true

# Then wait for it to actually be gone. `bootout` returns when the signal is
# sent, not when the job is unloaded, and bootstrapping into a domain that still
# holds the label fails with `5: Input/output error` — which reads like a corrupt
# plist and is nothing of the sort. SwiftBlade lost a day to this.
settled=0
i=0
while [ "$i" -lt 45 ]; do
    if ! launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then settled=1; break; fi
    i=$((i + 1))
    sleep 1
done

[ "$settled" -eq 1 ] || say "warning: $LABEL still loaded after ${i}s; bootstrapping anyway"

launchctl bootstrap "$DOMAIN" "$PLIST"
launchctl enable "$DOMAIN/$LABEL"
say "bootstrapped $DOMAIN/$LABEL"

# --- wait for it to answer ---------------------------------------------------

PORT="$(sed -n 's/.*"port"[[:space:]]*:[[:space:]]*\([0-9]*\).*/\1/p' "$DATA_ROOT/config.json" 2>/dev/null | head -1)"
[ -n "$PORT" ] || PORT=6868

i=0
while [ "$i" -lt 60 ]; do
    if curl -sf "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
        say "healthy on port $PORT"
        say ""
        say "  logs:    $LOGDIR/infinite.err.log"
        say "  restart: launchctl kickstart -k $DOMAIN/$LABEL"
        exit 0
    fi
    i=$((i + 1))
    sleep 1
done

say "did not answer on port $PORT within 60s. Recent log:"
tail -20 "$LOGDIR/infinite.err.log" 2>/dev/null || say "(no log yet)"
exit 1
