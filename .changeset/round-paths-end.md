---
'injectkit': minor
---

Report cycles through factories instead of overflowing the stack.

A cycle through `useFactory` or an injected `Container` is invisible to `build()`, and resolving it failed with `Maximum call stack size exceeded`. `get()` now throws `Circular dependency found while resolving: a -> b -> a`. Resolving the other service lazily, after construction, still works. A factory or constructor that resolves its own identifier from the same container is now always rejected, even if the recursion would eventually have stopped.
