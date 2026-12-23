---
'injectkit': minor
---

Add an opt-in `validateScopes` build option.

A scoped service resolved from the root container is cached there and inherited by every scope that has not created its own, which can leak one request's state into another. With `registry.build({ validateScopes: true })`, `get()` throws instead. This also catches singleton factories, and singletons holding an injected `Container`, that resolve a scoped service, which `build()` cannot see. The option is off by default, so existing behavior is unchanged.
