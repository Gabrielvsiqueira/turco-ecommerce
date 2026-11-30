import { useEffect, useState } from 'react';
import type { OrderResponse } from '../api/types';

/*
 * Contagem regressiva das reservas (regra 20 do protocolo).
 *
 * O relógio de referência é o do servidor: o cliente NÃO compara expiraEm
 * com o relógio do computador (que pode estar adiantado ou atrasado). Ele
 * guarda o tempoRestanteSegundos recebido e o instante em que a resposta
 * chegou, e desconta só o tempo decorrido desde então (performance.now(),
 * que não muda se alguém acertar o relógio do sistema).
 */

/** Reserva com o instante (performance.now) em que a resposta chegou. */
export type TimedOrder = OrderResponse & { receivedAt: number };

export function stamp(order: OrderResponse): TimedOrder {
  return { ...order, receivedAt: performance.now() };
}

/** Segundos que faltam agora; 0 = expirou (o servidor já responderia 403). */
export function secondsLeft(order: TimedOrder, now: number): number {
  const elapsed = Math.floor((now - order.receivedAt) / 1000);
  return Math.max(0, order.tempoRestanteSegundos - elapsed);
}

/** 179 -> "2:59" */
export function formatSeconds(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Re-renderiza a tela a cada intervalo, devolvendo o performance.now() atual. */
export function useNow(intervalMs = 250): number {
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(performance.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);

  return now;
}
