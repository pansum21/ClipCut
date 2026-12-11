#!/usr/bin/env sh
set -eu
mkdir -p dist/assets dist/.well-known
cp index.html mobile.html downloader.html robots.txt sitemap.xml ads.txt llms.txt site.webmanifest humans.txt dist/
cp .well-known/security.txt dist/.well-known/security.txt
cp style.css app.js extras.js transcripts.js vision.js report.js firebase-drive.js downloader-page.js autopost.js dist/assets/
cp -r assets/* dist/assets/
