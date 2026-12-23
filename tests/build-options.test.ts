import { describe, expect, it } from 'vitest';
import { Container, createRegistry, DefaultMetadataRegistry, Injectable, Provider, Singleton } from '../src/index.js';

const LOGGER = Symbol('LOGGER');
const CONFIG = 'CONFIG';

@Singleton()
class Logger {
  log(message: string) {
    return `log:${message}`;
  }
}

@Singleton()
@Provider(LOGGER)
class LoggerProvider extends Logger {}

@Injectable()
class HomeContentService {
  getTitle() {
    return 'portfolio';
  }
}

@Injectable({ deps: [HomeContentService] })
class HomeInitializer {
  constructor(public readonly content: HomeContentService) {}
}

describe('build options', () => {
  it('should auto-register decorated classes', () => {
    const container = createRegistry().build({
      autoRegisterDecorated: true,
    });

    const initializer = container.get(HomeInitializer);
    expect(initializer.content.getTitle()).toBe('portfolio');
  });

  it('should auto-register decorated classes with legacy reflect metadata', () => {
    @Injectable()
    class LegacyContentService {
      getTitle() {
        return 'legacy';
      }
    }

    @Injectable()
    class LegacyInitializer {
      constructor(public readonly content: LegacyContentService) {}
    }

    const container = createRegistry().build({
      autoRegisterDecorated: true,
    });

    expect(container.get(LegacyInitializer).content.getTitle()).toBe('legacy');
  });

  it('should support registerValue for nominal tokens', () => {
    const container = createRegistry().registerValue(CONFIG, { env: 'test' }).build();

    expect(container.get(CONFIG)).toEqual({ env: 'test' });
  });

  it('should resolve falsy registered values', () => {
    const container = createRegistry().registerValue('enabled', false).registerValue('retryCount', 0).build();

    expect(container.get('enabled')).toBe(false);
    expect(container.get('retryCount')).toBe(0);
  });

  it('should support symbol tokens provided by decorators', () => {
    const container = createRegistry().build({
      autoRegisterDecorated: true,
    });

    const logger = container.get<Logger>(LOGGER);
    expect(logger).toBeInstanceOf(LoggerProvider);
    expect(logger.log('hello')).toBe('log:hello');
  });

  it('should allow overrides to replace decorated registrations', () => {
    class TestLogger extends Logger {
      override log(message: string) {
        return `test:${message}`;
      }
    }

    const container = createRegistry().build({
      autoRegisterDecorated: true,
      overrides: [{ token: LOGGER, useClass: TestLogger, lifetime: 'singleton' }],
    });

    expect(container.get<Logger>(LOGGER).log('hello')).toBe('test:hello');
  });

  it('should auto-register only the listed classes when given an allowlist', () => {
    const isolatedMetadata = new DefaultMetadataRegistry();

    @Injectable()
    class IsolatedDep {
      readonly value = 'isolated';
    }

    @Injectable({ deps: [IsolatedDep] })
    class IsolatedConsumer {
      constructor(public readonly dep: IsolatedDep) {}
    }

    @Injectable()
    class UnlistedService {
      readonly value = 'unlisted';
    }

    isolatedMetadata.defineServiceMetadata(IsolatedDep, { injectable: true });
    isolatedMetadata.defineServiceMetadata(IsolatedConsumer, {
      injectable: true,
      deps: [IsolatedDep],
    });
    isolatedMetadata.defineServiceMetadata(UnlistedService, { injectable: true });

    const container = createRegistry(isolatedMetadata).build({
      autoRegisterDecorated: [IsolatedDep, IsolatedConsumer],
    });

    expect(container.hasRegistration(IsolatedConsumer)).toBe(true);
    expect(container.hasRegistration(UnlistedService)).toBe(false);
    expect(container.get(IsolatedConsumer).dep.value).toBe('isolated');
  });

  it('should isolate metadata when given a fresh registry', () => {
    const metadata = new DefaultMetadataRegistry();
    const container = createRegistry(metadata).build({
      autoRegisterDecorated: true,
    });

    // Even though Logger / HomeContentService etc. are decorated against the
    // global metadata registry, this build uses an empty isolated metadata
    // backend and therefore registers nothing automatically.
    expect(container.hasRegistration(Logger)).toBe(false);
    expect(container.hasRegistration(HomeInitializer)).toBe(false);
  });

  it('should resolve registered undefined values without re-creating', () => {
    const container = createRegistry().registerValue<string | undefined>('optional', undefined).build();

    expect(container.hasRegistration('optional')).toBe(true);
    expect(container.get('optional')).toBeUndefined();
    // Resolving twice still returns the same cached undefined value.
    expect(container.get('optional')).toBeUndefined();
  });
});

