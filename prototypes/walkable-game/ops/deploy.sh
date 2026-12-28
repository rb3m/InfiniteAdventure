#!/bin/sh
# Puts the walkable game on the server, from the last commit here. Runs on the workstation:
#
#     sh prototypes/walkable-game/ops/deploy.sh [host]        the host is `home-server` unless it is said otherwise
#
# Only what is committed goes, and never a save: the server has worlds and players of its own. Each release has a folder by its
# commit, which is never written to again. If a new one does not start, install.sh puts the last one back.
set -eu
HOST="${1:-home-server}"; APP="Applications/WalkableGame"
cd "$(dirname "$0")/../../.."
[ -z "$(git status --porcelain -- prototypes | grep -v '^??' || true)" ] || { echo "there are changes under prototypes that are not committed" >&2; exit 1; }
RELEASE="$(git rev-parse --short=10 HEAD)"; BUNDLE="$(mktemp)"; trap 'rm -f "$BUNDLE"' EXIT
git archive --format=tar -o "$BUNDLE" HEAD prototypes/agy-settings.json prototypes/walkable-game prototypes/walkable-tests/world/src prototypes/mallard-walk/src prototypes/mallard-walk/vendor
if ssh "$HOST" "[ -d \"\$HOME/$APP/releases/$RELEASE\" ]"; then echo "==> release $RELEASE is on $HOST already"; else
  echo "==> release $RELEASE to $HOST"
  ssh "$HOST" "set -e; cd \"\$HOME\"; mkdir -p '$APP/releases'; NEW=\"\$(mktemp -d '$APP/releases/.new-XXXXXX')\"; tar -xf - -C \"\$NEW\"; chmod 755 \"\$NEW\"; [ ! -e '$APP/releases/$RELEASE' ]; mv \"\$NEW\" '$APP/releases/$RELEASE'" < "$BUNDLE"
fi
echo "==> install"
ssh "$HOST" "sh \"\$HOME/$APP/releases/$RELEASE/prototypes/walkable-game/ops/install.sh\" '$RELEASE'"
