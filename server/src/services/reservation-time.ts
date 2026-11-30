/**
 * Tempo das reservas (regra 20 do protocolo).
 *
 * - Prazo fixo de 180 segundos, não configurável.
 * - criadaEm é o instante da criação truncado para o segundo; expiraEm é
 *   criadaEm + 180 s.
 * - A reserva está ativa enquanto agora < expiraEm.
 * - tempoRestanteSegundos é arredondado para cima, de 1 a 180.
 */
export const RESERVATION_SECONDS = 180;

/**
 * Relógio do servidor. É um objeto (e não uma chamada direta a new Date())
 * para os testes conseguirem simular a passagem do tempo sem esperar 3 minutos.
 */
export const clock = {
  now: (): Date => new Date(),
};

/** Instante da criação, sem frações de segundo (truncado, nunca para cima). */
export function truncateToSecond(instant: Date): Date {
  return new Date(Math.floor(instant.getTime() / 1000) * 1000);
}

export function expirationOf(createdAt: Date): Date {
  return new Date(createdAt.getTime() + RESERVATION_SECONDS * 1000);
}

/** AAAA-MM-DDTHH:MM:SSZ, em UTC e sem milissegundos. */
export function formatInstant(instant: Date): string {
  return instant.toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/**
 * Segundos até expirar, arredondados para cima. O piso 1 cobre o caso raro de
 * a reserva expirar entre a consulta ao banco e a montagem da resposta.
 */
export function secondsLeft(expiresAt: Date, now: Date): number {
  const seconds = Math.ceil((expiresAt.getTime() - now.getTime()) / 1000);
  return Math.min(RESERVATION_SECONDS, Math.max(1, seconds));
}

/** Filtro do Prisma para "reserva ativa" no instante informado. */
export function activeAt(now: Date) {
  return { expiresAt: { gt: now } };
}
