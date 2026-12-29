# Trip cover optimization

All seven existing decorative cover images are encoded as WebP from the local original JPEGs, keeping the same pixel dimensions and framing; embedded color profiles were converted to sRGB where present. The application uses WebP in the trip cover and demo card. Original JPEGs stay available for old links/cached clients.

| Asset | Original JPEG bytes | WebP bytes |
| --- | ---: | ---: |
| beach | 112467 | 50924 |
| clouds | 100302 | 46338 |
| dalat | 255987 | 174352 |
| halong | 125063 | 59020 |
| hoian | 194633 | 98038 |
| lake | 140488 | 73506 |
| ocean | 59760 | 19348 |
| **Total** | **988700** | **521526** |

47.25% lower combined image payload (not a claim about overall page latency). Visually compared original and WebP at common card dimensions. No new photograph sources, no change to user-uploaded photos or pose gallery.
