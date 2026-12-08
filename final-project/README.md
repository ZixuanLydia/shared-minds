# Memory Garden — Final Project

NYU ITP / IMA · Shared Minds · Zixuan Wang

**[Open the working project](https://memory-garden-chi.vercel.app/)** · [Project page](https://zixuanlydia.github.io/Shares-Mindes/final-project/) · [Source code](source/)

## What it is

Memory Garden is an interactive 3D space for everyday memories. Each written moment becomes a glass flower that can be revisited and shaped. Visitors can explore connections between moments and create an editable reflection from two selected memories.

The garden combines writing, flower forms, gentle music, and optional hand gestures. Visitors can explore as guests or sign in with Google or email to keep a private garden with their account.

## Why I made it

I wanted to explore a more personal way to revisit everyday moments: a garden that invites people to pause, notice details, and consider how experiences relate to one another. A flower gives a memory a visual presence, while the original writing remains available to read and reinterpret.

AI offers possible titles and connections. The person keeping the memory can edit the words before saving, so the generated interpretation remains a suggestion.

## Screenshots

![Memory Garden overview, showing glass flowers among purple botanical forms](assets/garden-overview.jpg)

The garden overview with example flowers.

![A sample memory with related flowers, a connections panel, and a compact Body window](assets/connections-and-body-demo.jpg)

A sample memory and its related flowers. This screenshot uses a **recorded hand demonstration** in the compact Body window. The working website can use a camera when the visitor requests it. These images contain sample memories, not a private account's journal.

## Short demonstration

1. Open the working project and explore the garden as a guest.
2. Choose **Plant a Memory**, write a short example moment, and choose its flower and glass color.
3. Open the flower to read the memory and adjust its bloom.
4. Choose **Find Connections**, select another memory, and choose **Combine Memories**. Review and edit the suggested title and reflection before saving the new memory. The original moments are retained.
5. Enable **Sound** to hear the background music and interaction cues. Optionally enable **Body** to interact with flowers through hand gestures; the mouse controls remain available.
6. Show the sign-in page to explain Google / email sign-in and private account sync.

The live project and screenshots above are the demonstration materials included here. A separately recorded demo video is not included in this submission folder.

## How it works

- **3D garden:** HTML, CSS, JavaScript, and Three.js render the botanical environment and glass flowers. A memory's visual settings control its flower form and appearance.
- **AI suggestions:** Python API routes on Vercel call OpenAI for title and combined-reflection suggestions. The API key stays on the server. Generated writing can be edited before it becomes a saved memory.
- **Optional Body interaction:** browser-based hand tracking maps gestures to flower interactions. The compact camera panel leaves space for the garden, and related flowers are positioned away from it.
- **Memory storage:** guest records stay in the current browser. Firebase Authentication and Cloud Firestore support a private account garden across devices. Existing guest memories are imported only through an explicit choice.
- **Sound:** an optional background recording and short interaction cues accompany the garden. Sound starts after the visitor enables it.

## Source code and local preview

The maintained application source is in [`source/`](source/). This is the code used by the working Vercel website. Edit the application here and push reviewed changes to this repository's `main` branch to publish updates through the existing `memory-garden` Vercel project. The website remains **https://memory-garden-chi.vercel.app/**.

The folder includes the browser source, Python AI routes, Firebase source configuration, deployment settings, and bundled assets. The support email in `source/firebase/auth.firebase.json` uses an example address for publication. No private memories, account tokens, server secrets, or runtime databases are included.

To preview the garden, run from this `final-project` folder:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory source/public
```

Then open **http://localhost:8000/**. This static preview renders the garden; it does not run the Python AI routes. Use the working Vercel website for the complete experience.

The existing Vercel project uses **`final-project/source` as its Root Directory** and **`public` as its Output Directory**. It deploys the browser and Python API together. GitHub Pages publishes this project's presentation page; the full interactive application and AI routes run on Vercel. See the [source README](source/README.md) and [deployment notes](source/docs/DEPLOYMENT.md) for maintenance and full-stack preview instructions.

To make a separate deployment of your own, set up your own Firebase project and server-only OpenAI credentials, then replace the example support address and public Firebase configuration.

## Asset credits

Bundled third-party assets retain their notices and licenses in the source folder: [Three.js](source/public/vendor/three/LICENSE), [hand-tracking resources](source/public/body-assets/NOTICE.txt), [fonts](source/public/assets/fonts/NOTICE.txt), and [music](source/public/assets/audio/NOTICE.txt).

The background recording is **Quiet Contemplation Meditation** by NaturesEye / Leigh Robinson via Pixabay, used as part of the interactive artwork. No ownership of third-party assets is claimed.
