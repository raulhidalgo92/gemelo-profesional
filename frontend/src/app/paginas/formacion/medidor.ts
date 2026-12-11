// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { afterNextRender, Component, DestroyRef, inject, input, signal } from '@angular/core';

/** Retraso y duración (ms) de la cuenta: sube a la vez que crece el tramo verde */
const INICIO = 1250;
const DURACION = 1000;

/** Ilustración de la franja: el medidor de competencias se llena con lo que llevas (lila) y
 *  con lo que suma el primer curso (verde), y salen las ofertas que lo piden. */
@Component({
  selector: 'app-medidor',
  templateUrl: './medidor.html',
  styleUrl: './medidor.css',
  host: { 'aria-hidden': 'true' },
})
export class Medidor {
  /** Fracciones (0–1) del círculo: lo que llevas y lo que llevarías tras el curso */
  readonly hoy = input.required<number>();
  readonly luego = input.required<number>();
  readonly ofertas = input.required<number>();

  protected readonly cuenta = signal(0);

  constructor() {
    let marco = 0;
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(marco));
    afterNextRender(() => {
      const fin = this.ofertas();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.cuenta.set(fin);
        return;
      }
      const t0 = performance.now() + INICIO;
      const paso = (t: number) => {
        const x = Math.min(1, Math.max(0, (t - t0) / DURACION));
        this.cuenta.set(Math.round(fin * (1 - (1 - x) ** 3)));
        if (x < 1) marco = requestAnimationFrame(paso);
      };
      marco = requestAnimationFrame(paso);
    });
  }
}
