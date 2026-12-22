---
'injectkit': patch
---

Accept primitives in override types.

`registry.build({ overrides: [{ token: 'PORT', useValue: 3000 }] })` and `container.override('PORT', 3000)` worked at runtime but were type errors, even though the same values were accepted by `registerValue()` and `useValue()`. Both now take any value of the identifier's type.
