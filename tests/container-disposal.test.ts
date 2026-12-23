import { describe, it, expect } from 'vitest';
import { InjectKitRegistry, Injectable, Container } from '../src/index.js';

@Injectable()
class AsyncResource {
  public disposed = false;
  async [Symbol.asyncDispose]() {
    this.disposed = true;
  }
}

@Injectable()
class SyncResource {
  public disposed = false;
  [Symbol.dispose]() {
    this.disposed = true;
  }
}

@Injectable()
class PlainResource {
  public value = 'plain';
}

describe('container disposal', () => {
  it('disposes singleton instances with [Symbol.asyncDispose]', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asSingleton();
    const container = registry.build();

    const resource = container.get(AsyncResource);
    expect(resource.disposed).toBe(false);

    await container.disposeAsync();
    expect(resource.disposed).toBe(true);
  });

  it('disposes singletons exposing the sync [Symbol.dispose]', async () => {
    const registry = new InjectKitRegistry();
    registry.register(SyncResource).useClass(SyncResource).asSingleton();
    const container = registry.build();

    const resource = container.get(SyncResource);
    await container.disposeAsync();

    expect(resource.disposed).toBe(true);
  });

  it('disposes factory-created instances', async () => {
    let disposed = false;
    const registry = new InjectKitRegistry();
    registry
      .register('factory-resource')
      .useFactory(() => ({
        async [Symbol.asyncDispose]() {
          disposed = true;
        },
      }))
      .asSingleton();
    const container = registry.build();

    container.get('factory-resource');
    await container.disposeAsync();

    expect(disposed).toBe(true);
  });

  it('does not dispose caller-supplied instances (useInstance)', async () => {
    const resource = new AsyncResource();
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useInstance(resource);
    const container = registry.build();

    container.get(AsyncResource);
    await container.disposeAsync();

    // The caller owns instances passed via useInstance.
    expect(resource.disposed).toBe(false);
  });

  it('does not track transient instances', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asTransient();
    const container = registry.build();

    const a = container.get(AsyncResource);
    const b = container.get(AsyncResource);
    await container.disposeAsync();

    expect(a.disposed).toBe(false);
    expect(b.disposed).toBe(false);
  });

  it('ignores non-disposable owned instances', async () => {
    const registry = new InjectKitRegistry();
    registry.register(PlainResource).useClass(PlainResource).asSingleton();
    const container = registry.build();

    container.get(PlainResource);
    // Nothing to dispose, but disposal must still succeed cleanly.
    await expect(container.disposeAsync()).resolves.toBeUndefined();
  });

  it('disposes in reverse creation order (dependent before dependency)', async () => {
    const order: string[] = [];

    @Injectable()
    class Dependency {
      async [Symbol.asyncDispose]() {
        order.push('dependency');
      }
    }

    @Injectable()
    class Dependent {
      constructor(public dep: Dependency) {}
      async [Symbol.asyncDispose]() {
        order.push('dependent');
      }
    }

    const registry = new InjectKitRegistry();
    registry.register(Dependency).useClass(Dependency).asSingleton();
    registry.register(Dependent).useClass(Dependent).asSingleton();
    const container = registry.build();

    container.get(Dependent);
    await container.disposeAsync();

    expect(order).toEqual(['dependent', 'dependency']);
  });

  it('is idempotent', async () => {
    let count = 0;
    const registry = new InjectKitRegistry();
    registry
      .register('counter')
      .useFactory(() => ({
        async [Symbol.asyncDispose]() {
          count++;
        },
      }))
      .asSingleton();
    const container = registry.build();

    container.get('counter');
    await container.disposeAsync();
    await container.disposeAsync();

    expect(count).toBe(1);
  });

  it('rejects resolution and scoping after disposal', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asSingleton();
    const container = registry.build();

    await container.disposeAsync();

    expect(() => container.get(AsyncResource)).toThrow(/disposed/);
    expect(() => container.createScopedContainer()).toThrow(/disposed/);
  });

  it('rejects override after disposal', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asSingleton();
    const container = registry.build().createScopedContainer();

    await container.disposeAsync();

    expect(() => container.override(AsyncResource, new AsyncResource())).toThrow(/disposed/);
  });

  it('reports no registrations after disposal', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asSingleton();
    const container = registry.build();

    expect(container.hasRegistration(AsyncResource)).toBe(true);

    await container.disposeAsync();

    expect(container.hasRegistration(AsyncResource)).toBe(false);
  });

  it('supports await using on the container', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asSingleton();

    let captured: AsyncResource;
    {
      await using container = registry.build();
      captured = container.get(AsyncResource);
      expect(captured.disposed).toBe(false);
    }

    expect(captured.disposed).toBe(true);
  });

  it('disposing the container does not recurse through the self-registered Container', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asSingleton();
    const container = registry.build();

    // Resolving Container returns the container itself; it must not be scheduled
    // for its own disposal.
    expect(container.get(Container)).toBe(container);
    const resource = container.get(AsyncResource);

    await expect(container.disposeAsync()).resolves.toBeUndefined();
    expect(resource.disposed).toBe(true);
  });
});

