# Shares Mindes


Weekly projects and experiments for the Shares Mindes course.


## Projects

- **Final Project — Memory Garden**: a personal 3D glass garden for everyday memories, with editable AI reflections, optional hand gestures, and private account sync. [Open Memory Garden](https://memory-garden-chi.vercel.app/) · [Project page](https://zixuanlydia.github.io/Shares-Mindes/final-project/) · [Final project documentation](final-project/README.md) · [Submitted source code](final-project/source/).

- **Earlier prototype — Secret Garden**: an immersive glass garden of shared thoughts, with hand-controlled blooming, semantic discovery, flower fusion and growth replay. [Open Secret Garden](https://zixuanlydia.github.io/Shares-Mindes/secret-garden/) · [Project overview](secret-garden/README.md) · [Source code](secret-garden/) · [Screenshots and audit](secret-garden/outputs/Secret%20Garden%20V1%20Audit.md). The public demo saves flowers in each browser. The included Python service separately supports local or Wi-Fi sharing.

- **Week 3 — Small Pieces**: an interactive collage exploring parts and the whole. [Open website](https://zixuanlydia.github.io/Shares-Mindes/week-03/) · [Project notes](week-03/README.md) · [Source code](week-03/)
- **Week 4 — Small Pieces in Time**: arrange scenes, change their order, play a story, save to Firebase and share a read-only snapshot. [Open website](https://zixuanlydia.github.io/Shares-Mindes/week-04/) · [Project notes](week-04/README.md) · [Source code](week-04/)


- **Week 5 — Small Pieces Together**: publish collage stories, explore other people’s work and leave a thoughtful reply. [Open website](https://zixuanlydia.github.io/Shares-Mindes/week-05/) · [Explore stories](https://zixuanlydia.github.io/Shares-Mindes/week-05/community.html) · [Project notes](week-05/README.md)

Each week's project lives in its own folder, such as `week-03`. Future assignments can be added without replacing earlier work.


## Run locally


From this folder, run `python3 -m http.server 8000`, then visit `http://localhost:8000/week-03/`.


The weekly collage projects use materials generated in advance, with no live AI model call. Week 3 is browser-local. Week 4 keeps a local draft and uploads scene data and embedded images to Firebase only when the visitor saves to cloud or publishes a share. Shared snapshots are readable by anyone with the link; private drafts are not. Visitor creations are not uploaded to GitHub.

Memory Garden is the current final project. Its working website runs on Vercel, with server-side AI routes and Firebase for optional private account sync. The `final-project/source/` folder is a course submission snapshot; ongoing website updates come from the separate maintained Memory Garden repository. See the [final project documentation](final-project/README.md) for the demo, screenshots, source version, and local preview instructions.

