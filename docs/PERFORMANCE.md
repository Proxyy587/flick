# Performance (measured 2026-12-05, Chromium headless on an Apple-silicon Mac)
Served from localhost, so **no network latency is included**; treat these as a floor, not a field result.

| Page | LCP | CLS | Transferred (uncompressed) |
| --- | --- | --- | --- |
| Home | 32 ms | 0 | 522 KB (HTML, JS, CSS, fonts) |
| Tool page | 44 ms | 0 | 525 KB |
| Home, 4× CPU slowdown | 76 ms | 0 | 499 KB |

- All JS chunks together: 1.3 MB raw, 455 KB gzip (a page loads a subset; tools run in a Worker bundle loaded on first use).
- Static export 5.1 MB. macOS app bundle 6.5 MB; idle ~100 MB RSS, ~0.3% CPU.
- Not measured: Lighthouse on a real network, large-file throughput, memory on 100 MB inputs, Windows/Linux resource use.
