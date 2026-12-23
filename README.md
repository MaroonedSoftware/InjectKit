# InjectKit

[![codecov](https://codecov.io/github/MaroonedSoftware/InjectKit/graph/badge.svg?token=suXBzveqVf)](https://codecov.io/github/MaroonedSoftware/InjectKit)

---

<p align="center">
  <strong>A lightweight, type-safe dependency injection container for TypeScript</strong>
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#installation">Installation</a> •
  <a href="#quick-start">Quick Start</a> •
  <a href="#browser-usage">Browser Usage</a> •
  <a href="#core-concepts">Core Concepts</a> •
  <a href="#api-reference">API Reference</a> •
  <a href="#disposal">Disposal</a> •
  <a href="#validation">Validation</a> •
  <a href="#testing">Testing</a> •
  <a href="#license">License</a>
</p>

---

## Features

- 🎯 **Type-safe** — Full TypeScript support with strong typing throughout
- 🪶 **Lightweight** — Minimal footprint with backwards-compatible reflection support
- 🔄 **Multiple lifetimes** — Singleton, transient, and scoped instance management
- 🏭 **Flexible registration** — Classes, factories, or existing instances
- 📦 **Collection support** — Register arrays and maps of implementations
- 🔍 **Validation** — Automatic detection of missing dependencies, circular dependencies, and captive scopes
- 🧪 **Test-friendly** — Easy mocking with scoped container overrides
- ♻️ **Disposable** — `await using` / `disposeAsync()` tears down owned resources in reverse order
- 🤖 **Agent-friendly** — Ships an [`llms.txt`](llms.txt) reference for LLMs and coding agents

## Using InjectKit with an LLM or coding agent

[`llms.txt`](llms.txt) is a dense, self-contained reference written for AI coding
assistants. It covers the full API, the required decorator setup, the rules that differ
from other DI containers, and a table mapping every error message to its cause and fix.

It ships inside the published package, so an agent working in a project that depends on
InjectKit can read it directly from disk with no network access:

```
node_modules/injectkit/llms.txt
```

Point your assistant at that path (or paste the file into context) before asking it to
write InjectKit code. Its behavioral claims are pinned by
[`tests/llms-claims.test.ts`](tests/llms-claims.test.ts), so the file cannot silently
drift from the implementation.

If you are contributing to InjectKit itself rather than using it, the equivalent file is
[`AGENTS.md`](AGENTS.md) at the repo root. It is read natively by Claude Code, Cursor,
Codex, and Copilot, and covers the source layout, the gotchas worth knowing before
changing resolution or lifetimes, and the checks a change has to pass.

## Installation

```bash
npm install injectkit
```

```bash
pnpm add injectkit
```

```bash
yarn add injectkit
```

## Requirements

- **Node.js** >= 22
- Existing `reflect-metadata` / `emitDecoratorMetadata` constructor injection remains supported
- Explicit dependency metadata with `@Injectable({ deps: [...] })` is supported and recommended for portability

## Quick Start

```typescript
import { Injectable, InjectKitRegistry } from 'injectkit';

// 1. Decorate your classes with @Injectable()
@Injectable()
class Logger {
  log(message: string) {
    console.log(`[LOG] ${message}`);
  }
}

@Injectable()
class UserService {
  constructor(private logger: Logger) {}

  createUser(name: string) {
    this.logger.log(`Creating user: ${name}`);
    return { id: crypto.randomUUID(), name };
  }
}

// 2. Create a registry and register your services
const registry = new InjectKitRegistry();
registry.register(Logger).useClass(Logger).asSingleton();
registry.register(UserService).useClass(UserService).asSingleton();

// 3. Build the container
const container = registry.build();

// 4. Resolve and use your services
const userService = container.get(UserService);
userService.createUser('Alice');
```

InjectKit now also supports explicit dependency metadata. This is useful for browser builds, bundlers, and codebases that prefer not to rely on emitted TypeScript metadata:

```typescript
@Injectable({ deps: [Logger] })
class UserService {
  constructor(private logger: Logger) {}
}
```

Explicit deps take priority when both explicit and reflected metadata are available, so projects can migrate gradually.

A subclass without its own constructor inherits its base class's dependencies. A subclass whose constructor takes parameters must be decorated itself (or declare `deps`), otherwise `build()` throws.

## Browser Usage

InjectKit also ships a browser-ready ESM build for direct `<script type="module">` usage.

```html
<script type="module">
  import { Injectable, InjectKitRegistry } from './vendor/injectkit.js';

  class Logger {
    log(message) {
      return `log:${message}`;
    }
  }

  Injectable()(Logger);

  class UserService {
    constructor(logger) {
      this.logger = logger;
    }
  }

  Injectable({ deps: [Logger] })(UserService);

  const registry = new InjectKitRegistry();
  registry.register(Logger).useClass(Logger).asSingleton();
  registry.register(UserService).useClass(UserService).asSingleton();
</script>
```

The npm package exposes the browser build as `injectkit/browser`.

## Core Concepts

### Registry

The **Registry** is where you configure your services before runtime. It validates all registrations when building the container.

```typescript
const registry = new InjectKitRegistry();

// Register services
registry.register(MyService).useClass(MyService).asSingleton();

// Check if registered
registry.isRegistered(MyService); // true

// Remove if needed
registry.remove(MyService);

// Build the container when ready
const container = registry.build();
```

### Container

The **Container** resolves and manages service instances at runtime. It injects dependencies from explicit `deps` metadata first, then falls back to legacy reflected constructor metadata.

```typescript
// Resolve a service with its configured dependencies
const service = container.get(MyService);

// The Container itself can be resolved for factory patterns
const resolvedContainer = container.get(Container);
```

### Noop Container

`InjectKitContainerNoop` is a null-object container that satisfies the same `Container` / `ScopedContainer` contract but holds no registrations. Every `get()` throws "not found", `override()` is a no-op, and `hasRegistration()` always returns `false`. It is handy as a safe default or placeholder where a real container is not yet wired up, and it mirrors the real container's disposal semantics (resolving, overriding, or scoping after `disposeAsync()` throws), except that its child scopes stay usable, since it has no instances to share with them.

```typescript
import { InjectKitContainerNoop } from 'injectkit';

const container = new InjectKitContainerNoop();
container.hasRegistration(MyService); // false
container.get(MyService); // throws: Registration for MyService not found
```

### Identifier

An **Identifier** is whatever you pass to `register()`, `get()`, and friends to refer to a service. It can be a class constructor, an abstract class, or a **Token** (a string or symbol). Using abstract classes and tokens lets you program to interfaces:

```typescript
// Abstract class as identifier
abstract class Repository {
  abstract find(id: string): Promise<Entity>;
}

// Concrete implementation
@Injectable()
class PostgresRepository extends Repository {
  async find(id: string) {
    /* ... */
  }
}

// Register abstract → concrete mapping
registry.register(Repository).useClass(PostgresRepository).asSingleton();

// Resolve using the abstract class
const repo = container.get(Repository); // Returns PostgresRepository
```

String and symbol tokens are useful for nominal contracts where there is no class to point at:

```typescript
const LOGGER = Symbol('LOGGER');
registry.register(LOGGER).useClass(ConsoleLogger).asSingleton();
const logger = container.get<Logger>(LOGGER);
```

### Lifetimes

InjectKit supports three lifetime strategies:

| Lifetime      | Behavior                                          |
| ------------- | ------------------------------------------------- |
| **Singleton** | One instance shared across the entire application |
| **Transient** | New instance created on every `get()` call        |
| **Scoped**    | One instance per scope, shared within that scope  |

```typescript
registry.register(ConfigService).useClass(ConfigService).asSingleton();
registry.register(RequestId).useClass(RequestId).asScoped();
registry.register(TempCalculation).useClass(TempCalculation).asTransient();
```

Because a singleton is cached at the root and outlives every scope, its
dependencies are always resolved from the **root** container, even when the
first `get()` that constructs it comes from a scope. A singleton therefore never
captures a scope's instances or its per-scope `override()` values. A singleton
that would hold a scoped registration is rejected at `build()` time; see
[Captive Dependencies](#captive-dependencies).

## API Reference

### Registration Methods

#### `useClass(constructor)`

Register a service using its constructor. Constructor dependencies are resolved from explicit `@Injectable({ deps: [...] })` metadata first, then from legacy reflected metadata when explicit deps are absent.

```typescript
@Injectable()
class EmailService {
  constructor(
    private config: ConfigService,
    private logger: Logger,
  ) {}
}

registry.register(EmailService).useClass(EmailService).asSingleton();
```

For explicit, portable metadata:

```typescript
@Injectable({ deps: [ConfigService, Logger] })
class EmailService {
  constructor(
    private config: ConfigService,
    private logger: Logger,
  ) {}
}
```

#### `useFactory(factory)`

Register a service using a factory function. Useful for complex initialization or third-party libraries.

```typescript
registry
  .register(DatabaseConnection)
  .useFactory(container => {
    const config = container.get(ConfigService);
    return new DatabaseConnection({
      host: config.dbHost,
      port: config.dbPort,
    });
  })
  .asSingleton();
```

#### `useInstance(instance)`

Register an existing object instance directly. Always behaves as a singleton.

```typescript
const config = new ConfigService({ env: 'production' });
registry.register(ConfigService).useInstance(config);
```

#### `useValue(value)`

Register an arbitrary value, including primitives, falsy values, and `undefined`. Like `useInstance`, always behaves as a singleton regardless of any lifetime call, and the container never disposes it.

```typescript
registry.register<number>('retryCount').useValue(3);
registry.register<string | undefined>('apiKey').useValue(undefined);
```

`registry.registerValue(token, value)` is shorthand for the same thing when the token is a string or symbol:

```typescript
registry.registerValue('retryCount', 3);
```

Prefer `useValue` over `useInstance` for anything that is not an object instance: `useInstance` is typed for instances, so primitives and falsy values belong here.

#### `useArray(constructor)`

Register a collection of implementations. Useful for plugin systems or strategy patterns.

```typescript
// Handler implementations
@Injectable()
class JsonHandler extends Handler {
  /* ... */
}

@Injectable()
class XmlHandler extends Handler {
  /* ... */
}

// Array container
@Injectable()
class Handlers extends Array<Handler> {}

// Registration
registry.register(JsonHandler).useClass(JsonHandler).asSingleton();
registry.register(XmlHandler).useClass(XmlHandler).asSingleton();
registry.register(Handlers).useArray(Handlers).push(JsonHandler).push(XmlHandler);

// Usage
const handlers = container.get(Handlers);
handlers.forEach(h => h.handle(data));
```

#### `useMap(constructor)`

Register a keyed collection of implementations.

```typescript
@Injectable()
class ProcessorMap extends Map<string, Processor> {}

registry.register(ProcessorMap).useMap(ProcessorMap).set('fast', FastProcessor).set('accurate', AccurateProcessor);

// Usage
const processors = container.get(ProcessorMap);
const processor = processors.get('fast');
```

### Container Methods

#### `get<T>(token): T`

Resolves an instance of the specified type.

```typescript
const service = container.get(MyService);
```

#### `hasRegistration<T>(token): boolean`

Checks if a service has a registration with the container.

```typescript
container.hasRegistration(MyService); // true
container.hasRegistration(UnregisteredService); // false
```

#### `createScopedContainer(): ScopedContainer`

Creates a child container for scoped instance management.

```typescript
const requestScope = container.createScopedContainer();
const requestService = requestScope.get(RequestScopedService);
```

#### `override<T>(token, instance): void`

Overrides a registration within a scoped container. Perfect for testing.

```typescript
const testScope = container.createScopedContainer();

// Override with a mock
testScope.override(EmailService, {
  send: vi.fn().mockResolvedValue(true),
} as EmailService);

// Tests use the mock
const service = testScope.get(NotificationService);
```

A scope-level override is **not** visible to singletons. Singletons build from the
root container, so they never pick up a scope's substitutions. To stub a
singleton's dependency, override on the root container instead:

```typescript
container.override(EmailService, mockEmailService);
```

#### `disposeAsync(): Promise<void>`

Disposes the disposable instances the container created, in reverse creation order. Also available as `[Symbol.asyncDispose]()`, so a container or scope works with `await using`. See [Disposal](#disposal) for the ownership contract.

```typescript
await container.disposeAsync();
```

### Registry Methods

#### `register<T>(token): RegistrationType<T>`

Starts a registration chain for a service.

#### `registerValue<T>(token, value): Registry`

Registers a value (primitive, object, `undefined`, etc.) under a string or symbol token. Always behaves as a singleton.

```typescript
registry.registerValue('env', { mode: 'production' });
registry.registerValue('retryCount', 0);
```

For class-keyed factory or constructor registrations, use the fluent `register(...).useFactory(...)` / `useClass(...)` chain.

#### `remove<T>(token): void`

Removes a registration from the registry.

#### `isRegistered<T>(token): boolean`

Checks if a service is already registered.

#### `build(options?): Container`

Builds the container, validating all registrations.

```typescript
const container = registry.build({
  autoRegisterDecorated: true,
  overrides: [{ token: Logger, useClass: TestLogger, lifetime: 'singleton' }],
});
```

The container is a snapshot of the registry. Later changes, including `push()` or `set()` on a collection, only affect containers built afterwards.

Pass an array of classes to `autoRegisterDecorated` to limit auto-registration to a known allowlist instead of every decorated class loaded in the process:

```typescript
const container = registry.build({
  autoRegisterDecorated: [Logger, UserService],
});
```

### Decorators

Decorators can be used in the legacy style:

```typescript
@Injectable()
class UserService {
  constructor(private logger: Logger) {}
}
```

They can also declare constructor dependencies and default lifetimes:

```typescript
@Singleton({ deps: [Logger] })
class UserService {
  constructor(private logger: Logger) {}
}
```

Use `@Provider(token)` when a decorated class should satisfy another token during auto-registration:

```typescript
const LOGGER = Symbol('LOGGER');

@Provider(LOGGER)
@Singleton()
class ConsoleLogger {}
```

## Scoped Containers

Scoped containers enable request-scoped or unit-of-work patterns:

```typescript
@Injectable()
class RequestContext {
  readonly requestId = crypto.randomUUID();
  readonly startTime = Date.now();
}

registry.register(RequestContext).useClass(RequestContext).asScoped();

// Per-request handling
app.use((req, res, next) => {
  const scope = container.createScopedContainer();

  // Same RequestContext instance throughout this request
  const ctx = scope.get(RequestContext);
  req.scope = scope;

  next();
});
```

### Scope Hierarchy

Scoped containers inherit instances from parent scopes:

```typescript
const root = registry.build();
const scope1 = root.createScopedContainer();
const scope2 = scope1.createScopedContainer();

// Instance created in scope1 is visible in scope2
const instance1 = scope1.get(ScopedService);
const instance2 = scope2.get(ScopedService);
console.log(instance1 === instance2); // true
```

## Disposal

Containers and scopes implement [`AsyncDisposable`](https://github.com/tc39/proposal-explicit-resource-management), so they can release the resources they created. A container disposes any instance it constructed that implements `[Symbol.asyncDispose]` or `[Symbol.dispose]`, tearing them down in **reverse creation order** (so a service is disposed before the dependencies it was built from).

```typescript
@Injectable()
class DbConnection {
  async [Symbol.asyncDispose]() {
    await this.pool.end();
  }
}

registry.register(DbConnection).useClass(DbConnection).asSingleton();

// Explicit disposal
const container = registry.build();
const db = container.get(DbConnection);
await container.disposeAsync(); // db's [Symbol.asyncDispose] runs

// Or with `await using` — disposed automatically at the end of the block
{
  await using container = registry.build();
  container.get(DbConnection);
} // disposed here
```

### What gets disposed

| Registration                                | Disposed?                                        |
| ------------------------------------------- | ------------------------------------------------ |
| `useClass` / `useFactory` (container-built) | ✅ if it implements a dispose protocol           |
| `useInstance` / `useValue` / overrides      | ❌ caller owns the instance                      |
| Transient                                   | ❌ never tracked — the caller owns each instance |

A factory that returns an existing service, such as `useFactory(c => c.get(Database))`, is an alias and does not take ownership. The instance is disposed once, by the container that already owns it, and an aliased `useInstance` / `useValue` / override value is still left to the caller.

Detection is protocol-based: a service opts in by implementing `[Symbol.asyncDispose]` (async) or `[Symbol.dispose]` (sync). A bare `dispose()` method is not enough.

### Scopes and disposal

Disposing a scope releases only that scope's scoped instances — it never bubbles up to parent singletons. Disposing the root releases singletons but does **not** reach into child scopes you created, so dispose each scope at the end of its unit of work.

```typescript
const root = registry.build();
const scope = root.createScopedContainer();
scope.get(RequestContext);

await scope.disposeAsync(); // scoped instances disposed; root singletons untouched
await root.disposeAsync(); // singletons disposed
```

Disposal is idempotent: concurrent `disposeAsync()` calls all wait for the same disposal, and later calls do nothing. A service's own disposer should not dispose the container that owns it, because waiting for it can deadlock. After a container is disposed, calling `get()` or `createScopedContainer()` on it throws, and so does calling them on any scope below it, since those scopes share its instances. Such scopes can still be disposed to release their own instances.

## Validation

InjectKit validates your dependency graph when calling `build()`:

### Missing Dependencies

```typescript
@Injectable({ deps: [DatabaseService] })
class UserService {
  constructor(private db: DatabaseService) {} // Not registered!
}

registry.register(UserService).useClass(UserService).asSingleton();
registry.build(); // ❌ Error: Missing dependencies for UserService: DatabaseService
```

### Circular Dependencies

```typescript
@Injectable({ deps: [ServiceB] })
class ServiceA {
  constructor(private b: ServiceB) {}
}

@Injectable({ deps: [ServiceA] })
class ServiceB {
  constructor(private a: ServiceA) {}
}

registry.register(ServiceA).useClass(ServiceA).asSingleton();
registry.register(ServiceB).useClass(ServiceB).asSingleton();
registry.build(); // ❌ Error: Circular dependency found: ServiceA -> ServiceB -> ServiceA
```

Factories and injected `Container`s resolve by hand, so `build()` cannot see cycles through them. Those are reported when the service is resolved:

```typescript
registry.register('a').useFactory(c => ({ b: c.get('b') }));
registry.register('b').useFactory(c => ({ a: c.get('a') }));
registry.build().get('a'); // ❌ Error: Circular dependency found while resolving: a -> b -> a
```

To break a cycle, inject `Container` and resolve the other service when it is first used, not in the factory or constructor.

### Captive Dependencies

A singleton is created once and cached at the root container, so anything it
holds lives just as long. If that dependency is `scoped`, the singleton freezes
whichever scope's instance it saw first: every later scope silently shares it,
and it keeps being used after its originating scope is disposed.

```typescript
@Injectable({ deps: [RequestContext] })
class CacheService {
  constructor(private context: RequestContext) {}
}

registry.register(RequestContext).useClass(RequestContext).asScoped();
registry.register(CacheService).useClass(CacheService).asSingleton();
registry.build();
// ❌ Error: Captive dependency: singleton CacheService depends on scoped RequestContext:
// CacheService -> RequestContext. A singleton outlives every scope, so it would capture
// one scope's instance and keep using it after that scope is disposed.
// Make RequestContext a singleton, or CacheService scoped.
```

The check follows transient links too, so an indirectly captured scope is
reported with the full path (`CacheService -> Helper -> RequestContext`).
Depending on a **transient** is allowed: the transient is simply created once
from the root container and shared for the singleton's lifetime.

Factory registrations resolve through the container by hand and declare no
dependencies, so a `useFactory` that reaches for a scoped service cannot be
validated here. Singleton factories are handed the root container, which keeps
them from capturing a scope by accident. The scoped instance they get is then
cached on the root, so enable [scope validation](#scope-validation) to catch it.

### Scope Validation

A scoped service resolved from the root container is cached there, and every scope
that has not created its own inherits it. In a server, that can leak one request's
state into another. Pass `validateScopes` to make it an error:

```typescript
const container = registry.build({ validateScopes: true });

container.get(RequestContext);
// ❌ Error: Cannot resolve scoped RequestContext from the root container: every scope would share the instance.

container.createScopedContainer().get(RequestContext); // ✅
```

Unlike the checks above, this one runs in `get()`, so it also catches singleton
factories and singletons that resolve a scoped service through an injected
`Container`. Values set with `override()` on the root are still allowed. The option
is off by default and recommended for servers.

### Creation Strategies

Each registration takes exactly one creation strategy. `build()` rejects a registration with none, and calling a second one throws immediately:

```typescript
registry.register(Logger);
registry.build(); // ❌ Error: Invalid registration for Logger: no creation strategy.

const registration = registry.register(Clock);
registration.useClass(SystemClock);
registration.useFactory(() => new SystemClock());
// ❌ Error: Invalid registration for Clock: useFactory() was called after useClass().
```

To replace a registration, call `remove()` first or use a build override.

### Missing Dependency Metadata

```typescript
@Injectable()
class MissingDepsService {
  constructor(private dep: SomeDependency) {}
}

registry.register(MissingDepsService).useClass(MissingDepsService).asSingleton();
registry.build();
// ❌ Error: Service dependency metadata unavailable: MissingDepsService.
// Declare deps with @Injectable({ deps: [...] }) or enable legacy reflection metadata.
```

## Testing

InjectKit makes testing easy with scoped overrides:

```typescript
import { describe, it, expect, beforeEach } from 'vitest';

describe('UserService', () => {
  let scope: ScopedContainer;
  let mockDb: DatabaseService;

  beforeEach(() => {
    scope = container.createScopedContainer();

    mockDb = {
      query: vi.fn().mockResolvedValue([{ id: '1', name: 'Test' }]),
    } as unknown as DatabaseService;

    scope.override(DatabaseService, mockDb);
  });

  it('should fetch users', async () => {
    const userService = scope.get(UserService);
    const users = await userService.getUsers();

    expect(users).toHaveLength(1);
    expect(mockDb.query).toHaveBeenCalled();
  });
});
```

## TypeScript Configuration

Recommended `tsconfig.json` settings:

For legacy reflected constructor injection:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "strict": true
  }
}
```

For explicit deps, `emitDecoratorMetadata` is optional:

```typescript
@Injectable({ deps: [Logger] })
class UserService {
  constructor(private logger: Logger) {}
}
```

You can mix both styles while migrating. Explicit deps win when both are present.

## License

MIT
