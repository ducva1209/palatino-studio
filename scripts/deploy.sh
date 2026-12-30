#!/usr/bin/env bash
# Publish site/ to the gh-pages branch of origin (GitHub Pages).
set -euo pipefail
cd "$(dirname "$0")/.."
git diff --quiet && git diff --cached --quiet || { echo "Commit changes first"; exit 1; }
git subtree split --prefix site -b gh-pages-tmp
git push -f origin gh-pages-tmp:gh-pages
git branch -D gh-pages-tmp
echo "Deployed: https://ducva1209.github.io/palatino-studio/"
