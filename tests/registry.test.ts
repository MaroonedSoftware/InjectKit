import { describe, it, expect, beforeEach } from 'vitest';
import { InjectKitRegistry, Injectable, Container } from '../src/index.js';

// Test fixtures
@Injectable()
class SimpleService {
  getValue() {
    return 'simple';
  }
}

@Injectable()
class DependentService {
  constructor(public simple: SimpleService) {}

  getValue() {
    return `dependent-${this.simple.getValue()}`;
  }
}

@Injectable()
class DeepDependentService {
  constructor(public dependent: DependentService) {}

  getValue() {
    return `deep-${this.dependent.getValue()}`;
  }
}

// Abstract class for interface-based registration
abstract class AbstractService {
  abstract getValue(): string;
}

@Injectable()
class ConcreteService extends AbstractService {
  getValue() {
    return 'concrete';
  }
}

// Circular dependency fixtures - defined inside tests to avoid forward reference issues
abstract class ITestCircularService1 {}

abstract class ITestCircularService2 {}

abstract class ITestCircularService3 {}

abstract class ITestCircularService4 {}

abstract class ITestCircularService5 {}

@Injectable({ deps: [ITestCircularService2] })
class TestCircularService1 implements ITestCircularService1 {
  constructor(public dependency: ITestCircularService2) {}
}

@Injectable({ deps: [ITestCircularService1] })
class TestCircularService2 implements ITestCircularService2 {
  constructor(public dependency: ITestCircularService1) {}
}

@Injectable({ deps: [ITestCircularService4] })
class TestCircularService3 implements ITestCircularService3 {
  constructor(public dependency: ITestCircularService4) {}
}

@Injectable({ deps: [ITestCircularService5] })
class TestCircularService4 implements ITestCircularService4 {
  constructor(public dependency: ITestCircularService5) {}
}

@Injectable({ deps: [ITestCircularService3] })
class TestCircularService5 implements ITestCircularService5 {
  constructor(public dependency: ITestCircularService3) {}
}

// Array collection fixtures
@Injectable()
class NotificationArray extends Array<AbstractNotifier> {}

abstract class AbstractNotifier {
  abstract notify(message: string): string;
}

@Injectable()
class EmailNotifier extends AbstractNotifier {
  notify(message: string) {
    return `email: ${message}`;
  }
}

@Injectable()
class SmsNotifier extends AbstractNotifier {
  notify(message: string) {
    return `sms: ${message}`;
  }
}

// Map collection fixtures
@Injectable()
class ServiceMap extends Map<string, AbstractService> {}

