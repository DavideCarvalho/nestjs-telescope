---
"@dudousxd/nestjs-telescope-official": minor
---

Support the 1.0 releases of `@nestjs/ai`, `@nestjs/authentication` and `@nestjs/authorization`: the peer ranges are now `^0.0.2 || ^1.0.0`, `^0.1.5 || ^1.0.0` and `^0.1.3 || ^1.0.0`. The auth watcher records the two events `@nestjs/authentication` 1.0 adds, `passkey-refused` (its `reason`) and `handoff-refused` (its `reason` and `userId`), both tagged `failed` and shown as failures on the dashboard card. The new `magic-link-refused` reasons (`code`, `locked`) are recorded as they come.
