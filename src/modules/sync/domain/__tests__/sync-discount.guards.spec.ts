import {
  isSaleCreatePayload,
  validateTypedSyncPushEntry,
} from '../sync-payload.guards';
import { SyncPushEntry } from '../../application/sync.types';

// Sale-level manual discount metadata carried by sale_create payloads.
// Shapes mirror the desktop outbox: confirmed zero is "0.00" with null modality
// and percentage; unknown (legacy or never recorded) is all fields absent or null.
// Guards validate shape and consistency only; amounts are never recalculated.

const basePayload = {
  total: '100.00',
  items: [{ quantity: 1, unitPrice: '100.00', subtotal: '100.00' }],
  payments: [{ method: 'cash', amount: '100.00' }],
};

function saleCreateEntry(payload: Record<string, unknown>): SyncPushEntry {
  return {
    id: 'outbox-discount-1',
    idempotency_key: 'idem-discount-1',
    operation_type: 'sale_create',
    aggregate_type: 'sale',
    aggregate_id: 'sale-discount-1',
    actor_user_id: 'user-1',
    payload,
    created_at: '2026-08-17T00:00:00.000Z',
  } as SyncPushEntry;
}

describe('sale_create manual discount metadata guards', () => {
  describe('accepted shapes', () => {
    it('accepts a legacy payload without any discount fields as unknown', () => {
      expect(isSaleCreatePayload(basePayload)).toBe(true);
    });

    it('accepts a fixed discount with amount and no percentage', () => {
      expect(
        isSaleCreatePayload({
          ...basePayload,
          manual_discount_amount: '20.00',
          manual_discount_modality: 'fixed',
          manual_discount_percentage: null,
        }),
      ).toBe(true);
    });

    it('accepts a percentage discount with amount and exact percentage string', () => {
      expect(
        isSaleCreatePayload({
          ...basePayload,
          manual_discount_amount: '15.00',
          manual_discount_modality: 'percentage',
          manual_discount_percentage: '10.00',
        }),
      ).toBe(true);
    });

    it('accepts a confirmed zero with null modality and percentage', () => {
      expect(
        isSaleCreatePayload({
          ...basePayload,
          manual_discount_amount: '0.00',
          manual_discount_modality: null,
          manual_discount_percentage: null,
        }),
      ).toBe(true);
    });

    it('accepts all discount fields null as unknown', () => {
      expect(
        isSaleCreatePayload({
          ...basePayload,
          manual_discount_amount: null,
          manual_discount_modality: null,
          manual_discount_percentage: null,
        }),
      ).toBe(true);
    });

    it('accepts fixed with percentage omitted entirely', () => {
      expect(
        isSaleCreatePayload({
          ...basePayload,
          manual_discount_amount: '5.00',
          manual_discount_modality: 'fixed',
        }),
      ).toBe(true);
    });
  });

  describe('rejected shapes and contents', () => {
    const invalidCases: [string, Record<string, unknown>][] = [
      ['unknown modality', { manual_discount_amount: '5.00', manual_discount_modality: 'bogus', manual_discount_percentage: null }],
      ['fixed without amount', { manual_discount_amount: null, manual_discount_modality: 'fixed', manual_discount_percentage: null }],
      ['fixed carrying a percentage', { manual_discount_amount: '5.00', manual_discount_modality: 'fixed', manual_discount_percentage: '10.00' }],
      ['percentage without percentage', { manual_discount_amount: '5.00', manual_discount_modality: 'percentage', manual_discount_percentage: null }],
      ['percentage without amount', { manual_discount_amount: null, manual_discount_modality: 'percentage', manual_discount_percentage: '10.00' }],
      ['non-zero amount with null modality', { manual_discount_amount: '5.00', manual_discount_modality: null, manual_discount_percentage: null }],
      ['percentage present with null modality', { manual_discount_amount: '0.00', manual_discount_modality: null, manual_discount_percentage: '10.00' }],
      ['negative amount', { manual_discount_amount: '-1.00', manual_discount_modality: 'fixed', manual_discount_percentage: null }],
      ['negative percentage', { manual_discount_amount: '5.00', manual_discount_modality: 'percentage', manual_discount_percentage: '-10.00' }],
      ['exponent notation amount', { manual_discount_amount: '1e3', manual_discount_modality: 'fixed', manual_discount_percentage: null }],
      ['non-finite amount', { manual_discount_amount: 'Infinity', manual_discount_modality: 'fixed', manual_discount_percentage: null }],
      ['NaN percentage', { manual_discount_amount: '5.00', manual_discount_modality: 'percentage', manual_discount_percentage: 'NaN' }],
      ['more than two decimals', { manual_discount_amount: '1.234', manual_discount_modality: 'fixed', manual_discount_percentage: null }],
      ['numeric amount instead of string', { manual_discount_amount: 20, manual_discount_modality: 'fixed', manual_discount_percentage: null }],
      ['empty amount string', { manual_discount_amount: '', manual_discount_modality: 'fixed', manual_discount_percentage: null }],
    ];

    it.each(invalidCases)('rejects %s', (_label, discount) => {
      expect(isSaleCreatePayload({ ...basePayload, ...discount })).toBe(false);
    });
  });

  describe('push boundary', () => {
    it('accepts a valid fixed discount entry', () => {
      const result = validateTypedSyncPushEntry(
        saleCreateEntry({
          ...basePayload,
          manual_discount_amount: '20.00',
          manual_discount_modality: 'fixed',
          manual_discount_percentage: null,
        }),
      );
      expect(result.ok).toBe(true);
    });

    it('rejects an invalid discount entry before any handler runs', () => {
      const result = validateTypedSyncPushEntry(
        saleCreateEntry({
          ...basePayload,
          manual_discount_amount: '-20.00',
          manual_discount_modality: 'fixed',
          manual_discount_percentage: null,
        }),
      );
      expect(result).toEqual({
        ok: false,
        reason: "Invalid payload for operation 'sale_create'.",
      });
    });
  });
});
