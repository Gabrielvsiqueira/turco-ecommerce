import type { OrderView } from '../../data/order-data.js';
import { clock, formatInstant, secondsLeft } from '../../services/reservation-time.js';

/** Schema OrderResponse do YAML. */
export type OrderResponse = {
  id: number;
  produto: { id: number; nome: string; descricao: string };
  quantidade: number;
  criadaEm: string;
  expiraEm: string;
  tempoRestanteSegundos: number;
};

/**
 * Mapeia para os nomes do protocolo. O tempo restante é calculado no instante
 * da resposta (regra 20): o cliente conta a partir dele, não do próprio relógio.
 * O produto não traz estoque (ProdutoDaReserva).
 */
export function presentOrder(order: OrderView, now: Date = clock.now()): OrderResponse {
  return {
    id: order.id,
    produto: {
      id: order.product.id,
      nome: order.product.name,
      descricao: order.product.description,
    },
    quantidade: order.quantity,
    criadaEm: formatInstant(order.createdAt),
    expiraEm: formatInstant(order.expiresAt),
    tempoRestanteSegundos: secondsLeft(order.expiresAt, now),
  };
}
