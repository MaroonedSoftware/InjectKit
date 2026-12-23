# injectkit

## 1.8.0

### Minor Changes

- b6a060f: Fix constructor dependencies of subclasses.

  **A subclass no longer borrows dependencies that do not match its constructor.** An undecorated subclass with its own constructor parameters silently received its base class's dependencies, so parameters arrived as `undefined` or as the wrong type. `build()` now throws `Service dependency metadata unavailable` for it. If you see this after upgrading, decorate the subclass with `@Injectable()` or declare its `deps`. This includes subclasses that worked only because their parameters happened to match the base class's.

  **Inherited explicit `deps` take priority over emitted types.** An `@Injectable()` subclass without its own constructor ignored `deps` declared on its base class and used the base's emitted parameter types instead, typically failing with `Missing dependencies for X: Object`.

- dff7e71: Require exactly one creation strategy per registration.

  `register(X)` without a `use...` call passed `build()` and only failed when `X` was first resolved. `build()` now rejects it, unless a build override supplies `X`. Calling a second strategy on the same registration, such as `useFactory()` after `useClass()`, silently ignored one of them and now throws immediately. To replace a registration, call `remove()` first or use a build override.

- bbfa457: Honor decorators when a registry is given its own `DefaultMetadataRegistry`.

  Decorators always record on the process-global metadata registry, so `createRegistry(new DefaultMetadataRegistry())` ignored them: a `@Singleton()` class silently became transient, and explicit `deps` were lost. Decorated lifetimes, tokens and `deps` now apply to any class registered explicitly or listed in `autoRegisterDecorated`. Isolation is unchanged for `autoRegisterDecorated: true`, which still discovers only classes defined through that registry.

  If you use an isolated registry, decorated lifetimes now take effect where they were previously ignored. Set a lifetime in the fluent API to override one.

- 9f17692: Report cycles through factories instead of overflowing the stack.

  A cycle through `useFactory` or an injected `Container` is invisible to `build()`, and resolving it failed with `Maximum call stack size exceeded`. `get()` now throws `Circular dependency found while resolving: a -> b -> a`. Resolving the other service lazily, after construction, still works. A factory or constructor that resolves its own identifier from the same container is now always rejected, even if the recursion would eventually have stopped.

- c0a0e48: Reject use of a scope after its parent container is disposed.

  A scope that outlived its root kept handing out singletons that had already been disposed, or failed with an internal `AsyncDisposableStack already disposed` error. `get()`, `createScopedContainer()` and `override()` now throw on a scope once any container above it is disposed, and `hasRegistration()` returns `false`. Disposing such a scope still works and releases its own instances.

  If you see this error after upgrading, dispose scopes before the root container, for example by letting in-flight requests finish before shutdown.

- 580f702: Add an opt-in `validateScopes` build option.

  A scoped service resolved from the root container is cached there and inherited by every scope that has not created its own, which can leak one request's state into another. With `registry.build({ validateScopes: true })`, `get()` throws instead. This also catches singleton factories, and singletons holding an injected `Container`, that resolve a scoped service, which `build()` cannot see. The option is off by default, so existing behavior is unchanged.

### Patch Changes

- 83138db: Fix disposal of aliased services and cycle detection in `build()`.

  **Aliases no longer dispose instances they do not own.** A factory that returns an existing service, such as `useFactory(c => c.get(Database))`, was treated as having created it. A scoped alias therefore disposed the root singleton when its scope ended, a singleton alias disposed it twice, and an alias of a `useInstance` value disposed an object the caller owns. Each instance is now disposed once, by its original owner, and caller-supplied instances are left alone.

  **Cycle detection reports every cycle, in linear time.** When a registration outside a cycle led into it, `build()` overflowed the stack instead of naming the cycle. Shared dependencies were also re-walked once per path, making `build()` exponentially slow on layered graphs.

- 0a8c615: Report undefined dependencies clearly.

  An `undefined` entry in `deps`, usually caused by a circular import, made `build()` crash with `Cannot read properties of undefined (reading 'name')`. It now throws `Undefined dependency for X: constructor parameter 2 of X is undefined`, with a hint about the likely cause. Undefined `push()` and `set()` items are reported the same way, and `get(undefined)` reports a missing registration instead of crashing.

- d518d39: Accept primitives in override types.

  `registry.build({ overrides: [{ token: 'PORT', useValue: 3000 }] })` and `container.override('PORT', 3000)` worked at runtime but were type errors, even though the same values were accepted by `registerValue()` and `useValue()`. Both now take any value of the identifier's type.

- 5a16c6d: Make concurrent `disposeAsync()` calls wait for the same disposal.

  A second call made while disposal was still running resolved immediately, so a caller could continue, or exit the process, before resources were released. Concurrent calls now wait for the disposal in progress and share its outcome, including a failure. Calls made after it settles are still no-ops, and a service whose disposer directly disposes its own container still does not block.

