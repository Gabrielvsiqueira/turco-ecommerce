import type { Product } from '@prisma/client';
import { prisma } from '../database/prisma.js';
import type { AuthContext } from '../data/session-data.js';
import type { ProductData, ProductPatchData, ProductView } from '../data/product-data.js';
import { activityLog, type Who } from '../logging/activity-log.js';
import { withProductLock } from './product-lock.js';
import { clock } from './reservation-time.js';
import { reservedByProduct, reservedQuantity } from './stock.js';

/**
 * Regras de negócio de produto (cadastro, listagem, atualização, exclusão).
 *
 * Quem pode ler ou escrever é decidido antes, nos middlewares da rota
 * (leitura: qualquer logado; escrita: só ADM). Não há 409: nomes repetidos
 * são permitidos.
 *
 * Estoque (regra 19): no banco fica o estoque bruto; para fora sai sempre o
 * disponível (bruto - reservas ativas). As escritas passam pela fila do
 * produto para não intercalar com reservas sendo criadas ou alteradas.
 */
export const productService = {
  async findById(id: number): Promise<ProductView | null> {
    const product = await prisma.product.findUnique({ where: { id } });
    if (product === null) {
      return null;
    }

    return toView(product, await reservedQuantity(id, clock.now()));
  },

  /** GET /products: todos, por id crescente, sem paginação (regra 16). */
  async list(): Promise<ProductView[]> {
    const now = clock.now();
    const products = await prisma.product.findMany({ orderBy: { id: 'asc' } });
    const reserved = await reservedByProduct(now);

    return products.map((product) => toView(product, reserved.get(product.id) ?? 0));
  },

  /** Produto novo não tem reservas: bruto = disponível. */
  async create(data: ProductData, actor: AuthContext): Promise<ProductView> {
    const product = await prisma.product.create({
      data: { name: data.nome, description: data.descricao, quantity: data.quantidade },
    });

    const view = toView(product, 0);
    await activityLog.productCreated(whoIs(actor), view);
    return view;
  },

  /**
   * Serve para PUT (todos os campos) e PATCH (só os enviados).
   *
   * A quantidade enviada pelo ADM é o novo estoque DISPONÍVEL e não mexe nas
   * reservas (regra 19). Por isso o bruto passa a ser quantidade + reservado:
   * com 2 reservadas e "quantidade: 50", o bruto vira 52 e o disponível, 50.
   */
  async update(id: number, data: ProductPatchData, actor: AuthContext): Promise<ProductView> {
    const view = await withProductLock(id, async () => {
      const reserved = await reservedQuantity(id, clock.now());

      const product = await prisma.product.update({
        where: { id },
        data: {
          name: data.nome,
          description: data.descricao,
          quantity: data.quantidade === undefined ? undefined : data.quantidade + reserved,
        },
      });

      return toView(product, reserved);
    });

    const fields = (['nome', 'descricao', 'quantidade'] as const).filter((field) => data[field] !== undefined);
    await activityLog.productUpdated(whoIs(actor), view, fields);
    return view;
  },

  /** As reservas do produto somem junto (cascade no banco, regra 23b). */
  async delete(product: ProductView, actor: AuthContext): Promise<void> {
    await withProductLock(product.id, () => prisma.product.delete({ where: { id: product.id } }));

    await activityLog.productDeleted(whoIs(actor), product);
  },
};

function toView(product: Product, reserved: number): ProductView {
  return {
    id: product.id,
    name: product.name,
    description: product.description,
    available: product.quantity - reserved,
  };
}

function whoIs(auth: AuthContext): Who {
  return { id: auth.userId, name: auth.name, email: auth.email, isAdmin: auth.isAdmin };
}
