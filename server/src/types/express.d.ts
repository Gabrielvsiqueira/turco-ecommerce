import type { User } from '@prisma/client';
import type { OrderView } from '../data/order-data.js';
import type { ProductView } from '../data/product-data.js';
import type { AuthContext } from '../data/session-data.js';

/**
 * Dados que os middlewares deixam em res.locals para os próximos da cadeia.
 * Cada campo só existe depois que o middleware indicado rodou.
 */
declare global {
  namespace Express {
    interface Locals {
      /** Preenchido por `authenticate`. */
      auth: AuthContext;
      /** Preenchido por `validateId`: o id da URL já convertido. */
      targetId: number;
      /** Preenchido por `loadUser`. */
      user: User;
      /** Preenchido por `loadProduct` (com o estoque disponível). */
      product: ProductView;
      /** Preenchido por `loadOwnOrder`: reserva ativa do dono do token. */
      order: OrderView;
    }
  }
}

export {};
