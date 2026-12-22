import { describe, it, expect, beforeEach } from 'vitest';
import { InjectKitRegistry, Injectable, Container } from '../src/index.js';

// Test fixtures
@Injectable()
class DatabaseService {
  connect() {
    return 'connected';
  }
}

@Injectable()
class LoggerService {
  log(message: string) {
    return `logged: ${message}`;
  }
}

@Injectable()
class UserService {
  constructor(
    public db: DatabaseService,
    public logger: LoggerService,
  ) {}

  createUser(name: string) {
    this.logger.log(`Creating user ${name}`);
    return { name, db: this.db.connect() };
  }
}

@Injectable()
class RequestScopedService {
  public readonly id = Math.random().toString(36).substring(7);
}

@Injectable()
class TransientService {
  public readonly id = Math.random().toString(36).substring(7);
}

// Array and Map collection fixtures
@Injectable()
class HandlerArray extends Array<AbstractHandler> {}

abstract class AbstractHandler {
  abstract handle(data: string): string;
}

@Injectable()
class JsonHandler extends AbstractHandler {
  handle(data: string) {
    return `json: ${data}`;
  }
}

@Injectable()
class XmlHandler extends AbstractHandler {
  handle(data: string) {
    return `xml: ${data}`;
  }
}

@Injectable()
class ProcessorMap extends Map<string, AbstractProcessor> {}

abstract class AbstractProcessor {
  abstract process(input: number): number;
}

@Injectable()
class DoubleProcessor extends AbstractProcessor {
  process(input: number) {
    return input * 2;
  }
}

@Injectable()
class SquareProcessor extends AbstractProcessor {
  process(input: number) {
    return input * input;
  }
}

