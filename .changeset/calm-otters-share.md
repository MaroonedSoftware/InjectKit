---
'injectkit': patch
---

Fix disposal of aliased services and cycle detection in `build()`.

**Aliases no longer dispose instances they do not own.** A factory that returns an existing service, such as `useFactory(c => c.get(Database))`, was treated as having created it. A scoped alias therefore disposed the root singleton when its scope ended, a singleton alias disposed it twice, and an alias of a `useInstance` value disposed an object the caller owns. Each instance is now disposed once, by its original owner, and caller-supplied instances are left alone.

**Cycle detection reports every cycle, in linear time.** When a registration outside a cycle led into it, `build()` overflowed the stack instead of naming the cycle. Shared dependencies were also re-walked once per path, making `build()` exponentially slow on layered graphs.
