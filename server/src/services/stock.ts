import { prisma } from '../database/prisma.js';
import { activeAt } from './reservation-time.js';

/*
 * Estoque disponível (regra 19) = estoque bruto (products.quantity) menos a
 * soma das reservas ativas. Como a reserva expirada sai da soma sozinha, o
 * estoque "volta" na expiração sem temporizador nem limpeza.
 */

/** Unidades presas em reservas ativas de um produto. */
export async function reservedQuantity(productId: number, now: Date): Promise<number> {
  const result = await prisma.order.aggregate({
    where: { productId, ...activeAt(now) },
    _sum: { quantity: true },
  });

  return result._sum.quantity ?? 0;
}

/** Unidades reservadas por produto (só os produtos com reserva ativa aparecem). */
export async function reservedByProduct(now: Date, productIds?: number[]): Promise<Map<number, number>> {
  const groups = await prisma.order.groupBy({
    by: ['productId'],
    where: { ...activeAt(now), ...(productIds && { productId: { in: productIds } }) },
    _sum: { quantity: true },
  });

  return new Map(groups.map((group) => [group.productId, group._sum.quantity ?? 0]));
}
