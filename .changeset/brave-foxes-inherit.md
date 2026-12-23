---
'injectkit': minor
---

Fix constructor dependencies of subclasses.

**A subclass no longer borrows dependencies that do not match its constructor.** An undecorated subclass with its own constructor parameters silently received its base class's dependencies, so parameters arrived as `undefined` or as the wrong type. `build()` now throws `Service dependency metadata unavailable` for it. If you see this after upgrading, decorate the subclass with `@Injectable()` or declare its `deps`. This includes subclasses that worked only because their parameters happened to match the base class's.

**Inherited explicit `deps` take priority over emitted types.** An `@Injectable()` subclass without its own constructor ignored `deps` declared on its base class and used the base's emitted parameter types instead, typically failing with `Missing dependencies for X: Object`.
