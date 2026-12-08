# Changelog

## Unreleased

## 0.1.0 — 8 December 2026
First version: the app shell, the start of the 3D engine and the Avatar editor.
- Start page with **Play** and **Make**; installs to the Home Screen and works offline.
- Own WebGL engine: soft toon shading, shape generators (capsule with two radii, ellipsoid, rounded box,
  open cone, lathe), a 3D biped skeleton with standard bone names, and an orbit camera (drag, pinch, tap).
- A geometric avatar of 31 parts (body, face, hair, clothes), each fixed to a bone.
- **Play:** a test dance on the beat with pause, ½× / ¾× / 1× speed and Mirror.
- **Make:** an editor dock (left in landscape, bottom in portrait) with tabs. **Avatar** editor: tap a part on
  the avatar or pick it from the list, then change colour, size and position, show or hide it; left and right
  change together unless *Both sides* is off; reset a part or the whole avatar. Saved on the device
  (`dancemonkey.avatar.v1`). Moves, Songs, Routines and Stage tabs say what they will do.
- Storage catalogue, saved-data migrations and a headless smoke test (`tools/smoke_test.py`).
