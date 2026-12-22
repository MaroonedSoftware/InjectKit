---
'injectkit': minor
---

Reject use of a scope after its parent container is disposed.

A scope that outlived its root kept handing out singletons that had already been disposed, or failed with an internal `AsyncDisposableStack already disposed` error. `get()`, `createScopedContainer()` and `override()` now throw on a scope once any container above it is disposed, and `hasRegistration()` returns `false`. Disposing such a scope still works and releases its own instances.

If you see this error after upgrading, dispose scopes before the root container, for example by letting in-flight requests finish before shutdown.
