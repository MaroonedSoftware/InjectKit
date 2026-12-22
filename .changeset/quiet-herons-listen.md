---
'injectkit': minor
---

Honor decorators when a registry is given its own `DefaultMetadataRegistry`.

Decorators always record on the process-global metadata registry, so `createRegistry(new DefaultMetadataRegistry())` ignored them: a `@Singleton()` class silently became transient, and explicit `deps` were lost. Decorated lifetimes, tokens and `deps` now apply to any class registered explicitly or listed in `autoRegisterDecorated`. Isolation is unchanged for `autoRegisterDecorated: true`, which still discovers only classes defined through that registry.

If you use an isolated registry, decorated lifetimes now take effect where they were previously ignored. Set a lifetime in the fluent API to override one.
