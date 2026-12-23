---
'injectkit': minor
---

Require exactly one creation strategy per registration.

`register(X)` without a `use...` call passed `build()` and only failed when `X` was first resolved. `build()` now rejects it, unless a build override supplies `X`. Calling a second strategy on the same registration, such as `useFactory()` after `useClass()`, silently ignored one of them and now throws immediately. To replace a registration, call `remove()` first or use a build override.
