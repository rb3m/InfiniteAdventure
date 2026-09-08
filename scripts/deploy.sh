#!/bin/sh
# Builds Infinite Adventure and ships it to the server. Runs *on the workstation*.
#
#   ./scripts/deploy.sh              # build, test, sign, deploy to the default host
#   ./scripts/deploy.sh mini         # ...to another ssh host
#   ./scripts/deploy.sh --skip-tests
#   ./scripts/deploy.sh --no-sign
#
# Same macOS and same architecture on both machines, so the release binary
# crosses unmodified — no cross-compilation and no sudo anywhere in this script.
set -eu

HOST="${INFINITE_HOST:-m1}"
PREFIX="${INFINITE_PREFIX:-Applications/InfiniteAdventure}"
LABEL="com.example.infiniteadventure"
SIGN_IDENTITY="${INFINITE_SIGN_IDENTITY:-SwiftBlade Signing}"
SKIP_TESTS=0
SIGN=1

for argument in "$@"; do
    case "$argument" in
        --skip-tests) SKIP_TESTS=1 ;;
        --no-sign) SIGN=0 ;;
        -*) printf 'deploy.sh: unknown option %s\n' "$argument" >&2; exit 2 ;;
        *) HOST="$argument" ;;
    esac
done

cd "$(dirname "$0")/.."
say() { printf '%s\n' "$*"; }

# --- build -------------------------------------------------------------------

if [ "$SKIP_TESTS" -eq 0 ]; then
    say "==> tests"
    ./scripts/test.sh
fi

say "==> release build"
swift build -c release
BINARY=".build/release/infinite"
[ -x "$BINARY" ] || { printf 'deploy.sh: no binary at %s\n' "$BINARY" >&2; exit 1; }

# --- sign --------------------------------------------------------------------

# macOS records a code requirement when a file-access permission is granted; for
# an ad-hoc binary that requirement is a hash of the contents, so shipping a
# rebuild revokes every consent already given. Signing with a certificate makes
# the requirement name the identity instead, and rebuilds stop mattering.
#
# This matters less here than it does for SwiftBlade — the data root is under
# Application Support and nothing this service does should ever reach a protected
# folder. It is done anyway because the cost is one command and the failure mode
# is a dialog on a desktop nobody is watching, which hangs a turn until the idle
# deadline kills it.
if [ "$SIGN" -eq 1 ]; then
    if ! security find-identity -v -p codesigning 2>/dev/null | grep -q "\"$SIGN_IDENTITY\""; then
        printf 'deploy.sh: no code-signing identity named "%s".\n' "$SIGN_IDENTITY" >&2
        printf '           Create one, or pass --no-sign to ship ad-hoc.\n' >&2
        exit 1
    fi

    say "==> sign"
    codesign --force --sign "$SIGN_IDENTITY" --identifier "$LABEL" --timestamp=none "$BINARY"
    codesign -d -r- "$BINARY" 2>/dev/null | sed -n 's/^designated => /  requirement: /p'
else
    say "==> sign (skipped — ad-hoc)"
fi

say "==> $HOST"
ssh "$HOST" 'sw_vers -productVersion; uname -m' | tr '\n' ' '; say ""

# --- stop, ship, install -----------------------------------------------------

# Stopping first so the running binary is not replaced underneath itself.
say "==> stop"
ssh "$HOST" "launchctl bootout gui/\$(id -u)/$LABEL 2>/dev/null || true"

# Options limited to what *both* ends understand. The workstation has Homebrew's
# rsync 3.x; the Mini has Apple's openrsync, which announces itself as "2.6.9
# compatible" and rejects anything newer. `--stats` is in both.
say "==> rsync"
ssh "$HOST" "mkdir -p \"\$HOME/$PREFIX\""
rsync -az --stats \
    "$BINARY" \
    scripts/install.sh \
    "scripts/$LABEL.plist.template" \
    "$HOST:$PREFIX/" | sed -n 's/^Total transferred file size/  transferred/p'
# --delete so a removed asset does not linger on the server and get served.
rsync -az --delete --stats Web "$HOST:$PREFIX/" \
    | sed -n 's/^Total transferred file size/  transferred/p'
ssh "$HOST" "chmod +x \"\$HOME/$PREFIX/infinite\" \"\$HOME/$PREFIX/install.sh\""

say "==> install"
ssh "$HOST" "sh \"\$HOME/$PREFIX/install.sh\""

# --- verify from here, not just from there -----------------------------------

# install.sh already polled 127.0.0.1 on the server. This checks the thing that
# actually matters: that it answers *across the network*, which is the whole
# point of the service and the one thing a loopback check cannot tell you.
PORT="${INFINITE_PORT:-6868}"

# $HOST may be an ssh-config alias, which ssh resolves and curl does not — asking
# ssh for the real hostname is the difference between checking the service and
# checking your DNS.
ADDRESS="$(ssh -G "$HOST" 2>/dev/null | awk '/^hostname /{print $2; exit}')"
[ -n "$ADDRESS" ] || ADDRESS="$HOST"

say "==> health from here ($ADDRESS)"
if curl -sf --max-time 10 "http://$ADDRESS:$PORT/api/health"; then
    say ""
    say "deployed to $HOST — http://$ADDRESS:$PORT"
else
    say ""
    printf 'deploy.sh: %s answers on its own loopback but not on the network.\n' "$HOST" >&2
    printf '           check bindAddress in config.json and the macOS firewall.\n' >&2
    exit 1
fi
