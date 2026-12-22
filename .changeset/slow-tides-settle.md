---
'injectkit': patch
---

Make concurrent `disposeAsync()` calls wait for the same disposal.

A second call made while disposal was still running resolved immediately, so a caller could continue, or exit the process, before resources were released. Concurrent calls now wait for the disposal in progress and share its outcome, including a failure. Calls made after it settles are still no-ops, and a service whose disposer directly disposes its own container still does not block.
