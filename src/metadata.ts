import 'reflect-metadata';
import { Abstract, Constructor, Lifetime, Identifier } from './interfaces.js';

/**
 * Service metadata captured from decorators.
 */
export interface ServiceMetadata {
  /** Whether the class is eligible for metadata-driven registration. */
  injectable: boolean;

  /** Optional default lifetime used when no fluent lifetime is configured. */
  lifetime?: Lifetime;

  /** Optional token that this class provides during auto-registration. */
  provide?: Identifier<unknown>;

  /** Explicit constructor dependency tokens, in constructor parameter order. */
  deps?: readonly Identifier<unknown>[];
}

/**
 * Metadata abstraction used by the DI runtime.
 * Implementations can prefer InjectKit's explicit metadata while still
 * supporting legacy reflection metadata for backwards compatibility.
 */
export interface MetadataRegistry {
  /**
   * Defines or merges service metadata for a decorated class.
   * @param target The class or abstract class receiving metadata.
   * @param metadata Metadata fields to store.
   */
  defineServiceMetadata(target: Constructor<unknown> | Abstract<unknown>, metadata: Partial<ServiceMetadata>): void;

  /**
   * Reads service metadata for a class.
   * @param target The class or abstract class to inspect.
   * @returns Stored metadata, or undefined if no metadata exists.
   */
  getServiceMetadata(target: Constructor<unknown> | Abstract<unknown>): ServiceMetadata | undefined;

  /**
   * Returns all classes that have received service metadata.
   * @returns Decorated classes known to the registry.
   */
  getDecoratedClasses(): readonly (Constructor<unknown> | Abstract<unknown>)[];

  /**
   * Resolves constructor dependency tokens for a class.
   * @param target The class or abstract class to inspect.
   * @param parents Parent class path used for inherited dependency diagnostics.
   * @returns Constructor dependency tokens in parameter order.
   */
  getConstructorDependencies(target: Constructor<unknown> | Abstract<unknown>, parents?: string[]): Identifier<unknown>[];
}

/**
 * Default metadata registry implementation for DI metadata, explicit constructor
 * dependencies and legacy reflect-metadata fallback.
 *
 * Decorators always record on the shared registry from {@link getDefaultMetadataRegistry}.
 * A separate instance isolates auto-registration: {@link getDecoratedClasses} lists only
 * classes defined through that instance. What a decorator says about a class (its
 * lifetime, token and deps) still applies when the class is used explicitly.
 */
export class DefaultMetadataRegistry implements MetadataRegistry {
  /** Metadata is held weakly so decorated classes can still be garbage-collected. */
  private readonly serviceMetadata = new WeakMap<Constructor<unknown> | Abstract<unknown>, ServiceMetadata>();

  /** Ordered set of decorated classes used by auto-registration. */
  private readonly decoratedClasses = new Set<Constructor<unknown> | Abstract<unknown>>();

  /**
   * Defines or merges service metadata for a decorated class.
   * Repeated decorators cooperate by preserving existing fields that are not
   * supplied by the newer decorator. On a separate instance the starting point is
   * the class's decorator metadata, and the shared registry is left unchanged.
   * @param target The class or abstract class receiving metadata.
   * @param metadata Metadata fields to store.
   */
  defineServiceMetadata(target: Constructor<unknown> | Abstract<unknown>, metadata: Partial<ServiceMetadata>): void {
    const current = this.getServiceMetadata(target) ?? { injectable: false };
    const next: ServiceMetadata = {
      ...current,
      ...metadata,
      deps: metadata.deps ? [...metadata.deps] : current.deps,
      injectable: metadata.injectable ?? current.injectable,
    };

    this.serviceMetadata.set(target, next);
    this.decoratedClasses.add(target);
  }

  /**
   * Reads service metadata for a class, falling back to what its decorators recorded
   * on the shared registry when this instance holds none.
   * @param target The class or abstract class to inspect.
   * @returns Stored metadata, or undefined if no metadata exists.
   */
  getServiceMetadata(target: Constructor<unknown> | Abstract<unknown>): ServiceMetadata | undefined {
    const metadata = this.serviceMetadata.get(target);
    if (metadata || this === defaultMetadataRegistry) {
      return metadata;
    }

    return defaultMetadataRegistry.getServiceMetadata(target);
  }

