# GesturaSphere

Immersive 3D photo gallery with touch + hand-gesture interaction, built with Three.js and MediaPipe Hands for fully static deployment on S3/CloudFront.

## Suggested GitHub Metadata

- **Repository Name**: `gesturasphere`
- **GitHub Description**: `Interactive 3D photo globe and spiral gallery with touch + hand gestures, lazy-loaded textures, and static S3-ready deployment.`

## Why This Project

- Creates a premium 3D browsing experience for photo collections.
- Supports dual input modes: touch/mouse by default, gestures when camera tracking is active.
- Designed for static hosting only: no backend, no runtime servers, no dynamic endpoints.

## Highlights

- Three.js powered 3D scene with smooth transitions and modern UI overlay.
- Multiple layout modes with morphing:
  - `sphere`
  - `cylinder` (labeled "Spiral" in UI)
  - `horizontal` (infinite)
  - `vertical` (infinite)
  - `grid`
- Lightbox for full-resolution photo view.
- Gesture mode with state-driven handling:
  - air tap select
  - pinch zoom
  - fist hold pause + drag
  - open palm scroll
- Smart image pipeline:
  - manifest-driven static image source
  - thumb/full split
  - lazy texture loading + disposal to reduce GPU pressure

## Project Structure

- `index.html` - app shell and overlays
- `styles.css` - responsive styling and UI presentation
- `src/main.js` - app orchestration, events, mode switching
- `src/renderer.js` - Three.js scene, layouts, transitions
- `src/inputController.js` - touch/mouse input controls
- `src/gestureController.js` - MediaPipe hand-tracking gesture logic
- `src/imageLoader.js` - manifest loading + texture lifecycle
- `scripts/generate_thumbs.py` - local thumbnail build tool
- `scripts/generate_manifest.py` - local manifest build tool
- `love/` - static image assets and generated manifest

## Static Runtime Contract

At runtime, the app only reads static files:

- HTML/CSS/JS assets
- images in `love/full` and `love/thumbs`
- manifest at `/love/manifest.json`

No filesystem scanning, no runtime Python, no backend API calls.

## Image Format and Manifest

Use this structure:

- `love/full/*`
- `love/thumbs/*` (optional but recommended)
- `love/manifest.json`

Example:

```json
{
  "images": [
    {
      "id": "pic-1",
      "full": "love/full/pic-1.jpg",
      "thumb": "love/thumbs/pic-1.webp"
    }
  ]
}
```

Notes:

- `thumb` is optional. If omitted, the app falls back to `full`.
- Always use relative web paths (for example `love/full/pic-1.jpg`), never local absolute file paths.

## Local Build + Run

1. Add originals to `love/full/`
2. Optional: generate thumbs

```bash
pip install Pillow
python3 scripts/generate_thumbs.py
```

3. Generate manifest

```bash
python3 scripts/generate_manifest.py
```

4. Serve locally

```bash
python3 -m http.server 8080
```

5. Open `http://localhost:8080`

## Deployment (S3 + CloudFront)

1. Build assets locally (thumbs + manifest).
2. Upload project static files to S3 (including full `love/` folder).
3. Set `index.html` as default root object.
4. Front with CloudFront and HTTPS.
5. Invalidate cache after updates.

## Performance Tips

- Keep thumbs around 100-200 KB.
- Keep full images around 300-500 KB when possible.
- Prefer WebP/AVIF for bandwidth savings.
- Rebuild manifest after every image set change.
