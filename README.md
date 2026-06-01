# SOASAP Node.js SDK

Lightweight, production-ready feature flags SDK for Node.js (18+).

- **Lock-free hot path** (`O(1)` reads)
- **Zero network calls** on application startup (with disk cache)
- **Real-time updates** via SSE (Server-Sent Events)
- **Persistent disk cache** for instant cold starts
- **Graceful offline behavior** and resilient reconnect
- **Zero runtime dependencies**

## Why SOASAP?

Most feature flag platforms are built for enterprises. SOASAP focuses on:

- low-latency local evaluation
- minimal dependencies
- zero startup impact
- resilient offline behavior
- simple integration with Node.js applications

## Installation

```bash
npm install @soasap-com/node-sdk
```

## Quick Start

```typescript
import { createSoasapClient } from '@soasap-com/node-sdk';

const flags = createSoasapClient({
  apiKey: process.env.SOASAP_API_KEY!,
  preload: true,
});

// Sync reads — never throw, never hit the network
if (flags.getBool('new-checkout')) {
  console.log('New checkout enabled');
}
```

## Startup & Synchronization

SOASAP uses a non-blocking background architecture so feature flagging **never blocks your application startup**.

### Immediate synchronization (recommended)

```typescript
const flags = createSoasapClient({
  apiKey: process.env.SOASAP_API_KEY!,
  preload: true,
});
```

- **Cold start**: loads the last snapshot from disk while the SSE connection is established.
- **Non-blocking**: does not `await` network I/O during module init; your server keeps booting even if the API is down.

### Lazy synchronization (optional)

```typescript
const flags = createSoasapClient({
  apiKey: process.env.SOASAP_API_KEY!,
});
```

The SSE worker starts on the **first** flag read. Until then you get disk cache or defaults.

## Typed flag access

```typescript
flags.getBool('feature-x');
flags.getNumber('rate-limit', 100);
flags.getString('ui-theme', 'light');
flags.getJson<CheckoutConfig>('checkout-config');
```

```typescript
interface CheckoutConfig {
  enableUpsells: boolean;
  maxItems: number;
}
```

JSON keys from the dashboard are returned as stored (typically `camelCase`). Map to your types accordingly.

## Production safety

- **Immutable snapshots**: readers never see partial updates.
- **Memory cap**: SSE parser enforces a 5 MB payload limit.
- **Payload validation**: root must be a JSON object `{}`.
- **Disk debounce**: writes coalesced to at most once every ~2.5 seconds.

## Offline & failure resiliency

| Scenario                    | Behavior                         |
| --------------------------- | -------------------------------- |
| API unavailable             | Uses stale cached flags          |
| SSE disconnected            | Keeps last known snapshot        |
| First startup without cache | Returns default values           |
| Invalid payload             | Payload ignored                  |
| Disk cache failure          | In-memory mode continues         |
| Persistent network issues   | Automatic reconnect with backoff |

**Getters never throw.**

## Disk cache locations

| Platform      | Location                                      |
| ------------- | --------------------------------------------- |
| Windows       | `%LOCALAPPDATA%\soasap\cache`                 |
| Linux / macOS | `~/.local/share/soasap/cache`                 |

Override:

```typescript
createSoasapClient({
  apiKey: '...',
  cacheDirectory: '/custom/path',
});
```

## Error handling

```typescript
import { SoasapErrorSource, createSoasapClient } from '@soasap-com/node-sdk';

createSoasapClient({
  apiKey: '...',
  onError: (ctx) => {
    console.error(`[${ctx.source}] transient=${ctx.isTransient}`, ctx.exception.message);
  },
});
```

Sources: `SoasapErrorSource.Network`, `.Disk`, `.Parser`.

## Graceful shutdown

```typescript
await flags.close();
```

Cancels SSE, flushes disk (up to 5s), and releases resources.

## Architecture

```
[Hot Path]   getBool() → currentSnapshot ref → O(1) lookup
                              ↑
                              | (atomic reference swap)
[Background] SSE → SseEventParser (5MB cap) → DiskWriteCoalescer → disk
```

Use **one client instance per process** on the main thread. Do not share across `worker_threads` without IPC.

## Express example

```typescript
import express from 'express';
import { createSoasapClient } from '@soasap-com/node-sdk';

const flags = createSoasapClient({
  apiKey: process.env.SOASAP_API_KEY!,
  preload: true,
});

const app = express();

app.use((req, _res, next) => {
  (req as express.Request & { soasap: typeof flags }).soasap = flags;
  next();
});

app.get('/', (req, res) => {
  const client = (req as express.Request & { soasap: typeof flags }).soasap;
  if (client.getBool('maintenance-mode')) {
    res.status(503).send('Maintenance');
    return;
  }
  res.send('OK');
});

process.on('SIGTERM', async () => {
  await flags.close();
  process.exit(0);
});
```

## Supported runtimes

- Node.js 18, 20, 22+

## Design principles

- Never block application startup
- Never crash the host process
- Prefer stale data over failure
- Keep the hot path fast
- Make network failures invisible to request handlers
- Keep the API minimal and predictable

## Roadmap

- Polling fallback mode
- Strongly-typed flag helpers
- Framework middleware packages
- Metrics hooks
- SDK diagnostics API

## License

MIT

## Website

[https://soasap.com](https://soasap.com)
