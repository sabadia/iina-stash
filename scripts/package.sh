#!/bin/sh
# Builds iina-stash.iinaplgz: the zip IINA installs from a GitHub release.
set -eu
cd "$(dirname "$0")/.."
npm run -s build
rm -f iina-stash.iinaplgz
zip -qr iina-stash.iinaplgz Info.json LICENSE preferences.html help.html dist
