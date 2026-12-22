---
'injectkit': patch
---

Report undefined dependencies clearly.

An `undefined` entry in `deps`, usually caused by a circular import, made `build()` crash with `Cannot read properties of undefined (reading 'name')`. It now throws `Undefined dependency for X: constructor parameter 2 of X is undefined`, with a hint about the likely cause. Undefined `push()` and `set()` items are reported the same way, and `get(undefined)` reports a missing registration instead of crashing.
