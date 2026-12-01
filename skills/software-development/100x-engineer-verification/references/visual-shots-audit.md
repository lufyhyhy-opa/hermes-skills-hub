# Multi-Viewport Visual & DOM Audit (`shots-audit`)

## Default Viewport Matrix
- **Desktop:** `1440x900`, `1280x800`
- **Tablet:** `768x1024`
- **Mobile:** `390x844`, `375x667`
- **Stress Matrix (Stage 5 Must-Not-Break):** Add `320x568`, `1920x1080`, dark/light color schemes, and 125% zoom.

## 6 Automated DOM Health Checks
Executed on every viewport by `scripts/shots-audit.mjs`:
1. **Zero console errors** (`console.error`) and **zero uncaught page errors**.
2. **Zero failed network requests** (`HTTP >= 400`).
3. **Zero horizontal overflow** (`document.documentElement.scrollWidth <= window.innerWidth + 1`).
4. **Zero clipped interactive text** (buttons/links where `scrollWidth > clientWidth + 2` without intentional ellipsis or zero height).
5. **Mobile tap-target floor** (on viewports `<= 768px`, primary visible buttons/links `>= 44x44px`, flagged as warning/failure).
6. **Image & frame integrity** (no broken `<img>` with `naturalWidth === 0`, and non-blank PNG byte-size / entropy check).

## Signed Manifest (`.100x/shots/manifest.json`)
Each capture writes:
- `generated_at`, `url`, `viewports[]`
- Per-shot: `name`, `file`, `width`, `height`, `sha256`, `bytes`, `checks` (`consoleErrors`, `pageErrors`, `httpErrors`, `horizontalOverflow`, `brokenImages`, `smallTapTargets`, `passed`)

`scripts/finish-gate.mjs` recomputes every PNG's SHA-256 hash and verifies `passed === true` before allowing exit code `0`.
