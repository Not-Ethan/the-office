# Demo

This is the real application driven by scripted hook events, not a live model session. Three agents appear; the player approaches the main office and reads its reply. No model API key is needed.

```sh
npm run serve
# In a second terminal:
npm run mock
```

Open http://localhost:4319 and use WASD or arrows to walk. See `docs/INSTALL.md` for optional real-session integration. This is a local, single-player prototype. Keep it on loopback; it is not a hosted multi-user service.
