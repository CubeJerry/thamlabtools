# thamlabtools

Consolidated browser-based bench and analysis tools for the Tham Lab, published on GitHub Pages at [cubejerry.github.io/thamlabtools](https://cubejerry.github.io/thamlabtools/).

## Tools

| Tool | Live app | Source & notes |
| --- | --- | --- |
| **Candidate Order Desk** | [Open](https://cubejerry.github.io/thamlabtools/candidate-order-desk/dist/) | [candidate-order-desk/README.md](candidate-order-desk/README.md) |
| **BLI Curves** | [Open](https://cubejerry.github.io/thamlabtools/bli-curves/) | [bli-curves/README.md](bli-curves/README.md) |
| **AlpSeq Cladogram Studio** | [Open](https://cubejerry.github.io/thamlabtools/alpseq-cladogram-studio/) | [alpseq-cladogram-studio/README.md](alpseq-cladogram-studio/README.md) |
| **Gel Labeller** | [Open](https://cubejerry.github.io/thamlabtools/gel-label/) | [gel-label/README.md](gel-label/README.md) |
| **Plate Viewer** | [Open](https://cubejerry.github.io/thamlabtools/plate-viewer/) | [plate-viewer/README.md](plate-viewer/README.md) |
| **proTham** | [Open](https://cubejerry.github.io/thamlabtools/protham/) | [protham/README.md](protham/README.md) |

## Development and testing

- **Candidate Order Desk**: after editing `candidate-order-desk/` source files, run `python3 candidate-order-desk/build.py` and `node candidate-order-desk/tests/check.cjs`, then commit the rebuilt `candidate-order-desk/dist/index.html`.
- **BLI Curves**: run `npm --prefix bli-curves run check` and `npm --prefix bli-curves test`.
- **Plate Viewer worker**: backend Cloudflare Worker source lives in `plate-viewer/worker/`; run `npm --prefix plate-viewer/worker test`.

## GitHub Pages

Published from branch `main`, folder `/ (root)`. `.nojekyll` disables Jekyll processing so all static assets serve directly.