- 2583ae9: Isolate built containers from later registry changes.

  Calling `push()` or `set()` on a collection registration after `build()` changed the container that had already been built, without validation, so it could fail at `get()` with an unregistered item. A container is now a snapshot, and later changes only affect containers built afterwards.

## 1.7.1

### Patch Changes

- 48c5bf9: Expose `useValue` on the public `RegistrationType` interface and return a `ScopedContainer` from `build()`.

  Both were already supported at runtime but missing from the published types, so `registry.register(TOKEN).useValue(v)` and `container.override(Dep, stub)` on the root container were type errors for consumers, despite both being documented. Adds a `test:types` script that type-checks `tests/` alongside `src/`, which is what surfaced the gap.

- d3f4baa: Expand the shipped `llms.txt` reference to cover the whole public API: `useArray`/`useMap` collections, the `injectkit/browser` build and why it needs explicit `deps`, a full disposal section with the what-gets-disposed table and the dispose-protocol requirement, and the `MetadataRegistry` exports used to isolate auto-registration. Adds the three disposed-container error messages to the error table.

## 1.7.0

### Minor Changes

- cc43e51: Fix singletons capturing the scope that constructed them, and reject captive dependencies at build time.

  **Singletons now resolve their dependencies from the root container.** Previously a
  singleton was cached at the root but built its dependencies through whichever container
  called `get()` first. A singleton constructed from inside a scope would permanently
  capture that scope's instances and its per-scope `override()` values, then keep using
  them after the scope was disposed. Singleton factories are handed the root container for
  the same reason.

  **`build()` now rejects a singleton that depends on a scoped registration**, following
  transient links so indirect captures are reported with the full path. Depending on a
  transient is still allowed. Factory registrations declare no dependencies, so a
  `useFactory` reaching for a scoped service is not covered by this check.

  Both changes affect existing behavior: a graph that previously built and ran (while
  silently capturing a scope) may now throw at `build()`, and a singleton that resolved a
  scope-local `override()` will now see the root registration. Both cases were bugs rather
  than supported behavior, so this ships as a minor rather than a major.

### Patch Changes

- 0af1b49: Add `llms.txt`, a self-contained reference for LLMs and coding agents, and ship it in the
  published package at `node_modules/injectkit/llms.txt`.

  It covers the full public API, the decorator/toolchain setup that constructor injection
  silently depends on, the eight rules where InjectKit differs from other DI containers
  (transient default, always-singleton `useValue`/`useInstance`, build-time validation,
  captive dependencies, singleton root resolution, scope caching, disposal ownership), and
  a table mapping every error message to its cause and fix.

  Its behavioral claims are pinned by `tests/llms-claims.test.ts` so the file cannot drift
  from the implementation.

## 1.6.0

### Minor Changes

- 0d30217: Add `InjectKitContainerNoop`, a null-object container that satisfies the `Container` / `ScopedContainer` contract with no registrations, and tighten disposed-state error handling so overriding a disposed container throws.

## 1.5.0

### Minor Changes

- 58ac9b0: Add disposal support to containers and scopes. `Container` now implements `AsyncDisposable`, exposing `disposeAsync()` and `[Symbol.asyncDispose]()` for use with `await using`. Disposal releases the disposable instances the container itself created — singletons on the root, scoped instances per scope — in reverse creation order. Instances supplied via `useInstance`/`useValue`/overrides and transient instances are left untouched. After disposal, resolving from or scoping a container throws.

## 1.4.2

### Patch Changes

- 7626a14: Resolve `Container` to the scope performing the lookup instead of always returning the root. Auto-registered `Container` is now transient, so `scoped.get(Container)` returns `scoped` rather than the root container it was created from.

## 1.4.1

### Patch Changes

- 58e87dd: Fix `useArray` and `useMap` so the returned registration carries the element / key / value types through correctly when the call is stored in a variable. Previously the return type leaned on a phantom generic that fell back to `unknown` once it was used outside a single chained expression, making `push()` and `set()` mistyped at the call site.

## 1.4.0

### Minor Changes

- 6948fd7: Clarify the runtime type system by splitting `Identifier<T>` (anything passed to `register`, `get`, `override`, etc.) from `Token` (= `string | symbol` for nominal contracts). The fluent registration builder gains a new `useValue` method via `registerValue`, which now accepts primitives, falsy values, and `undefined` under string or symbol tokens. `useInstance` and `ScopedContainer.override` are scoped to object instances; reach for `registerValue` when registering primitives.

  A new `formatIdentifier` helper is exported from the package root for diagnostics that need to render arbitrary identifiers.

  New exports: `Identifier<T>`, `Token`, `Instance<T>`, `InstanceOrValue<T>`, `InjectKitNotSet`, `formatIdentifier`.