  /**
   * Returns decorated classes known to the default metadata registry.
   * @returns A snapshot array of decorated classes.
   */
  getDecoratedClasses(): readonly (Constructor<unknown> | Abstract<unknown>)[] {
    return Array.from(this.decoratedClasses);
  }

  /**
   * Resolves constructor dependency tokens from explicit decorator metadata first,
   * then from legacy reflect metadata when explicit deps are absent. If neither
   * exists and the class adds no constructor parameters of its own, base classes
   * are inspected by the same rules so derived services can inherit dependency
   * declarations from decorated or reflected base classes. A derived class that
   * does declare parameters must describe them itself: the base class's
   * dependencies need not match them, and guessing would inject the wrong types.
   * Array and Map subclasses are treated as collection containers and do not need
   * constructor dependency declarations.
   * @param target The class or abstract class to inspect.
   * @param parents Parent class path used for inherited dependency diagnostics.
   * @returns Constructor dependency tokens in parameter order.
   * @throws {Error} If dependencies are missing for a parameterized constructor.
   */
  getConstructorDependencies(target: Constructor<unknown> | Abstract<unknown>, parents: string[] = []): Identifier<unknown>[] {
    const metadata = this.getServiceMetadata(target);
    if (metadata?.deps !== undefined) {
      if (metadata.deps.length < target.length) {
        throw new Error(`Service dependencies incomplete: ${[...parents, target.name].join(' -> ')}`);
      }

      return [...metadata.deps];
    }

    const reflectedDependencies = this.getReflectConstructorDependencies(target, parents);
    if (reflectedDependencies) {
      return reflectedDependencies;
    }

    const baseClass = this.getBaseClass(target);
    if (baseClass === Array || baseClass === Map) {
      return [];
    }

    // An implicit derived constructor has a length of 0, so a non-zero length means
    // the class declares its own parameters and cannot reuse the base's dependencies.
    if (baseClass && target.length === 0) {
      return this.getConstructorDependencies(baseClass, [...parents, target.name]);
    }

    if (target.length > 0) {
      throw new Error(
        `Service dependency metadata unavailable: ${[...parents, target.name].join(' -> ')}. ` +
          'Declare deps with @Injectable({ deps: [...] }) or enable legacy reflection metadata with emitDecoratorMetadata and reflect-metadata.',
      );
    }

    return [];
  }

  /**
   * Reads TypeScript legacy design:paramtypes metadata when available.
   * Explicit InjectKit deps are preferred by getConstructorDependencies(), so this
   * fallback only runs for classes that did not opt into explicit metadata.
   * Only the class's own metadata is read. Reflect.getMetadata() would walk to the
   * base class, bypassing its explicit deps and ignoring a constructor override.
   * @param target The class or abstract class to inspect.
   * @param parents Parent class path used for diagnostics.
   * @returns Reflected constructor dependencies, or undefined when no legacy metadata exists.
   * @throws {Error} If reflected metadata exists but does not describe all required parameters.
   */
  private getReflectConstructorDependencies(target: Constructor<unknown> | Abstract<unknown>, parents: string[]): Identifier<unknown>[] | undefined {
    const reflected = Reflect.getOwnMetadata('design:paramtypes', target);
    if (!Array.isArray(reflected)) {
      return undefined;
    }

    if (reflected.length < target.length) {
      throw new Error(
        `Service dependency metadata incomplete: ${[...parents, target.name].join(' -> ')}. ` +
          'Declare deps with @Injectable({ deps: [...] }) or enable legacy reflection metadata with emitDecoratorMetadata and reflect-metadata.',
      );
    }

    return reflected as Identifier<unknown>[];
  }

  /**
   * Gets the base class of a given target class by inspecting its prototype chain.
   * @template T The type of the target.
   * @template B The type of the base class.
   * @param target The abstract class or constructor to inspect.
   * @returns The base class constructor, or undefined if the target extends Object directly.
   */
  private getBaseClass<T extends B, B>(target: Abstract<T>) {
    const baseClass = Object.getPrototypeOf(target.prototype).constructor;
    if (baseClass === Object) {
      return undefined;
    }

    return baseClass as Constructor<B> | Abstract<B>;
  }
}

const defaultMetadataRegistry: DefaultMetadataRegistry = new DefaultMetadataRegistry();

/**
 * Returns the shared metadata registry used by decorators and default registries.
 * This is global metadata, not a global runtime container.
 * @returns The shared metadata registry.
 */
export const getDefaultMetadataRegistry = (): MetadataRegistry => defaultMetadataRegistry;
