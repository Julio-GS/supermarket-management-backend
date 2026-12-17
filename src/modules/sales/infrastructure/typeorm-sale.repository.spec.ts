import * as crypto from "crypto";
import { Repository } from "typeorm";
import { TypeOrmSaleRepository } from "./typeorm-sale.repository";
import { SaleEntity } from "./typeorm-sale.entity";
import { SaleItemEntity } from "./typeorm-sale-item.entity";
import { SalePaymentMethodEntity } from "./typeorm-sale-payment-method.entity";
import { SaleTicketAllocationEntity } from "./typeorm-sale-ticket-allocation.entity";
import { ProductEntity } from "../../products/infrastructure/typeorm-product.entity";
import { saleProjection } from "../../../shared/read-model/projection";

jest.mock("crypto", () => ({
  randomUUID: jest.fn(),
}));

describe("TypeOrmSaleRepository", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  const saleId = "00000000-0000-0000-0000-000000000001";
  const itemId1 = "00000000-0000-0000-0000-000000000002";

  it("applies the sale projection preset and split allocation join for user page reads", async () => {
    const qb = createQueryBuilderMock();
    const saleRepo = {
      createQueryBuilder: jest.fn(() => qb),
    } as unknown as Repository<SaleEntity>;

    const repository = new TypeOrmSaleRepository(
      saleRepo,
      {} as Repository<SaleItemEntity>,
      {} as Repository<SalePaymentMethodEntity>,
      {} as Repository<SaleTicketAllocationEntity>,
      createProductRepoMock(),
    );

    await repository.findPageByUser("user-id", {
      page: 4,
      limit: 10,
      sort: "total:asc",
    });

    expect(qb.select).toHaveBeenCalledWith(
      saleProjection.list.map((field) => `sale.${field}`),
    );
    expect(qb.leftJoin).toHaveBeenCalledWith("sale.items", "item");
    expect(qb.leftJoin).toHaveBeenCalledWith(
      "sale.payment_methods",
      "payment_method",
    );
    expect(qb.leftJoin).toHaveBeenCalledWith(
      "sale.split_ticket_allocations",
      "split_ticket_allocation",
    );
    expect(qb.addSelect).toHaveBeenCalledWith([
      "item.id",
      "item.sale_id",
      "item.product_id",
      "item.name",
      "item.description",
      "item.iva",
      "item.quantity",
      "item.unit_price",
      "item.subtotal",
      "item.discount_amount",
      "item.applied_promotions",
      "item.applied_promotion_id",
      "item.applied_promotion_type",
    ]);
    expect(qb.addSelect).toHaveBeenCalledWith([
      "payment_method.id",
      "payment_method.sale_id",
      "payment_method.method",
      "payment_method.amount",
    ]);
    expect(qb.addSelect).toHaveBeenCalledWith([
      "split_ticket_allocation.id",
      "split_ticket_allocation.sale_id",
      "split_ticket_allocation.sale_item_id",
      "split_ticket_allocation.ticket_group_label",
      "split_ticket_allocation.quantity",
    ]);
    expect(qb.leftJoinAndSelect).not.toHaveBeenCalled();
    expect(qb.where).toHaveBeenCalledWith("sale.user_id = :user_id", {
      user_id: "user-id",
    });
    expect(qb.skip).toHaveBeenCalledWith(30);
    expect(qb.take).toHaveBeenCalledWith(10);
    expect(qb.getManyAndCount).toHaveBeenCalledTimes(1);
  });

  it("persists payment methods and split ticket allocations when creating a sale", async () => {
    const randomUUID = crypto.randomUUID as jest.MockedFunction<typeof crypto.randomUUID>;
    randomUUID.mockReturnValueOnce(saleId).mockReturnValueOnce(itemId1);

    const itemRepo = {
      create: jest.fn((input) => input),
    } as unknown as Repository<SaleItemEntity>;
    const paymentMethodRepo = {
      create: jest.fn((input) => input),
    } as unknown as Repository<SalePaymentMethodEntity>;
    const ticketAllocationRepo = {
      create: jest.fn((input) => input),
    } as unknown as Repository<SaleTicketAllocationEntity>;
    const saleRepo = {
      create: jest.fn((input) => input),
      save: jest.fn().mockResolvedValue(
        buildSaleEntity({
          id: saleId,
          items: [
            {
              id: itemId1,
              sale_id: saleId,
              product_id: "product-id",
              quantity: 3,
              unit_price: "121.00",
              subtotal: "363.00",
              applied_promotions: [],
            } as unknown as SaleItemEntity,
          ],
          split_ticket_allocations: [
            {
              id: "alloc-1",
              sale_id: saleId,
              sale_item_id: itemId1,
              ticket_group_label: "A",
              quantity: 2,
            } as SaleTicketAllocationEntity,
            {
              id: "alloc-2",
              sale_id: saleId,
              sale_item_id: itemId1,
              ticket_group_label: "B",
              quantity: 1,
            } as SaleTicketAllocationEntity,
          ],
        }),
      ),
    } as unknown as Repository<SaleEntity>;

    const repository = new TypeOrmSaleRepository(
      saleRepo,
      itemRepo,
      paymentMethodRepo,
      ticketAllocationRepo,
      createProductRepoMock(),
    );

    const result = await repository.create({
      user_id: "user-id",
      items: [
        {
          product_id: "product-id",
          quantity: 3,
          unit_price: "121.00",
          subtotal: "363.00",
        },
      ],
      total: "363.00",
      invoice_status: "none",
      payment_methods: [
        { method: "cash", amount: "200.00" },
        { method: "card", amount: "163.00" },
      ],
      split_ticket_groups: [
        { label: "A", items: [{ product_id: "product-id", quantity: 2 }] },
        { label: "B", items: [{ product_id: "product-id", quantity: 1 }] },
      ],
    });

    expect(ticketAllocationRepo.create).toHaveBeenCalledWith({
      sale_id: saleId,
      sale_item_id: itemId1,
      ticket_group_label: "A",
      quantity: 2,
    });
    expect(ticketAllocationRepo.create).toHaveBeenCalledWith({
      sale_id: saleId,
      sale_item_id: itemId1,
      ticket_group_label: "B",
      quantity: 1,
    });
    expect(saleRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: saleId,
        payment_methods: [
          { method: "cash", amount: "200.00" },
          { method: "card", amount: "163.00" },
        ],
        split_ticket_allocations: [
          {
            sale_id: saleId,
            sale_item_id: itemId1,
            ticket_group_label: "A",
            quantity: 2,
          },
          {
            sale_id: saleId,
            sale_item_id: itemId1,
            ticket_group_label: "B",
            quantity: 1,
          },
        ],
      }),
    );
    expect(result.payment_methods).toEqual([
      { method: "cash", amount: "60.50" },
      { method: "card", amount: "60.50" },
    ]);
    expect(result.split_ticket_groups).toEqual([
      {
        label: "A",
        items: [
          {
            product_id: "product-id",
            quantity: 2,
            unit_price: "121.00",
            subtotal: "242.00",
          },
        ],
      },
      {
        label: "B",
        items: [
          {
            product_id: "product-id",
            quantity: 1,
            unit_price: "121.00",
            subtotal: "121.00",
          },
        ],
      },
    ]);
  });

  it("loads split ticket groups for detail reads", async () => {
    const saleRepo = {
      findOne: jest.fn().mockResolvedValue(
        buildSaleEntity({
          split_ticket_allocations: [
            {
              id: "alloc-1",
              sale_id: saleId,
              sale_item_id: "item-id",
              ticket_group_label: "A",
              quantity: 2,
            } as SaleTicketAllocationEntity,
            {
              id: "alloc-2",
              sale_id: saleId,
              sale_item_id: "item-id",
              ticket_group_label: "B",
              quantity: 1,
            } as SaleTicketAllocationEntity,
          ],
        }),
      ),
    } as unknown as Repository<SaleEntity>;

    const repository = new TypeOrmSaleRepository(
      saleRepo,
      {} as Repository<SaleItemEntity>,
      {} as Repository<SalePaymentMethodEntity>,
      {} as Repository<SaleTicketAllocationEntity>,
      createProductRepoMock(),
    );

    const result = await repository.findByIdForUser(saleId, "user-id");

    expect(saleRepo.findOne).toHaveBeenCalledWith({
      where: { id: saleId, user_id: "user-id" },
      relations: ["items", "payment_methods", "split_ticket_allocations"],
    });
    expect(result?.split_ticket_groups).toEqual([
      {
        label: "A",
        items: [
          {
            product_id: "product-id",
            quantity: 2,
            unit_price: "121.00",
            subtotal: "242.00",
          },
        ],
      },
      {
        label: "B",
        items: [
          {
            product_id: "product-id",
            quantity: 1,
            unit_price: "121.00",
            subtotal: "121.00",
          },
        ],
      },
    ]);
  });

  it("reads historical sales without split allocations as null", async () => {
    const saleRepo = {
      findOne: jest.fn().mockResolvedValue(
        buildSaleEntity({
          payment_methods: undefined,
          split_ticket_allocations: undefined,
        }),
      ),
    } as unknown as Repository<SaleEntity>;

    const repository = new TypeOrmSaleRepository(
      saleRepo,
      {} as Repository<SaleItemEntity>,
      {} as Repository<SalePaymentMethodEntity>,
      {} as Repository<SaleTicketAllocationEntity>,
      createProductRepoMock(),
    );

    const result = await repository.findByIdForUser("sale-id", "user-id");

    expect(result?.payment_methods).toEqual([]);
    expect(result?.split_ticket_groups).toBeNull();
  });

  it("persists manual discount fields when creating a sale", async () => {
    const randomUUID = crypto.randomUUID as jest.MockedFunction<
      typeof crypto.randomUUID
    >;
    randomUUID.mockReturnValueOnce(saleId).mockReturnValueOnce(itemId1);

    const itemRepo = {
      create: jest.fn((input) => input),
    } as unknown as Repository<SaleItemEntity>;
    const paymentMethodRepo = {
      create: jest.fn((input) => input),
    } as unknown as Repository<SalePaymentMethodEntity>;
    const ticketAllocationRepo = {
      create: jest.fn((input) => input),
    } as unknown as Repository<SaleTicketAllocationEntity>;
    const saleRepo = {
      create: jest.fn((input) => input),
      save: jest.fn().mockResolvedValue(
        buildSaleEntity({
          id: saleId,
          manual_discount_amount: "20.00",
          manual_discount_modality: "fixed",
          manual_discount_percentage: null,
        }),
      ),
    } as unknown as Repository<SaleEntity>;

    const repository = new TypeOrmSaleRepository(
      saleRepo,
      itemRepo,
      paymentMethodRepo,
      ticketAllocationRepo,
      createProductRepoMock(),
    );

    const result = await repository.create({
      user_id: "user-id",
      items: [
        {
          product_id: "product-id",
          quantity: 1,
          unit_price: "100.00",
          subtotal: "100.00",
        },
      ],
      total: "80.00",
      invoice_status: "none",
      payment_methods: [{ method: "cash", amount: "80.00" }],
      manual_discount_amount: "20.00",
      manual_discount_modality: "fixed",
      manual_discount_percentage: null,
    });

    expect(saleRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        manual_discount_amount: "20.00",
        manual_discount_modality: "fixed",
        manual_discount_percentage: null,
      }),
    );
    expect(result.manual_discount_amount).toBe("20.00");
    expect(result.manual_discount_modality).toBe("fixed");
    expect(result.manual_discount_percentage).toBeNull();
  });

  it("maps historical null manual discount fields to null without coercion", async () => {
    const saleRepo = {
      findOne: jest.fn().mockResolvedValue(
        buildSaleEntity({
          manual_discount_amount: null,
          manual_discount_modality: null,
          manual_discount_percentage: null,
        }),
      ),
    } as unknown as Repository<SaleEntity>;

    const repository = new TypeOrmSaleRepository(
      saleRepo,
      {} as Repository<SaleItemEntity>,
      {} as Repository<SalePaymentMethodEntity>,
      {} as Repository<SaleTicketAllocationEntity>,
      createProductRepoMock(),
    );

    const result = await repository.findByIdForUser(saleId, "user-id");

    expect(result?.manual_discount_amount).toBeNull();
    expect(result?.manual_discount_modality).toBeNull();
    expect(result?.manual_discount_percentage).toBeNull();
  });
  describe("item name resolution on read", () => {
    function build(
      items: Array<Record<string, unknown>>,
      products: Array<Pick<ProductEntity, "id" | "detalle">>,
    ) {
      const saleRepo = {
        findOne: jest.fn().mockResolvedValue(
          buildSaleEntity({ items: items as unknown as SaleItemEntity[] }),
        ),
      } as unknown as Repository<SaleEntity>;
      const productRepo = createProductRepoMock(products);
      const repository = new TypeOrmSaleRepository(
        saleRepo,
        {} as Repository<SaleItemEntity>,
        {} as Repository<SalePaymentMethodEntity>,
        {} as Repository<SaleTicketAllocationEntity>,
        productRepo,
      );
      return { repository, productRepo };
    }

    const base = {
      sale_id: "sale-id",
      quantity: 1,
      unit_price: "8900.00",
      subtotal: "8900.00",
      discount_amount: "0.00",
      applied_promotions: [],
    };

    it("fills blank names from the product catalog without touching prices", async () => {
      const { repository, productRepo } = build(
        [
          { ...base, id: "i1", product_id: "p1", name: null },
          { ...base, id: "i2", product_id: "p1", name: "" },
          { ...base, id: "i3", product_id: "p2", name: "Stored name" },
        ],
        [{ id: "p1", detalle: "Yerba 1kg" }],
      );

      const sale = await repository.findByIdForUser("sale-id", "user-id");

      expect(sale?.items.map((i) => i.name)).toEqual([
        "Yerba 1kg",
        "Yerba 1kg",
        "Stored name",
      ]);
      expect(sale?.items[0].unit_price).toBe("8900.00");
      expect(productRepo.find).toHaveBeenCalledTimes(1);
    });

    it("falls back to description, then to a neutral label, when the product is gone", async () => {
      const { repository } = build(
        [
          { ...base, id: "i1", product_id: "gone", name: null, description: "Desc" },
          { ...base, id: "i2", product_id: "gone", name: null, description: null },
        ],
        [],
      );

      const sale = await repository.findByIdForUser("sale-id", "user-id");

      expect(sale?.items.map((i) => i.name)).toEqual(["Desc", "Producto"]);
    });

    it("does not query products when every item already has a name", async () => {
      const { repository, productRepo } = build(
        [{ ...base, id: "i1", product_id: "p1", name: "Stored" }],
        [],
      );

      await repository.findByIdForUser("sale-id", "user-id");

      expect(productRepo.find).not.toHaveBeenCalled();
    });
  });
});

