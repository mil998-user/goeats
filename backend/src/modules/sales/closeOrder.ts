import { OrderItemStatus, Prisma, SaleChannel } from "@prisma/client";
import { billingIdentity } from "../../utils/identity";
import { partsOf, suppliesUsed } from "../../utils/recipes";
import { hasRealEmail } from "../../utils/validation";
import { invoicerFields, readInvoicer } from "../billing/invoicer";
import { getSaleTotals, getSriPaymentMethod, type PaymentParts, splitPayment } from "./saleMoney";

// Every sold order becomes one sale here, whatever way it was paid (spec 22 Dec 2026, section 5).
// These functions run inside the caller's transaction, which must call lockRestaurant first.
// Lock order everywhere: Restaurant, User (driver), Order, Supply (by id)

type Tx = Prisma.TransactionClient;

// Closings of one restaurant go one at a time. It has to be the first query of the transaction:
// everything read afterwards is already up to date
export async function lockRestaurant(tx: Tx, restaurantId: number) {
  await tx.$queryRaw`SELECT id FROM Restaurant WHERE id = ${restaurantId} FOR UPDATE`;
}

// The wallet of the driver is next, before touching his order
export async function lockDriver(tx: Tx, driverId: number) {
  await tx.$queryRaw`SELECT id FROM User WHERE id = ${driverId} FOR UPDATE`;
}

// Internal number of the sale, one sequence per restaurant and document type. The highest number counts,
// not the newest sale: an old ticket invoiced later takes a new number
export async function getNextNumber(tx: Tx, restaurantId: number, docTypeId: number, first = 1) {
  const last = await tx.sale.findFirst({ where: { restaurantId, docTypeId }, orderBy: { numberDoc: "desc" }, select: { numberDoc: true } });
  return (last ? parseInt(last.numberDoc, 10) + 1 : first).toString().padStart(9, "0");
}

export async function getFinalConsumerId(db: Pick<Tx, "client">, restaurantId: number) {
  const identification = "9999999999999";
  const client = await db.client.upsert({
    where: { identification_restaurantId: { identification, restaurantId } },
    update: {},
    create: { name: "CONSUMIDOR FINAL", typeId: "07", identification, address: "S/N", email: "", phone: "0999999999", restaurantId },
  });
  return client.id;
}

interface Account {
  name: string;
  cedula: string | null;
  passport: string | null;
  billingRuc: string | null;
  email: string | null;
  phone: string | null;
  deliveryAddress: string | null;
}

// Client of an online sale: the account that ordered, if it has a cédula, a RUC or a passport
async function getAccountClientId(tx: Tx, restaurantId: number, account: Account | null) {
  const identity = account && billingIdentity(account);
  if (!account || !identity) return getFinalConsumerId(tx, restaurantId);
  const { typeId, identification } = identity;
  const client = await tx.client.upsert({
    where: { identification_restaurantId: { identification, restaurantId } },
    update: {},
    create: {
      name: account.name,
      typeId,
      identification,
      address: account.deliveryAddress || "S/N",
      email: hasRealEmail(account.email) ? account.email.trim() : "",
      phone: account.phone || "0999999999",
      restaurantId,
    },
  });
  return client.id;
}

const itemsWithRecipe = { include: { variant: { include: { recipeIngredients: true } } } } satisfies Prisma.Order$itemsArgs;
type ItemWithRecipe = Prisma.OrderItemGetPayload<typeof itemsWithRecipe>;

