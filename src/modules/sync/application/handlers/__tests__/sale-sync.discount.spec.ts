import { SaleSyncHandler } from '../sale-sync.handler';
import { SaleRepositoryPort } from '../../../../sales/application/sale.repository.port';
import { Sale } from '../../../../sales/domain/sale.entity';
import { SaleCreateEntry } from '../../../domain/sync-payloads';
import { validateTypedSyncPushEntry } from '../../../domain/sync-payload.guards';

// Mocked repository only: no TypeORM bootstrap, no database, no network.
// Discount metadata is sale-level. Items and payments must reach the repository
// exactly as sent, with no allocation of the discount to product lines.

function buildEntry(payload: Record<string, unknown>): SaleCreateEntry {
  return {
    id: 'entry-discount-1',
    idempotency_key: 'idem-discount-1',
    operation_type: 'sale_create',
    aggregate_type: 'sale',
    aggregate_id: 'sale-client-discount-1',
    actor_user_id: 'user-cashier-1',
    payload: {
      saleId: 'sale-client-discount-1',
      total: '90.00',
      items: [
        {
          productId: 'prod-discount-1',
          name: 'Synthetic line',
          quantity: 2,
          unitPrice: '50.00',
          subtotal: '100.00',
          discountAmount: '0.00',
        },
      ],
      payments: [{ method: 'cash', amount: '90.00' }],
      createdAt: '2026-11-01T00:00:00.000Z',
      ...payload,
    },
    created_at: '2026-11-01T00:00:00.000Z',
  } as SaleCreateEntry;
}

describe('SaleSyncHandler — sale-level manual discount metadata', () => {
  let handler: SaleSyncHandler;
  let saleRepo: jest.Mocked<SaleRepositoryPort>;

  beforeEach(() => {
    saleRepo = {
      create: jest.fn(),
      findByUser: jest.fn(),
      findPageByUser: jest.fn(),
      findByIdForUser: jest.fn(),
      findByIdForUserForUpdate: jest.fn(),
      markInvoiceIssued: jest.fn(),
      transitionInvoiceStatus: jest.fn(),
    } as unknown as jest.Mocked<SaleRepositoryPort>;
    saleRepo.create.mockResolvedValue({ id: 'sale-srv-discount' } as Sale);

    handler = new SaleSyncHandler(saleRepo);
  });

  it('passes a fixed discount amount and modality exactly to the repository', async () => {
    const entry = buildEntry({
      manual_discount_amount: '10.00',
      manual_discount_modality: 'fixed',
      manual_discount_percentage: null,
    });

    await handler.handle(entry);

    const input = saleRepo.create.mock.calls[0][0];
    expect(input).toMatchObject({
      manual_discount_amount: '10.00',
      manual_discount_modality: 'fixed',
      manual_discount_percentage: null,
    });
  });

  it('passes a percentage discount with its exact percentage string and does not recalculate', async () => {
    const entry = buildEntry({
      manual_discount_amount: '9.00',
      manual_discount_modality: 'percentage',
      manual_discount_percentage: '10.00',
    });

    await handler.handle(entry);

    expect(saleRepo.create.mock.calls[0][0]).toMatchObject({
      manual_discount_amount: '9.00',
      manual_discount_modality: 'percentage',
      manual_discount_percentage: '10.00',
    });
  });

  it('passes a confirmed zero as "0.00" with null modality and percentage', async () => {
    const entry = buildEntry({
      manual_discount_amount: '0.00',
      manual_discount_modality: null,
      manual_discount_percentage: null,
    });

    await handler.handle(entry);

    expect(saleRepo.create.mock.calls[0][0]).toMatchObject({
      manual_discount_amount: '0.00',
      manual_discount_modality: null,
      manual_discount_percentage: null,
    });
  });

  it('leaves legacy payloads without discount fields as unknown (undefined), not confirmed zero', async () => {
    await handler.handle(buildEntry({}));

    const input = saleRepo.create.mock.calls[0][0];
    expect(input.manual_discount_amount).toBeUndefined();
    expect(input.manual_discount_modality).toBeUndefined();
    expect(input.manual_discount_percentage).toBeUndefined();
  });

  it('keeps item and payment mapping unchanged when discount metadata is present', async () => {
    await handler.handle(
      buildEntry({
        manual_discount_amount: '10.00',
        manual_discount_modality: 'fixed',
        manual_discount_percentage: null,
      }),
    );

    const input = saleRepo.create.mock.calls[0][0];
    expect(input.items).toEqual([
      {
        product_id: 'prod-discount-1',
        name: 'Synthetic line',
        description: null,
        quantity: 2,
        unit_price: '50.00',
        subtotal: '100.00',
        discount_amount: '0.00',
      },
    ]);
    expect(input.payment_methods).toEqual([{ method: 'cash', amount: '90.00' }]);
    expect(input.total).toBe('90.00');
  });

  it('never reaches the repository for invalid discount metadata at the push boundary', async () => {
    const entry = buildEntry({
      manual_discount_amount: '10.00',
      manual_discount_modality: 'percentage',
      manual_discount_percentage: null,
    });

    const validation = validateTypedSyncPushEntry(entry);
    if (validation.ok) {
      await handler.handle(validation.entry as SaleCreateEntry);
    }

    expect(validation.ok).toBe(false);
    expect(saleRepo.create).not.toHaveBeenCalled();
  });
});
