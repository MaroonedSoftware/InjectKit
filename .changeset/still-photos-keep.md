---
'injectkit': patch
---

Isolate built containers from later registry changes.

Calling `push()` or `set()` on a collection registration after `build()` changed the container that had already been built, without validation, so it could fail at `get()` with an unregistered item. A container is now a snapshot, and later changes only affect containers built afterwards.