describe('InjectKitContainer', () => {
  let registry: InjectKitRegistry;

  beforeEach(() => {
    registry = new InjectKitRegistry();
  });

  describe('get', () => {
    it('should resolve a simple service', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const db = container.get(DatabaseService);
      expect(db.connect()).toBe('connected');
    });

    it('should resolve service with dependencies', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      registry.register(LoggerService).useClass(LoggerService).asSingleton();
      registry.register(UserService).useClass(UserService).asSingleton();
      const container = registry.build();
      const userService = container.get(UserService);
      const result = userService.createUser('Alice');
      expect(result).toEqual({ name: 'Alice', db: 'connected' });
    });

    it('should throw when service is not registered', () => {
      const container = registry.build();
      expect(() => container.get(DatabaseService)).toThrow('Registration for DatabaseService not found');
    });

    it('should allow resolving Container itself', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const resolvedContainer = container.get(Container);
      expect(resolvedContainer).toBe(container);
    });

    it('should resolve Container to the scope performing the lookup', () => {
      const container = registry.build();
      const scoped = container.createScopedContainer();
      expect(scoped.get(Container)).toBe(scoped);
      expect(container.get(Container)).toBe(container);
    });

    it('should resolve string tokens', () => {
      registry.register('database').useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const db = container.get<DatabaseService>('database');
      expect(db.connect()).toBe('connected');
    });
  });

  describe('hasRegistration', () => {
    it('should return true if the service has a registration', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      expect(container.hasRegistration(DatabaseService)).toBe(true);
    });

    it('should return false if the service does not have a registration', () => {
      const container = registry.build();
      expect(container.hasRegistration(DatabaseService)).toBe(false);
    });
  });

  describe('singleton lifetime', () => {
    it('should return the same instance for singletons', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const instance1 = container.get(DatabaseService);
      const instance2 = container.get(DatabaseService);
      expect(instance1).toBe(instance2);
    });

    it('should share singleton across scoped containers', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const scoped = container.createScopedContainer();
      const instance1 = container.get(DatabaseService);
      const instance2 = scoped.get(DatabaseService);
      expect(instance1).toBe(instance2);
    });

    it('should store singleton in root container when created from scoped', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const scoped = container.createScopedContainer();
      // First resolve from scoped container
      const scopedInstance = scoped.get(DatabaseService);
      // Then resolve from root - should be the same
      const rootInstance = container.get(DatabaseService);
      expect(scopedInstance).toBe(rootInstance);
    });
  });

  describe('transient lifetime', () => {
    it('should return new instance each time for transients', () => {
      registry.register(TransientService).useClass(TransientService).asTransient();
      const container = registry.build();
      const instance1 = container.get(TransientService);
      const instance2 = container.get(TransientService);
      expect(instance1).not.toBe(instance2);
      expect(instance1.id).not.toBe(instance2.id);
    });

    it('should create new instances in scoped containers too', () => {
      registry.register(TransientService).useClass(TransientService).asTransient();
      const container = registry.build();
      const scoped = container.createScopedContainer();
      const instance1 = container.get(TransientService);
      const instance2 = scoped.get(TransientService);
      expect(instance1).not.toBe(instance2);
    });
  });

  describe('scoped lifetime', () => {
    it('should return same instance within the same scope', () => {
      registry.register(RequestScopedService).useClass(RequestScopedService).asScoped();
      const container = registry.build();
      const scoped = container.createScopedContainer();
      const instance1 = scoped.get(RequestScopedService);
      const instance2 = scoped.get(RequestScopedService);
      expect(instance1).toBe(instance2);
    });

    it('should return different instances for different scopes', () => {
      registry.register(RequestScopedService).useClass(RequestScopedService).asScoped();
      const container = registry.build();
      const scope1 = container.createScopedContainer();
      const scope2 = container.createScopedContainer();
      const instance1 = scope1.get(RequestScopedService);
      const instance2 = scope2.get(RequestScopedService);
      expect(instance1).not.toBe(instance2);
      expect(instance1.id).not.toBe(instance2.id);
    });

    it('should inherit scoped instances from parent scope', () => {
      registry.register(RequestScopedService).useClass(RequestScopedService).asScoped();
      const container = registry.build();
      const parentScope = container.createScopedContainer();
      const childScope = parentScope.createScopedContainer();
      // Create in parent first
      const parentInstance = parentScope.get(RequestScopedService);
      // Child should get parent's instance
      const childInstance = childScope.get(RequestScopedService);
      expect(parentInstance).toBe(childInstance);
    });

    it('should not share scoped instances with sibling scopes', () => {
      registry.register(RequestScopedService).useClass(RequestScopedService).asScoped();
      const container = registry.build();
      const scope1 = container.createScopedContainer();
      const scope2 = container.createScopedContainer();
      scope1.get(RequestScopedService);
      scope2.get(RequestScopedService);
      expect(scope1.get(RequestScopedService).id).not.toBe(scope2.get(RequestScopedService).id);
    });
  });

  describe('createScopedContainer', () => {
    it('should create a child container', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const scoped = container.createScopedContainer();
      expect(scoped).toBeDefined();
      expect(scoped).not.toBe(container);
    });

    it('should allow nested scopes', () => {
      registry.register(RequestScopedService).useClass(RequestScopedService).asScoped();
      const container = registry.build();
      const level1 = container.createScopedContainer();
      const level2 = level1.createScopedContainer();
      const level3 = level2.createScopedContainer();

      // Create at level 1
      const level1Instance = level1.get(RequestScopedService);
      // All child scopes should see it
      expect(level2.get(RequestScopedService)).toBe(level1Instance);
      expect(level3.get(RequestScopedService)).toBe(level1Instance);
    });
  });

  describe('override', () => {
    it('should override a registration with a new instance', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const scoped = container.createScopedContainer();

      const mockDb = {
        connect: () => 'mock-connected',
      } as DatabaseService;

      scoped.override(DatabaseService, mockDb);
      expect(scoped.get(DatabaseService)).toBe(mockDb);
      expect(scoped.get(DatabaseService).connect()).toBe('mock-connected');
    });

    it('should make overridden service available in scoped container', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      const container = registry.build();
      const scoped = container.createScopedContainer();

      // Get original from root first
      const originalDb = container.get(DatabaseService);

      const mockDb = {
        connect: () => 'mock-connected',
      } as DatabaseService;

      scoped.override(DatabaseService, mockDb);
      // Scoped container returns the mock
      expect(scoped.get(DatabaseService).connect()).toBe('mock-connected');
      // Original instance is still the same object
      expect(originalDb.connect()).toBe('connected');
    });
  });

  describe('factory-based resolution', () => {
    it('should resolve using factory function', () => {
      registry
        .register(DatabaseService)
        .useFactory(() => {
          const db = new DatabaseService();
          return db;
        })
        .asSingleton();
      const container = registry.build();
      expect(container.get(DatabaseService).connect()).toBe('connected');
    });

    it('should provide container to factory', () => {
      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      registry
        .register(UserService)
        .useFactory(c => {
          const db = c.get(DatabaseService);
          const logger = {
            log: () => 'factory-logger',
          } as unknown as LoggerService;
          return new UserService(db, logger);
        })
        .asSingleton();
      registry.register(LoggerService).useClass(LoggerService).asSingleton();

      const container = registry.build();
      const userService = container.get(UserService);
      expect(userService.db).toBe(container.get(DatabaseService));
    });
  });

  describe('instance-based resolution', () => {
    it('should return the exact instance provided', () => {
      const customDb = new DatabaseService();
      registry.register(DatabaseService).useInstance(customDb);
      const container = registry.build();
      expect(container.get(DatabaseService)).toBe(customDb);
    });

    it('should always return same instance like singleton', () => {
      const customDb = new DatabaseService();
      registry.register(DatabaseService).useInstance(customDb);
      const container = registry.build();
      const scoped = container.createScopedContainer();
      expect(container.get(DatabaseService)).toBe(customDb);
      expect(scoped.get(DatabaseService)).toBe(customDb);
    });
  });

  describe('array collection resolution', () => {
    it('should resolve array with all registered items', () => {
      registry.register(JsonHandler).useClass(JsonHandler).asSingleton();
      registry.register(XmlHandler).useClass(XmlHandler).asSingleton();
      registry.register(HandlerArray).useArray(HandlerArray).push(JsonHandler).push(XmlHandler);

      const container = registry.build();
      const handlers = container.get(HandlerArray);

      expect(handlers).toBeInstanceOf(Array);
      expect(handlers.length).toBe(2);
    });

    it('should resolve items in order of registration', () => {
      registry.register(JsonHandler).useClass(JsonHandler).asSingleton();
      registry.register(XmlHandler).useClass(XmlHandler).asSingleton();
      registry.register(HandlerArray).useArray(HandlerArray).push(JsonHandler).push(XmlHandler);

      const container = registry.build();
      const handlers = container.get(HandlerArray);

      expect(handlers[0]).toBeInstanceOf(JsonHandler);
      expect(handlers[1]).toBeInstanceOf(XmlHandler);
    });

    it('should use singleton instances in array', () => {
      registry.register(JsonHandler).useClass(JsonHandler).asSingleton();
      registry.register(HandlerArray).useArray(HandlerArray).push(JsonHandler);

      const container = registry.build();
      const handlers = container.get(HandlerArray);
      const directHandler = container.get(JsonHandler);

      expect(handlers[0]).toBe(directHandler);
    });
  });

  describe('map collection resolution', () => {
    it('should resolve map with all registered items', () => {
      registry.register(DoubleProcessor).useClass(DoubleProcessor).asSingleton();
      registry.register(SquareProcessor).useClass(SquareProcessor).asSingleton();
      registry.register(ProcessorMap).useMap(ProcessorMap).set('double', DoubleProcessor).set('square', SquareProcessor);

      const container = registry.build();
      const processors = container.get(ProcessorMap);

      expect(processors).toBeInstanceOf(Map);
      expect(processors.size).toBe(2);
    });

    it('should allow retrieval by key', () => {
      registry.register(DoubleProcessor).useClass(DoubleProcessor).asSingleton();
      registry.register(SquareProcessor).useClass(SquareProcessor).asSingleton();
      registry.register(ProcessorMap).useMap(ProcessorMap).set('double', DoubleProcessor).set('square', SquareProcessor);

      const container = registry.build();
      const processors = container.get(ProcessorMap);

      expect(processors.get('double')?.process(5)).toBe(10);
      expect(processors.get('square')?.process(5)).toBe(25);
    });

    it('should use singleton instances in map', () => {
      registry.register(DoubleProcessor).useClass(DoubleProcessor).asSingleton();
      registry.register(ProcessorMap).useMap(ProcessorMap).set('double', DoubleProcessor);

      const container = registry.build();
      const processors = container.get(ProcessorMap);
      const directProcessor = container.get(DoubleProcessor);

      expect(processors.get('double')).toBe(directProcessor);
    });
  });

  describe('mixed lifetimes', () => {
    it('should handle mixed singleton and transient dependencies', () => {
      @Injectable({ deps: [DatabaseService, TransientService] })
      class MixedService {
        constructor(
          public singleton: DatabaseService,
          public transient: TransientService,
        ) {}
      }

      registry.register(DatabaseService).useClass(DatabaseService).asSingleton();
      registry.register(TransientService).useClass(TransientService).asTransient();
      registry.register(MixedService).useClass(MixedService).asTransient();

      const container = registry.build();
      const mixed1 = container.get(MixedService);
      const mixed2 = container.get(MixedService);

      // Singleton should be same
      expect(mixed1.singleton).toBe(mixed2.singleton);
      // Transient should be different
      expect(mixed1.transient).not.toBe(mixed2.transient);
      // And parent MixedService instances should be different
      expect(mixed1).not.toBe(mixed2);
    });
  });

  describe('singleton dependency resolution', () => {
    it('should resolve singleton dependencies from the root container, ignoring scope overrides', () => {
      @Injectable()
      class Connection {
        public readonly kind: string = 'pool';
      }

      @Injectable({ deps: [Connection] })
      class SingletonRepository {
        constructor(public connection: Connection) {}
      }

      registry.register(Connection).useClass(Connection).asSingleton();
      registry.register(SingletonRepository).useClass(SingletonRepository).asSingleton();

      const container = registry.build();
      const scope = container.createScopedContainer();

      // Mirrors a per-request transaction override: the singleton must not
      // capture it just because this scope triggered construction.
      const transaction = { kind: 'transaction' } as Connection;
      scope.override(Connection, transaction);

      const repository = scope.get(SingletonRepository);
      expect(repository.connection).not.toBe(transaction);
      expect(repository.connection.kind).toBe('pool');
      expect(repository.connection).toBe(container.get(Connection));
    });

    it('should give a singleton the same dependency regardless of which scope built it first', () => {
      @Injectable()
      class Connection {}

      @Injectable({ deps: [Connection] })
      class SingletonRepository {
        constructor(public connection: Connection) {}
      }

      registry.register(Connection).useClass(Connection).asSingleton();
      registry.register(SingletonRepository).useClass(SingletonRepository).asSingleton();

      const container = registry.build();
      const scope1 = container.createScopedContainer();
      const scope2 = container.createScopedContainer();

      const fromScope1 = scope1.get(SingletonRepository);
      const fromScope2 = scope2.get(SingletonRepository);

      expect(fromScope1).toBe(fromScope2);
      expect(fromScope1.connection).toBe(container.get(Connection));
    });

    it('should resolve a transient dependency of a singleton from the root container', () => {
      @Injectable()
      class Marker {
        public readonly kind: string = 'root';
      }

      @Injectable({ deps: [Marker] })
      class TransientHolder {
        constructor(public marker: Marker) {}
      }

      @Injectable({ deps: [TransientHolder] })
      class SingletonService {
        constructor(public holder: TransientHolder) {}
      }

      registry.register(Marker).useClass(Marker).asSingleton();
      registry.register(TransientHolder).useClass(TransientHolder).asTransient();
      registry.register(SingletonService).useClass(SingletonService).asSingleton();

      const container = registry.build();
      const scope = container.createScopedContainer();
      scope.override(Marker, { kind: 'scope' } as Marker);

      expect(scope.get(SingletonService).holder.marker.kind).toBe('root');
    });

    it('should hand a singleton factory the root container', () => {
      const seen: Container[] = [];
      registry
        .register<{ id: number }>('config')
        .useFactory((resolved) => {
          seen.push(resolved);
          return { id: 1 };
        })
        .asSingleton();

      const root = registry.build();
      const scope = root.createScopedContainer();
      scope.get<{ id: number }>('config');

      expect(seen).toHaveLength(1);
      expect(seen[0]).toBe(root);
    });

    it('should apply a root-level override to a singleton dependency', () => {
      @Injectable()
      class Connection {
        public readonly kind: string = 'pool';
      }

      @Injectable({ deps: [Connection] })
      class SingletonRepository {
        constructor(public connection: Connection) {}
      }

      registry.register(Connection).useClass(Connection).asSingleton();
      registry.register(SingletonRepository).useClass(SingletonRepository).asSingleton();

      const container = registry.build();
      const stub = { kind: 'stub' } as Connection;
      container.override(Connection, stub);

      expect(container.get(SingletonRepository).connection).toBe(stub);
    });

    it('should still resolve scoped registrations from the resolving scope', () => {
      @Injectable()
      class ScopedService {
        public readonly id = Math.random().toString(36).substring(7);
      }

      @Injectable({ deps: [ScopedService] })
      class ScopedConsumer {
        constructor(public service: ScopedService) {}
      }

      registry.register(ScopedService).useClass(ScopedService).asScoped();
      registry.register(ScopedConsumer).useClass(ScopedConsumer).asScoped();

      const root = registry.build();
      const scope1 = root.createScopedContainer();
      const scope2 = root.createScopedContainer();

      expect(scope1.get(ScopedConsumer).service).toBe(scope1.get(ScopedService));
      expect(scope1.get(ScopedConsumer).service).not.toBe(scope2.get(ScopedConsumer).service);
    });
  });
});