describe('scoped overrides', () => {
  it('should not leak overrides to parent or sibling scopes', () => {
    @Injectable()
    class Service {
      label = 'base';
    }

    const registry = createRegistry();
    registry.register(Service).useClass(Service).asScoped();
    const root = registry.build();
    const childA = root.createScopedContainer();
    const childB = root.createScopedContainer();

    const replacement = new Service();
    replacement.label = 'override';
    childA.override(Service, replacement);

    expect(childA.get(Service).label).toBe('override');
    expect(childB.get(Service).label).toBe('base');
    expect(root.get(Service).label).toBe('base');
  });

  it('should inherit parent overrides into child scopes', () => {
    @Injectable()
    class Service {
      label = 'base';
    }

    const registry = createRegistry();
    registry.register(Service).useClass(Service).asScoped();
    const root = registry.build();
    const parent = root.createScopedContainer();

    const replacement = new Service();
    replacement.label = 'parent-override';
    parent.override(Service, replacement);

    const grandchild = parent.createScopedContainer();
    expect(grandchild.get(Service).label).toBe('parent-override');
  });

  describe('validateScopes', () => {
    class RequestContext {
      public user = '';
    }

    const createScopedRegistry = () => {
      const registry = createRegistry();
      registry.register(RequestContext).useClass(RequestContext).asScoped();
      return registry;
    };

    const message = 'Cannot resolve scoped RequestContext from the root container';

    it('should allow root resolution by default', () => {
      const root = createScopedRegistry().build();

      expect(root.createScopedContainer().get(RequestContext)).not.toBe(root.get(RequestContext));
    });

    it('should reject a scoped service resolved from the root but not from scopes', () => {
      const root = createScopedRegistry().build({ validateScopes: true });
      const first = root.createScopedContainer();
      const nested = first.createScopedContainer();

      expect(() => root.get(RequestContext)).toThrow(message);
      expect(nested.get(RequestContext)).toBeInstanceOf(RequestContext);
      expect(first.get(RequestContext)).not.toBe(root.createScopedContainer().get(RequestContext));
    });

    it('should reject a transient on the root that depends on a scoped service', () => {
      class Handler {
        constructor(public readonly context: RequestContext) {}
      }
      Injectable({ deps: [RequestContext] })(Handler);
      const registry = createScopedRegistry();
      registry.register(Handler).useClass(Handler).asTransient();
      const root = registry.build({ validateScopes: true });

      expect(() => root.get(Handler)).toThrow(message);
      expect(root.createScopedContainer().get(Handler).context).toBeInstanceOf(RequestContext);
    });

    it('should reject a singleton factory that resolves a scoped service, even from a scope', () => {
      const registry = createScopedRegistry();
      registry
        .register('singleton')
        .useFactory(c => ({ context: c.get(RequestContext) }))
        .asSingleton();
      const scope = registry.build({ validateScopes: true }).createScopedContainer();

      expect(() => scope.get('singleton')).toThrow(message);
    });

    it('should reject a singleton resolving a scoped service through an injected Container', () => {
      class Service {
        constructor(private readonly container: Container) {}
        load() {
          return this.container.get(RequestContext);
        }
      }
      Injectable({ deps: [Container] })(Service);
      const registry = createScopedRegistry();
      registry.register(Service).useClass(Service).asSingleton();
      const scope = registry.build({ validateScopes: true }).createScopedContainer();

      expect(() => scope.get(Service).load()).toThrow(message);
    });

    it('should allow an override set on the root', () => {
      const root = createScopedRegistry().build({ validateScopes: true });
      const stub = new RequestContext();
      root.override(RequestContext, stub);

      expect(root.get(RequestContext)).toBe(stub);
      expect(root.createScopedContainer().get(RequestContext)).toBe(stub);
    });
  });

  describe('primitive overrides', () => {
    // Type-checked by `pnpm run test:types`, which is what these calls used to fail.
    it.each([3000, 'text', false, null, undefined])('should accept %s at build time and on a container', value => {
      const registry = createRegistry().registerValue<unknown>('setting', 'original');

      expect(registry.build({ overrides: [{ token: 'setting', useValue: value }] }).get('setting')).toBe(value);

      const scope = registry.build().createScopedContainer();
      scope.override('setting', value);
      expect(scope.get('setting')).toBe(value);
    });

    it('should still reject values that do not match the identifier', () => {
      const root = createRegistry().build();

      // @ts-expect-error a number is not a Logger
      root.override(Logger, 3000);
      // @ts-expect-error an unrelated object is not a Logger
      root.override(Logger, {});
      // @ts-expect-error the explicit type argument is a number
      root.override<number>('PORT', 'text');

      expect(root.get<string>('PORT')).toBe('text');
    });
  });
});