describe('scoped container disposal', () => {
  it('disposes scoped instances when the scope is disposed', async () => {
    const registry = new InjectKitRegistry();
    registry.register(AsyncResource).useClass(AsyncResource).asScoped();
    const root = registry.build();
    const scope = root.createScopedContainer();

    const resource = scope.get(AsyncResource);
    await scope.disposeAsync();

    expect(resource.disposed).toBe(true);
  });

  it('disposing a scope does not dispose root singletons', async () => {
    @Injectable()
    class Singleton {
      public disposed = false;
      async [Symbol.asyncDispose]() {
        this.disposed = true;
      }
    }

    @Injectable()
    class Scoped {
      public disposed = false;
      async [Symbol.asyncDispose]() {
        this.disposed = true;
      }
    }

    const registry = new InjectKitRegistry();
    registry.register(Singleton).useClass(Singleton).asSingleton();
    registry.register(Scoped).useClass(Scoped).asScoped();
    const root = registry.build();

    const singleton = root.get(Singleton);
    const scope = root.createScopedContainer();
    const scoped = scope.get(Scoped);

    await scope.disposeAsync();
    expect(scoped.disposed).toBe(true);
    expect(singleton.disposed).toBe(false);

    await root.disposeAsync();
    expect(singleton.disposed).toBe(true);
  });

  describe('aliases', () => {
    class Counted {
      public disposals = 0;
      async [Symbol.asyncDispose]() {
        this.disposals += 1;
      }
    }

    it('disposes a singleton once when a singleton factory aliases it', async () => {
      const registry = new InjectKitRegistry();
      registry.register(Counted).useClass(Counted).asSingleton();
      registry
        .register<Counted>('alias')
        .useFactory(c => c.get(Counted))
        .asSingleton();
      const root = registry.build();

      const resource = root.get<Counted>('alias');
      await root.disposeAsync();

      expect(resource.disposals).toBe(1);
    });

    it('does not dispose a root singleton when a scope holding an alias ends', async () => {
      const registry = new InjectKitRegistry();
      registry.register(Counted).useClass(Counted).asSingleton();
      registry
        .register<Counted>('alias')
        .useFactory(c => c.get(Counted))
        .asScoped();
      const root = registry.build();
      const scope = root.createScopedContainer().createScopedContainer();

      const resource = scope.get<Counted>('alias');
      await scope.disposeAsync();
      expect(resource.disposals).toBe(0);

      await root.disposeAsync();
      expect(resource.disposals).toBe(1);
    });

    it('never disposes a caller-supplied instance returned by a factory', async () => {
      const resolved = new Counted();
      const closedOver = new Counted();
      const registry = new InjectKitRegistry();
      registry.register<Counted>('resolved').useInstance(resolved);
      registry.register<Counted>('closed-over').useInstance(closedOver);
      registry
        .register<Counted>('alias-resolved')
        .useFactory(c => c.get<Counted>('resolved'))
        .asSingleton();
      registry
        .register<Counted>('alias-closed-over')
        .useFactory(() => closedOver)
        .asSingleton();
      const root = registry.build();

      root.get('alias-resolved');
      root.get('alias-closed-over');
      await root.disposeAsync();

      expect(resolved.disposals).toBe(0);
      expect(closedOver.disposals).toBe(0);
    });

    it('never disposes an override value returned by a factory', async () => {
      const registry = new InjectKitRegistry();
      registry.register(Counted).useClass(Counted).asSingleton();
      registry
        .register<Counted>('alias')
        .useFactory(c => c.get(Counted))
        .asScoped();
      const scope = registry.build().createScopedContainer();
      const stub = new Counted();
      scope.override(Counted, stub);

      expect(scope.get('alias')).toBe(stub);
      await scope.disposeAsync();

      expect(stub.disposals).toBe(0);
    });

    it('disposes a pooled object again for each scope that acquires it', async () => {
      const pooled = new Counted();
      const registry = new InjectKitRegistry();
      registry
        .register<Counted>('pooled')
        .useFactory(() => pooled)
        .asScoped();
      const root = registry.build();

      for (let i = 0; i < 2; i++) {
        const scope = root.createScopedContainer();
        scope.get('pooled');
        await scope.disposeAsync();
      }

      expect(pooled.disposals).toBe(2);
    });
  });

  describe('scopes below a disposed container', () => {
    const build = () => {
      const registry = new InjectKitRegistry();
      registry.register(AsyncResource).useClass(AsyncResource).asSingleton();
      registry.register(SyncResource).useClass(SyncResource).asScoped();
      return registry.build();
    };

    it('rejects every operation, whether or not the instance was already cached', async () => {
      const root = build();
      const scope = root.createScopedContainer();
      root.get(AsyncResource);
      scope.get(SyncResource);
      await root.disposeAsync();

      const reason = 'a parent of this scope has been disposed';
      expect(() => scope.get(AsyncResource)).toThrow(`Cannot resolve from a disposed container: ${reason}`);
      expect(() => scope.get(SyncResource)).toThrow(reason);
      expect(() => scope.createScopedContainer()).toThrow(`Cannot create a scope from a disposed container: ${reason}`);
      expect(() => scope.override(AsyncResource, new AsyncResource())).toThrow(`Cannot override a registration in a disposed container: ${reason}`);
      expect(scope.hasRegistration(AsyncResource)).toBe(false);
    });

    it('does not construct a singleton on a root that is already disposed', async () => {
      const root = build();
      const scope = root.createScopedContainer();
      await root.disposeAsync();

      expect(() => scope.get(AsyncResource)).toThrow('Cannot resolve from a disposed container');
    });

    it('still releases the scope own instances when it is disposed afterwards', async () => {
      const root = build();
      const scope = root.createScopedContainer();
      const scoped = scope.get(SyncResource);
      await root.disposeAsync();
      expect(scoped.disposed).toBe(false);

      await scope.disposeAsync();
      expect(scoped.disposed).toBe(true);
    });

    it('applies to an intermediate scope without affecting its parent or siblings', async () => {
      const root = build();
      const middle = root.createScopedContainer();
      const sibling = root.createScopedContainer();
      const leaf = middle.createScopedContainer();
      await middle.disposeAsync();

      expect(() => leaf.get(AsyncResource)).toThrow('Cannot resolve from a disposed container');
      expect(sibling.get(AsyncResource)).toBe(root.get(AsyncResource));
    });
  });

  describe('repeated disposal', () => {
    const buildWith = (dispose: (root: () => Container) => Promise<void>) => {
      const registry = new InjectKitRegistry();
      registry
        .register('resource')
        .useFactory(() => ({ [Symbol.asyncDispose]: () => dispose(() => root) }))
        .asSingleton();
      const root: Container = registry.build();
      root.get('resource');
      return root;
    };

    it('makes concurrent callers wait for the same disposal', async () => {
      let release = () => {};
      const gate = new Promise<void>(resolve => (release = resolve));
      let calls = 0;
      const root = buildWith(async () => {
        calls += 1;
        await gate;
      });

      let secondSettled = false;
      const first = root.disposeAsync();
      const second = root[Symbol.asyncDispose]().then(() => (secondSettled = true));
      await new Promise(resolve => setTimeout(resolve, 5));
      expect(secondSettled).toBe(false);

      release();
      await Promise.all([first, second]);
      expect(secondSettled).toBe(true);
      expect(calls).toBe(1);
    });

    it('reports a failure to every concurrent caller, then becomes a no-op', async () => {
      const root = buildWith(async () => {
        throw new Error('teardown failed');
      });

      const results = await Promise.allSettled([root.disposeAsync(), root.disposeAsync()]);

      expect(results.map(result => result.status)).toEqual(['rejected', 'rejected']);
      await expect(root.disposeAsync()).resolves.toBeUndefined();
    });

    it('does not deadlock when a disposer disposes its own container', async () => {
      let finished = false;
      const root = buildWith(async getRoot => {
        await getRoot().disposeAsync();
        finished = true;
      });

      await root.disposeAsync();

      expect(finished).toBe(true);
    });
  });
});