describe('cycles found while resolving', () => {
  it.each(['asTransient', 'asSingleton', 'asScoped'] as const)('should name a factory cycle registered %s', lifetime => {
    const registry = new InjectKitRegistry();
    registry.register('entry').useFactory(c => c.get('a'));
    registry
      .register('a')
      .useFactory(c => ({ b: c.get('b') }))
      [lifetime]();
    registry
      .register('b')
      .useFactory(c => ({ a: c.get('a') }))
      [lifetime]();
    const scope = registry.build().createScopedContainer();

    expect(() => scope.get('entry')).toThrow(/^Circular dependency found while resolving: a -> b -> a\./);
  });

  it('should name a cycle through a container injected into a constructor', () => {
    class Service {
      constructor(container: Container) {
        container.get('factory');
      }
    }
    Injectable({ deps: [Container] })(Service);
    const registry = new InjectKitRegistry();
    registry.register(Service).useClass(Service).asSingleton();
    registry.register('factory').useFactory(c => c.get(Service));

    expect(() => registry.build().get(Service)).toThrow('Circular dependency found while resolving: Service -> factory -> Service');
  });

  it('should find a cycle that crosses from a scope to the root', () => {
    const registry = new InjectKitRegistry();
    registry
      .register('scoped')
      .useFactory(c => c.get('singleton'))
      .asScoped();
    registry
      .register('singleton')
      .useFactory(c => c.get('scoped'))
      .asSingleton();

    expect(() => registry.build().createScopedContainer().get('scoped')).toThrow(
      'Circular dependency found while resolving: singleton -> scoped -> singleton',
    );
  });

  it('should allow resolving lazily, after construction', () => {
    const registry = new InjectKitRegistry();
    registry
      .register<{ b: () => unknown }>('a')
      .useFactory(c => ({ b: () => c.get('b') }))
      .asSingleton();
    registry
      .register<{ a: unknown }>('b')
      .useFactory(c => ({ a: c.get('a') }))
      .asSingleton();
    const container = registry.build();
    const a = container.get<{ b: () => unknown }>('a');

    expect(a.b()).toEqual({ a });
  });

  it('should allow a scope to derive its instance from the parent container', () => {
    const registry = new InjectKitRegistry();
    let parent: Container | undefined;
    registry
      .register<string[]>('path')
      .useFactory(() => {
        const from = parent;
        parent = undefined;
        return from ? [...from.get<string[]>('path'), 'child'] : ['root'];
      })
      .asScoped();
    const root = registry.build();
    const scope = root.createScopedContainer();
    parent = root;

    expect(scope.get('path')).toEqual(['root', 'child']);
  });

  it('should resolve normally again after a failure or a repeated dependency', () => {
    let fail = true;
    const registry = new InjectKitRegistry();
    registry.register('leaf').useFactory(() => {
      if (fail) {
        throw new Error('not ready');
      }
      return 'leaf';
    });
    registry.register('pair').useFactory(c => [c.get('leaf'), c.get('leaf')]);
    const container = registry.build();

    expect(() => container.get('pair')).toThrow('not ready');
    fail = false;
    expect(container.get('pair')).toEqual(['leaf', 'leaf']);
  });

  it('should not confuse async factories that overlap', async () => {
    const registry = new InjectKitRegistry();
    registry.register<Promise<string>>('slow').useFactory(async () => {
      await Promise.resolve();
      return 'slow';
    });
    const container = registry.build();

    expect(await Promise.all([container.get('slow'), container.get('slow')])).toEqual(['slow', 'slow']);
  });
});
