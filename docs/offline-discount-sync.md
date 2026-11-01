# Offline sale discount metadata in sync

Queued `sale_create` operations from the desktop now carry the sale-level manual discount. The backend validates it and passes it to the existing sale repository fields. No schema, entity, or migration changes.

## Quick path

1. Desktop enqueues `sale_create` with three flat optional fields next to `total`, `items`, and `payments`.
2. `validateTypedSyncPushEntry` (push boundary) rejects invalid discount metadata before any handler runs.
3. `SaleSyncHandler` maps the three fields to `SaleCreateInput` unchanged.
4. Verify with the isolated test run listed under Checklist.

## Wire contract

| Field | Type | Meaning |
|-------|------|---------|
| `manual_discount_amount` | exact decimal string or `null` | Sale-level discount amount as captured. Not recalculated. |
| `manual_discount_modality` | `"fixed"`, `"percentage"`, or `null` | Discount kind. `null` with no discount means confirmed zero or unknown. |
| `manual_discount_percentage` | exact decimal string or `null` | Percentage as captured. Present only for `"percentage"`. |

## Details

| Case | Wire values | Stored as | Accepted |
|------|-------------|-----------|----------|
| Legacy payload (fields omitted) | none present | unknown (`NULL`) | yes |
| Confirmed zero (new desktop sale, no discount) | `"0.00"`, `null`, `null` | `0.00` | yes |
| Fixed discount | amount string, `"fixed"`, `null` | amount, `fixed` | yes |
| Percentage discount | amount string, `"percentage"`, percentage string | all three | yes |
| Unknown with fields present | `null`, `null`, `null` | `NULL` | yes |
| Invalid shape or contents | see below | not persisted | no |

Rejected inputs:

- Modality outside `fixed`, `percentage`, `null`.
- `fixed` with a missing amount, or with a percentage.
- `percentage` with a missing amount or missing percentage.
- `null` modality with a non-zero amount, or with a percentage.
- Amounts or percentages that are negative, non-finite, exponent notation, not strings, empty, or with more than two decimals. The check reuses `validateMoneyString`.

Line items and payments are never changed by this metadata. The discount is not allocated to product lines.

## Checklist

- [ ] Legacy `sale_create` payloads without discount fields still map to `undefined` and keep their existing repository call shape.
- [ ] Confirmed zero maps to `"0.00"` with null modality and percentage, not to unknown.
- [ ] Invalid discount metadata is rejected at `validateTypedSyncPushEntry`, so `SaleRepositoryPort.create` is never called.
- [ ] Isolated run passes: `node node_modules/jest/bin/jest.js --runInBand --config jest.offline-discount.config.cjs` (4 suites, 86 tests).
- [ ] Type check passes: `node node_modules/typescript/bin/tsc --noEmit --incremental false -p tsconfig.json`.

## Not established here

- Real backend sync against the remote database, rollout compatibility, and multi-device behavior. These tests use mocked repositories only.
- Remote schema compatibility: the repository model in source already defines these fields, but the deployed database was not inspected. This change adds no schema or migration.
- Backfill of historical outbox rows. They are not rewritten, and discounts are not inferred for them.
- Producer validation parity: desktop IPC currently checks string types, while this receiver also checks decimal contents. Malformed strings can be accepted locally and rejected during sync; no standard checkout path producing them was established.

## Next step

Run the desktop offline subset and the backend isolated suite together in an independent verification pass before any commit or delivery step.