function createQueryBuilderMock() {
  const qb = {
    select: jest.fn().mockReturnThis(),
    leftJoin: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    leftJoinAndSelect: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    take: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValue([]),
    getManyAndCount: jest.fn().mockResolvedValue([[], 1000]),
  };
  return qb;
}

function createProductRepoMock(
  products: Array<Pick<ProductEntity, "id" | "detalle">> = [],
) {
  return {
    find: jest.fn().mockResolvedValue(products),
  } as unknown as Repository<ProductEntity>;
}

function buildSaleEntity(
  overrides: Partial<SaleEntity> = {},
): SaleEntity {
  return {
    id: "sale-id",
    user_id: "user-id",
    total: "121.00",
    invoice_status: "none",
    cae: null,
    cae_vto: null,
    cbte_nro: null,
    cbte_tipo: null,
    pto_vta: null,
    invoice_requested_at: null,
    items: [
      {
        id: "item-id",
        sale_id: "sale-id",
        product_id: "product-id",
        quantity: 1,
        unit_price: "121.00",
        subtotal: "121.00",
        discount_amount: "0.00",
        applied_promotions: [],
      } as unknown as SaleItemEntity,
    ],
    payment_methods: [
      { id: "pm-1", sale_id: "sale-id", method: "cash", amount: "60.50" } as SalePaymentMethodEntity,
      { id: "pm-2", sale_id: "sale-id", method: "card", amount: "60.50" } as SalePaymentMethodEntity,
    ],
    split_ticket_allocations: [] as SaleTicketAllocationEntity[],
    created_at: new Date("2024-01-01T00:00:00.000Z"),
    updated_at: new Date("2024-01-01T00:00:00.000Z"),
    ...overrides,
  } as SaleEntity;
}
