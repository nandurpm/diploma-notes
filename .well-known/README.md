# .well-known

Standard web well-known files for domain verification and service discovery.

## Contents

| File | Purpose |
|------|---------|
| `assetlinks.json` | Android Verified App Links for the public POLY PMNA application |

## Purpose

The `.well-known` directory follows RFC 5785 conventions. Files here are served at the root of the domain (e.g., `https://polypmna.dpdns.org/.well-known/assetlinks.json`) and are used by browsers, search engines, and security tools.

The association must contain the fingerprint of the actual signed public APK. Verify it using Android Build Tools `apksigner verify --print-certs` before updating this file. The site build and both GitHub Pages upload paths intentionally publish only this well-known file and `.nojekyll` among hidden files.