describe('InjectKitRegistry', () => {
  let registry: InjectKitRegistry;

  beforeEach(() => {
    registry = new InjectKitRegistry();
  });

  describe('register', () => {
    it('should register a simple service', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      expect(registry.isRegistered(SimpleService)).toBe(true);
    });

    it('should throw when registering the same service twice', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      expect(() => {
        registry.register(SimpleService).useClass(SimpleService).asSingleton();
      }).toThrow('Registration for SimpleService already exists');
    });

    it('should register an abstract class with a concrete implementation', () => {
      registry.register(AbstractService).useClass(ConcreteService).asSingleton();
      expect(registry.isRegistered(AbstractService)).toBe(true);
    });

    it('should register a symbol token', () => {
      const token = Symbol('SimpleService');
      registry.register(token).useClass(SimpleService).asSingleton();
      expect(registry.isRegistered(token)).toBe(true);
    });
  });

  describe('remove', () => {
    it('should remove a registered service', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      expect(registry.isRegistered(SimpleService)).toBe(true);
      registry.remove(SimpleService);
      expect(registry.isRegistered(SimpleService)).toBe(false);
    });

    it('should throw when removing a non-existent registration', () => {
      expect(() => {
        registry.remove(SimpleService);
      }).toThrow('Registration for SimpleService not found');
    });
  });

  describe('isRegistered', () => {
    it('should return false for non-registered service', () => {
      expect(registry.isRegistered(SimpleService)).toBe(false);
    });

    it('should return true for registered service', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      expect(registry.isRegistered(SimpleService)).toBe(true);
    });
  });

  describe('useClass', () => {
    it('should register with singleton lifetime', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      const container = registry.build();
      const instance1 = container.get(SimpleService);
      const instance2 = container.get(SimpleService);
      expect(instance1).toBe(instance2);
    });

    it('should register with transient lifetime', () => {
      registry.register(SimpleService).useClass(SimpleService).asTransient();
      const container = registry.build();
      const instance1 = container.get(SimpleService);
      const instance2 = container.get(SimpleService);
      expect(instance1).not.toBe(instance2);
    });

    it('should register with scoped lifetime', () => {
      registry.register(SimpleService).useClass(SimpleService).asScoped();
      const container = registry.build();
      const scoped1 = container.createScopedContainer();
      const scoped2 = container.createScopedContainer();

      const instance1a = scoped1.get(SimpleService);
      const instance1b = scoped1.get(SimpleService);
      const instance2a = scoped2.get(SimpleService);

      expect(instance1a).toBe(instance1b);
      expect(instance1a).not.toBe(instance2a);
    });
  });

  describe('useFactory', () => {
    it('should create instance using factory function', () => {
      let callCount = 0;
      registry.register(SimpleService).useFactory(() => {
        callCount++;
        return new SimpleService();
      });
      const container = registry.build();
      container.get(SimpleService);
      container.get(SimpleService);
      expect(callCount).toBe(2); // transient by default
    });

    it('should pass container to factory function', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      registry.register(DependentService).useFactory(c => {
        return new DependentService(c.get(SimpleService));
      });
      const container = registry.build();
      const instance = container.get(DependentService);
      expect(instance.getValue()).toBe('dependent-simple');
    });

    it('should respect singleton lifetime with factory', () => {
      let callCount = 0;
      registry
        .register(SimpleService)
        .useFactory(() => {
          callCount++;
          return new SimpleService();
        })
        .asSingleton();
      const container = registry.build();
      container.get(SimpleService);
      container.get(SimpleService);
      expect(callCount).toBe(1);
    });
  });

  describe('useInstance', () => {
    it('should use the provided instance', () => {
      const instance = new SimpleService();
      registry.register(SimpleService).useInstance(instance);
      const container = registry.build();
      expect(container.get(SimpleService)).toBe(instance);
    });

    it('should always return the same instance', () => {
      const instance = new SimpleService();
      registry.register(SimpleService).useInstance(instance);
      const container = registry.build();
      const retrieved1 = container.get(SimpleService);
      const retrieved2 = container.get(SimpleService);
      expect(retrieved1).toBe(retrieved2);
      expect(retrieved1).toBe(instance);
    });
  });

  describe('useArray', () => {
    it('should collect multiple implementations into an array', () => {
      registry.register(EmailNotifier).useClass(EmailNotifier).asSingleton();
      registry.register(SmsNotifier).useClass(SmsNotifier).asSingleton();
      registry.register(NotificationArray).useArray(NotificationArray).push(EmailNotifier).push(SmsNotifier);

      const container = registry.build();
      const notifiers = container.get(NotificationArray);

      expect(notifiers).toBeInstanceOf(Array);
      expect(notifiers.length).toBe(2);
      expect(notifiers[0]?.notify('test')).toBe('email: test');
      expect(notifiers[1]?.notify('test')).toBe('sms: test');
    });

    it('should resolve each item in the array', () => {
      registry.register(EmailNotifier).useClass(EmailNotifier).asSingleton();
      registry.register(NotificationArray).useArray(NotificationArray).push(EmailNotifier);

      const container = registry.build();
      const notifiers = container.get(NotificationArray);
      const emailNotifier = container.get(EmailNotifier);

      expect(notifiers[0]).toBe(emailNotifier);
    });

    it('should expose a typed push() when the registration is stored in a variable', () => {
      registry.register(EmailNotifier).useClass(EmailNotifier).asSingleton();
      registry.register(SmsNotifier).useClass(SmsNotifier).asSingleton();

      // Holding the registration in a variable exercises the conditional return
      // type — push() must still accept Identifier<AbstractNotifier> here.
      const notificationRegistration = registry.register(NotificationArray).useArray(NotificationArray);
      for (const notifier of [EmailNotifier, SmsNotifier]) {
        notificationRegistration.push(notifier);
      }

      const container = registry.build();
      const notifiers = container.get(NotificationArray);

      expect(notifiers.length).toBe(2);
      expect(notifiers[0]?.notify('test')).toBe('email: test');
      expect(notifiers[1]?.notify('test')).toBe('sms: test');
    });
  });

  describe('useMap', () => {
    it('should collect multiple implementations into a map', () => {
      registry.register(ConcreteService).useClass(ConcreteService).asSingleton();
      registry.register(ServiceMap).useMap(ServiceMap).set('primary', ConcreteService);

      const container = registry.build();
      const serviceMap = container.get(ServiceMap);

      expect(serviceMap).toBeInstanceOf(Map);
      expect(serviceMap.get('primary')?.getValue()).toBe('concrete');
    });

    it('should support multiple entries in the map', () => {
      @Injectable()
      class AnotherService extends AbstractService {
        getValue() {
          return 'another';
        }
      }

      registry.register(ConcreteService).useClass(ConcreteService).asSingleton();
      registry.register(AnotherService).useClass(AnotherService).asSingleton();
      registry.register(ServiceMap).useMap(ServiceMap).set('primary', ConcreteService).set('secondary', AnotherService);

      const container = registry.build();
      const serviceMap = container.get(ServiceMap);

      expect(serviceMap.size).toBe(2);
      expect(serviceMap.get('primary')?.getValue()).toBe('concrete');
      expect(serviceMap.get('secondary')?.getValue()).toBe('another');
    });

    it('should expose a typed set() when the registration is stored in a variable', () => {
      @Injectable()
      class AnotherService extends AbstractService {
        getValue() {
          return 'another';
        }
      }

      registry.register(ConcreteService).useClass(ConcreteService).asSingleton();
      registry.register(AnotherService).useClass(AnotherService).asSingleton();

      // Holding the registration in a variable exercises the conditional return
      // type — set() must accept a string key and Identifier<AbstractService>.
      const serviceMapRegistration = registry.register(ServiceMap).useMap(ServiceMap);
      const entries: Array<[string, typeof ConcreteService | typeof AnotherService]> = [
        ['primary', ConcreteService],
        ['secondary', AnotherService],
      ];
      for (const [key, id] of entries) {
        serviceMapRegistration.set(key, id);
      }

      const container = registry.build();
      const serviceMap = container.get(ServiceMap);

      expect(serviceMap.size).toBe(2);
      expect(serviceMap.get('primary')?.getValue()).toBe('concrete');
      expect(serviceMap.get('secondary')?.getValue()).toBe('another');
    });
  });

  describe('build', () => {
    it('should build a container', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      const container = registry.build();
      expect(container).toBeDefined();
    });

    it('should automatically register Container itself', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      const container = registry.build();
      const resolvedContainer = container.get(Container);
      expect(resolvedContainer).toBe(container);
    });

    it('should not override custom Container registration', () => {
      const customContainer = {} as Container;
      registry.register(Container).useInstance(customContainer);
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      const container = registry.build();
      expect(container.get(Container)).toBe(customContainer);
    });

    it('should apply build overrides last', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();

      class OverrideService extends SimpleService {
        override getValue() {
          return 'override';
        }
      }

      const container = registry.build({
        overrides: [{ token: SimpleService, useClass: OverrideService, lifetime: 'singleton' }],
      });

      expect(container.get(SimpleService).getValue()).toBe('override');
    });
  });

  describe('dependency validation', () => {
    it('should detect missing dependencies', () => {
      registry.register(DependentService).useClass(DependentService).asSingleton();
      // SimpleService is not registered but DependentService depends on it
      expect(() => registry.build()).toThrow('Missing dependencies for DependentService: SimpleService');
    });

    it('should pass validation when all dependencies are registered', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      registry.register(DependentService).useClass(DependentService).asSingleton();
      expect(() => registry.build()).not.toThrow();
    });
  });

  describe('changes after build', () => {
    it('should not reach an array collection in a built container', () => {
      class Items extends Array<unknown> {}
      const registry = new InjectKitRegistry();
      registry.registerValue('a', 1).registerValue('b', 2);
      const items = registry.register(Items).useArray(Items).push('a');
      const container = registry.build();
      items.push('b');

      expect([...container.get(Items)]).toEqual([1]);
      expect([...registry.build().get(Items)]).toEqual([1, 2]);
    });

    it('should not reach a map collection in a built container', () => {
      class Entries extends Map<string, unknown> {}
      const registry = new InjectKitRegistry();
      registry.registerValue('a', 1).registerValue('b', 2);
      const entries = registry.register(Entries).useMap(Entries).set('first', 'a');
      const container = registry.build();
      entries.set('first', 'b').set('second', 'b');

      expect([...container.get(Entries)]).toEqual([['first', 1]]);
      expect([...registry.build().get(Entries)]).toEqual([
        ['first', 2],
        ['second', 2],
      ]);
    });

    it('should still validate items added before the next build', () => {
      class Items extends Array<unknown> {}
      const registry = new InjectKitRegistry();
      const items = registry.register(Items).useArray(Items);
      const container = registry.build();
      items.push('unregistered');

      expect([...container.get(Items)]).toEqual([]);
      expect(() => registry.build()).toThrow('Missing dependencies for Items: unregistered');
    });
  });

  describe('creation strategies', () => {
    class Service {}

    it('should reject a registration without one at build time', () => {
      const registry = new InjectKitRegistry();
      registry.register(Service);

      expect(() => registry.build()).toThrow(/^Invalid registration for Service: no creation strategy\./);
    });

    it('should let a build override complete a bare registration', () => {
      const registry = new InjectKitRegistry();
      registry.register(Service);
      const service = new Service();

      expect(registry.build({ overrides: [{ token: Service, useValue: service }] }).get(Service)).toBe(service);
    });

    it('should accept an undefined value as a strategy', () => {
      const registry = new InjectKitRegistry();
      registry.register('optional').useValue(undefined);

      expect(registry.build().get('optional')).toBeUndefined();
    });

    it('should reject a second strategy and keep the first', () => {
      const registry = new InjectKitRegistry();
      const registration = registry.register<unknown>('service');
      registration.useClass(Service);

      expect(() => registration.useFactory(() => 'factory')).toThrow(
        /^Invalid registration for service: useFactory\(\) was called after useClass\(\)\./,
      );
      expect(registry.build().get('service')).toBeInstanceOf(Service);
    });

    it.each(['useClass', 'useFactory', 'useInstance', 'useValue', 'useArray', 'useMap'] as const)(
      'should reject %s after another strategy',
      strategy => {
        const registration = new InjectKitRegistry().register<any>('service'); // eslint-disable-line @typescript-eslint/no-explicit-any
        registration.useValue(1);

        expect(() => registration[strategy](Service)).toThrow(`${strategy}() was called after useValue()`);
      },
    );
  });

  describe('undefined dependencies', () => {
    // What a circular import yields at runtime, which the types cannot express.
    const missing = undefined as unknown as string;

    it('should name the class and constructor parameter', () => {
      class Service {}
      Injectable({ deps: ['config', missing] })(Service);
      const registry = new InjectKitRegistry();
      registry.registerValue('config', 1);
      registry.register('service').useClass(Service);

      expect(() => registry.build()).toThrow(
        /^Undefined dependency for service: constructor parameter 2 of Service is undefined\. .*circular import/,
      );
    });

    it('should name an anonymous class', () => {
      const registry = new InjectKitRegistry();
      const anonymous = (() => class {})();
      Injectable({ deps: [missing] })(anonymous);
      registry.register('service').useClass(anonymous);

      expect(() => registry.build()).toThrow('constructor parameter 1 of <anonymous> is undefined');
    });

    it('should name the array item or map entry', () => {
      class Items extends Array<unknown> {}
      class Entries extends Map<string, unknown> {}
      const arrays = new InjectKitRegistry();
      arrays.register(Items).useArray(Items).push(missing);
      const maps = new InjectKitRegistry();
      maps.register(Entries).useMap(Entries).set('fast', missing);

      expect(() => arrays.build()).toThrow('Undefined dependency for Items: array item 1 is undefined');
      expect(() => maps.build()).toThrow('Undefined dependency for Entries: map entry fast is undefined');
    });

    it('should report resolving an undefined identifier as not found', () => {
      expect(() => new InjectKitRegistry().build().get(missing)).toThrow('Registration for undefined not found');
    });
  });

  describe('circular dependencies', () => {
    it('should name a cycle reached from a registration outside it', () => {
      class Entry {}
      class A {}
      class B {}
      Injectable({ deps: [A] })(Entry);
      Injectable({ deps: [B] })(A);
      Injectable({ deps: [A] })(B);
      const registry = new InjectKitRegistry();
      registry.register(Entry).useClass(Entry);
      registry.register(A).useClass(A);
      registry.register(B).useClass(B);

      expect(() => registry.build()).toThrow(/^Circular dependency found: A -> B -> A$/);
    });

    it('should report a service that depends on itself', () => {
      class Self {}
      Injectable({ deps: [Self] })(Self);
      const registry = new InjectKitRegistry();
      registry.register(Self).useClass(Self);

      expect(() => registry.build()).toThrow(/^Circular dependency found: Self -> Self$/);
    });

    it('should walk shared dependencies once rather than once per path', () => {
      // 3^40 paths: a per-path walk would never finish.
      const registry = new InjectKitRegistry();
      let previous: string[] = [];
      for (let layer = 0; layer < 40; layer++) {
        const current: string[] = [];
        for (let i = 0; i < 3; i++) {
          class Node {}
          Injectable({ deps: previous })(Node);
          registry.register(`${layer}-${i}`).useClass(Node).asSingleton();
          current.push(`${layer}-${i}`);
        }
        previous = current;
      }

      expect(() => registry.build()).not.toThrow();
    });

    // Note: Testing circular dependencies with classes that reference each other
    // directly in constructors is difficult due to TypeScript forward reference limitations.
    // These tests verify the detection logic works when metadata is properly captured.
    it('should detect direct circular dependency', () => {
      const registry = new InjectKitRegistry();
      registry.register(ITestCircularService1).useClass(TestCircularService1);
      registry.register(ITestCircularService2).useClass(TestCircularService2);

      expect(() => {
        registry.build();
      }).toThrow('Circular dependency found: ITestCircularService1 -> ITestCircularService2 -> ITestCircularService1');
    });

    it('should detect indirect circular dependency', () => {
      const registry = new InjectKitRegistry();
      registry.register(ITestCircularService3).useClass(TestCircularService3);
      registry.register(ITestCircularService4).useClass(TestCircularService4);
      registry.register(ITestCircularService5).useClass(TestCircularService5);

      expect(() => {
        registry.build();
      }).toThrow('Circular dependency found: ITestCircularService3 -> ITestCircularService4 -> ITestCircularService5 -> ITestCircularService3');
    });
  });

  describe('dependency resolution', () => {
    it('should resolve simple dependencies using legacy reflect metadata', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      registry.register(DependentService).useClass(DependentService).asSingleton();
      const container = registry.build();
      const dependent = container.get(DependentService);
      expect(dependent.getValue()).toBe('dependent-simple');
    });

    it('should resolve deep dependencies', () => {
      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      registry.register(DependentService).useClass(DependentService).asSingleton();
      registry.register(DeepDependentService).useClass(DeepDependentService).asSingleton();
      const container = registry.build();
      const deep = container.get(DeepDependentService);
      expect(deep.getValue()).toBe('deep-dependent-simple');
    });

    it('should prefer explicit deps over legacy reflect metadata', () => {
      @Injectable()
      class ReflectDependency {
        readonly source = 'reflect';
      }

      @Injectable()
      class ExplicitDependency {
        readonly source = 'explicit';
      }

      @Injectable({ deps: [ExplicitDependency] })
      class ExplicitService {
        constructor(public dependency: ReflectDependency) {}
      }

      registry.register(ExplicitDependency).useClass(ExplicitDependency).asSingleton();
      registry.register(ExplicitService).useClass(ExplicitService).asSingleton();

      const container = registry.build();
      expect(container.get(ExplicitService).dependency).toBeInstanceOf(ExplicitDependency);
    });
  });

  describe('decorator validation', () => {
    it('should throw when class is not decorated', () => {
      class UndecoratedService {
        constructor(public simple: SimpleService) {}
      }

      registry.register(SimpleService).useClass(SimpleService).asSingleton();
      registry.register(UndecoratedService).useClass(UndecoratedService).asSingleton();
      expect(() => registry.build()).toThrow(/Declare deps with @Injectable/);
    });

    it('should allow undecorated class with no dependencies', () => {
      class NoDependencyService {
        getValue() {
          return 'no-deps';
        }
      }

      registry.register(NoDependencyService).useClass(NoDependencyService).asSingleton();
      const container = registry.build();
      expect(container.get(NoDependencyService).getValue()).toBe('no-deps');
    });
  });

  describe('captive dependency validation', () => {
    it('should throw when a singleton depends directly on a scoped registration', () => {
      @Injectable()
      class ScopedRepository {}

      @Injectable({ deps: [ScopedRepository] })
      class SingletonService {
        constructor(public repository: ScopedRepository) {}
      }

      registry.register(ScopedRepository).useClass(ScopedRepository).asScoped();
      registry.register(SingletonService).useClass(SingletonService).asSingleton();

      expect(() => registry.build()).toThrow(/Captive dependency: singleton SingletonService depends on scoped ScopedRepository/);
    });

    it('should report the full path when the scoped registration is reached through a transient', () => {
      @Injectable()
      class ScopedRepository {}

      @Injectable({ deps: [ScopedRepository] })
      class TransientMiddle {
        constructor(public repository: ScopedRepository) {}
      }

      @Injectable({ deps: [TransientMiddle] })
      class SingletonService {
        constructor(public middle: TransientMiddle) {}
      }

      registry.register(ScopedRepository).useClass(ScopedRepository).asScoped();
      registry.register(TransientMiddle).useClass(TransientMiddle).asTransient();
      registry.register(SingletonService).useClass(SingletonService).asSingleton();

      expect(() => registry.build()).toThrow(/SingletonService -> TransientMiddle -> ScopedRepository/);
    });

    it('should not traverse through an intermediate singleton', () => {
      // The intermediate singleton is itself invalid, but the outer singleton
      // must not be blamed for a scope it never holds directly.
      @Injectable()
      class LeafService {}

      @Injectable({ deps: [LeafService] })
      class InnerSingleton {
        constructor(public leaf: LeafService) {}
      }

      @Injectable({ deps: [InnerSingleton] })
      class OuterSingleton {
        constructor(public inner: InnerSingleton) {}
      }

      registry.register(LeafService).useClass(LeafService).asScoped();
      registry.register(InnerSingleton).useClass(InnerSingleton).asSingleton();
      registry.register(OuterSingleton).useClass(OuterSingleton).asSingleton();

      expect(() => registry.build()).toThrow(/singleton InnerSingleton depends on scoped LeafService/);
    });

    it('should throw when a singleton reaches a scoped registration through an array collection', () => {
      @Injectable({ deps: [NotificationArray] })
      class SingletonService {
        constructor(public notifiers: NotificationArray) {}
      }

      registry.register(EmailNotifier).useClass(EmailNotifier).asScoped();
      registry.register(NotificationArray).useArray(NotificationArray).push(EmailNotifier);
      registry.register(SingletonService).useClass(SingletonService).asSingleton();

      expect(() => registry.build()).toThrow(/SingletonService -> NotificationArray -> EmailNotifier/);
    });

    it('should allow a singleton to depend on singletons and transients', () => {
      @Injectable()
      class TransientHelper {}

      @Injectable()
      class SingletonHelper {}

      @Injectable({ deps: [TransientHelper, SingletonHelper] })
      class SingletonService {
        constructor(
          public transient: TransientHelper,
          public singleton: SingletonHelper,
        ) {}
      }

      registry.register(TransientHelper).useClass(TransientHelper).asTransient();
      registry.register(SingletonHelper).useClass(SingletonHelper).asSingleton();
      registry.register(SingletonService).useClass(SingletonService).asSingleton();

      expect(() => registry.build()).not.toThrow();
    });

    it('should allow a scoped registration to depend on a scoped registration', () => {
      @Injectable()
      class ScopedRepository {}

      @Injectable({ deps: [ScopedRepository] })
      class ScopedService {
        constructor(public repository: ScopedRepository) {}
      }

      registry.register(ScopedRepository).useClass(ScopedRepository).asScoped();
      registry.register(ScopedService).useClass(ScopedService).asScoped();

      expect(() => registry.build()).not.toThrow();
    });

    it('should allow a singleton to inject the auto-registered Container', () => {
      @Injectable({ deps: [Container] })
      class SingletonService {
        constructor(public container: Container) {}
      }

      registry.register(SingletonService).useClass(SingletonService).asSingleton();

      expect(() => registry.build()).not.toThrow();
    });
  });
});
