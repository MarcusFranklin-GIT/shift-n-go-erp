# Remove "Net value" from the screens

Owner's request, 2026-12-25. Net value is always the same as total capital (free balance + in cars), so showing both confuses.

- [x] `/capital` and `/investors/[id]`: card removed; Total capital is double width, so every row stays full.
- [x] `/investors`: the column was the only total in the list, so it is renamed "Total capital" (same figure).
- [x] Feature docs and `docs/fix-plan.md`.

The services still return `net_value`; no money rule, amount or stored data changes.
