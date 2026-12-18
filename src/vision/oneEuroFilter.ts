/**
 * One Euro Filter (Casiez et al., CHI 2012)
 * Speed-adaptive low-pass filter for noisy webcam hand landmarks & steering vectors:
 * - Holds rock-steady with zero micro-jitter when hand is slow/still
 * - Drops latency immediately when hand moves or sweeps fast
 */
export class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;

  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev: number | null = null;

  constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private static alpha(cutoff: number, dtSec: number): number {
    const tau = 1.0 / (2.0 * Math.PI * Math.max(1e-4, cutoff));
    return 1.0 / (1.0 + tau / Math.max(1e-4, dtSec));
  }

  public filter(value: number, timestampMs: number): number {
    if (this.xPrev === null || this.tPrev === null) {
      this.xPrev = value;
      this.dxPrev = 0;
      this.tPrev = timestampMs;
      return value;
    }

    const dtSec = Math.max(1 / 240, Math.min(0.25, (timestampMs - this.tPrev) / 1000));
    this.tPrev = timestampMs;

    // Estimate derivative (velocity) and smooth it
    const rawDx = (value - this.xPrev) / dtSec;
    const aD = OneEuroFilter.alpha(this.dCutoff, dtSec);
    const dxHat = aD * rawDx + (1 - aD) * this.dxPrev;
    this.dxPrev = dxHat;

    // Adapt cutoff frequency based on velocity magnitude
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = OneEuroFilter.alpha(cutoff, dtSec);
    const xHat = aX * value + (1 - aX) * this.xPrev;
    this.xPrev = xHat;

    return xHat;
  }

  public reset(): void {
    this.xPrev = null;
    this.dxPrev = 0;
    this.tPrev = null;
  }
}

export class OneEuroFilter2D {
  private readonly fx: OneEuroFilter;
  private readonly fy: OneEuroFilter;

  constructor(minCutoff = 1.6, beta = 0.06, dCutoff = 1.0) {
    this.fx = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(minCutoff, beta, dCutoff);
  }

  public filter(x: number, y: number, timestampMs: number): [number, number] {
    return [this.fx.filter(x, timestampMs), this.fy.filter(y, timestampMs)];
  }

  public reset(): void {
    this.fx.reset();
    this.fy.reset();
  }
}
