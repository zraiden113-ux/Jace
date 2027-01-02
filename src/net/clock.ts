/** Estima o relógio de quem criou a sala. Confia nas respostas mais rápidas, que têm menos fila no caminho. */
export class Clock {
  private readonly samples: { rtt: number; offset: number }[] = [];
  offset = 0;
  ping = 0;
  add(sent: number, host: number, now: number): void {
    const rtt = now - sent;
    if (rtt < 0 || rtt > 5) return;
    this.samples.push({ rtt, offset: host + rtt / 2 - now });
    if (this.samples.length > 24) this.samples.shift();
    const best = [...this.samples].sort((a, b) => a.rtt - b.rtt).slice(0, 4);
    this.offset = best.reduce((a, b) => a + b.offset, 0) / best.length;
    this.ping = this.ping ? this.ping * 0.8 + rtt * 0.2 : rtt;
  }
}
