import { formatSeconds } from './remaining-time';

/** Tempo restante da reserva; fica em destaque no último minuto. */
export function Countdown({ seconds, big = false }: { seconds: number; big?: boolean }) {
  const classes = ['countdown', big && 'countdown-big', seconds <= 60 && 'countdown-low']
    .filter(Boolean)
    .join(' ');

  if (seconds === 0) {
    return <span className={`${classes} countdown-over`}>Expirada</span>;
  }
  return (
    <span className={classes} aria-label={`${seconds} segundos restantes`}>
      {formatSeconds(seconds)}
    </span>
  );
}
