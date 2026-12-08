# Memory Garden

A personal glass garden for everyday memories. Plant a moment as a flower, revisit it, and discover connections between moments. Optional Google or email sign-in keeps a private garden with your account.

**Live website:** https://memory-garden-chi.vercel.app/

## Use the garden

1. Explore as a guest, or sign in at `/login/`.
2. Choose **Plant a Memory**, write a moment, and choose its flower and glass color.
3. Revisit a flower, adjust its bloom, or choose **Find Connections** to combine memories. Generated titles and reflections are editable before saving.
4. Enable **Sound** for piano background music and interaction cues. **Body** optionally uses camera-based hand gestures; the camera starts only when requested.

Guest memories stay in that browser. Account memories sync privately after verification; existing guest memories are added to an account only through the explicit import option.

## Project files

- `public/`: editable HTML, CSS, JavaScript, and the bundled fonts, artwork, hand-tracking resources, and background music.
- `api/ai/`: Vercel Python entry points for title generation, fusion, and connection status.
- `server/`: shared Python generation and hosted-request handling.
- `firebase/`: the dedicated account backend's authentication, Firestore rules, and index configuration.
- `vercel.json` and `pyproject.toml`: deployment and Python runtime settings.

The files in `public/` are the actual website source. This application does not need the original workspace's export/build scripts or an npm build step.

## Local preview

For a static garden preview, run from this directory:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

Open http://localhost:8000/. The static server does not run `/api/ai/`; an unavailable-AI message in this preview does not describe the deployed website's API.

For a full-stack preview, use the official Vercel CLI (`npx vercel dev`) with Python 3.12 and the appropriate local server environment. Keep any local environment file outside version control. See [deployment notes](docs/DEPLOYMENT.md).

## Publication and configuration

Maintained source: [`ZixuanLydia/Shares-Mindes/final-project/source`](https://github.com/ZixuanLydia/Shares-Mindes/tree/main/final-project/source). The course repository's `main` branch is connected to the existing Vercel `memory-garden` project. Vercel uses `final-project/source` as its Root Directory and `public` as its Output Directory. Push reviewed changes to `main`, then check the resulting deployment before considering an update live. The website remains https://memory-garden-chi.vercel.app/.

The course presentation page is published separately by GitHub Pages from `final-project/index.html`. Maintain the interactive application in this folder so the course source and working Vercel site use one copy of the code.

The browser Firebase web configuration identifies the account project and is intentionally public. OpenAI credentials belong only in Vercel's server environment. This repository contains no private memories, account tokens, service-account keys, or local runtime database.

Bundled third-party assets retain their notices and licenses, including Three.js, hand-tracking resources, fonts, and `public/assets/audio/NOTICE.txt`. The background recording is **Quiet Contemplation Meditation** by NaturesEye / Leigh Robinson via Pixabay, used within this interactive artwork. It is not offered as a standalone music download. No ownership of third-party assets is claimed.