// One movement per supply, with what it cost at that moment. The stock may go below zero:
// a sale is never stopped by an inventory that was not updated
async function deductSupplies(tx: Tx, restaurantId: number, orderId: number, items: ItemWithRecipe[], reason: "VENTA" | "DESPERDICIO") {
  const parts = partsOf(items);
  const supply = { restaurantId };
  const portions = parts.portions.length > 0 ? await tx.recipeIngredient.findMany({ where: { variantId: { in: parts.portions }, supply } }) : [];
  const choices = parts.choices.length > 0 ? await tx.choiceIngredient.findMany({ where: { choiceId: { in: parts.choices }, supply } }) : [];
  const used = suppliesUsed(items, portions, choices);
  for (const [supplyId, quantity] of [...used].sort(([a], [b]) => a - b)) {
    if (quantity <= 0) continue;
    const supply = await tx.supply.update({ where: { id: supplyId }, data: { stock: { decrement: quantity } }, select: { cost: true } });
    await tx.inventoryMovement.create({ data: { supplyId, orderId, type: "OUT", quantity, reason, costUnit: supply.cost } });
  }
}

export interface CloseOrderInput {
  orderId: number;
  channel: SaleChannel;
  // Only the register sends these. An online order takes them from the order itself
  payment?: PaymentParts;
  discount?: number;
  clientId?: number;
  docTypeId?: number;
  cashSessionId?: number;
}

// Creates the sale and deducts the recipes. Returns null when the order already had its sale
export async function closeOrder(tx: Tx, input: CloseOrderInput) {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: input.orderId },
    include: {
      sale: { select: { id: true } },
      items: itemsWithRecipe,
      customer: { select: { name: true, cedula: true, passport: true, billingRuc: true, email: true, phone: true, deliveryAddress: true } },
      restaurant: { select: { taxRate: true, ...invoicerFields } },
    },
  });
  if (order.sale) return null;

  const { restaurantId } = order;
  const { taxRate } = order.restaurant;
  const { invoicer } = readInvoicer(order.restaurant);
  const discount = input.discount ?? 0;
  const totals = getSaleTotals({ orderTotal: order.total, shippingCost: order.shippingCost, discount, taxRate });
  if (!totals) throw new Error(`Discount bigger than order ${order.id}`);

  const method = order.paymentMethodString || "CASH";
  const payment = splitPayment(input.payment ?? { [method === "TRANSFER" ? "transfer" : method === "CASH" ? "cash" : "card"]: totals.total }, totals.total);
  if (!payment) throw new Error(`Payment of order ${order.id} does not add up`);

  // Online sales are kept as an internal ticket until someone invoices them
  const docType = input.docTypeId
    ? await tx.documentType.findUniqueOrThrow({ where: { id: input.docTypeId } })
    : await tx.documentType.findFirstOrThrow({ where: { name: "TICKET" }, orderBy: { id: "asc" } });
  const firstNumber = docType.name === "TICKET" ? 1 : parseInt(invoicer?.startSecuencial ?? "1", 10);

  const sale = await tx.sale.create({
    data: {
      orderId: order.id,
      restaurantId,
      clientId: input.clientId ?? (await getAccountClientId(tx, restaurantId, order.customer)),
      docTypeId: docType.id,
      cashSessionId: input.cashSessionId ?? null,
      channel: input.channel,
      serialDoc: `${invoicer?.establecimiento ?? "001"}-${invoicer?.puntoEmision ?? "001"}`,
      numberDoc: await getNextNumber(tx, restaurantId, docType.id, firstNumber),
      paymentCash: payment.cash,
      paymentCard: payment.card,
      paymentTransfer: payment.transfer,
      paymentMethod: getSriPaymentMethod(payment),
      discount,
      taxRate,
      ...totals,
    },
  });
  await deductSupplies(tx, restaurantId, order.id, order.items, "VENTA");
  return sale;
}

// A cancelled order wastes the supplies of the dishes the kitchen had already finished. Only once
export async function recordWaste(tx: Tx, orderId: number) {
  if (await tx.inventoryMovement.count({ where: { orderId } })) return;
  const items = await tx.orderItem.findMany({
    where: { orderId, status: { in: [OrderItemStatus.READY, OrderItemStatus.SERVED] } },
    ...itemsWithRecipe,
  });
  if (items.length === 0) return;
  const { restaurantId } = await tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { restaurantId: true } });
  await deductSupplies(tx, restaurantId, orderId, items, "DESPERDICIO");
}
