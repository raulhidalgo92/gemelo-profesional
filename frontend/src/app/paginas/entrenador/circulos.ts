// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';

import { EstadoPractica } from '../../nucleo/entrenador.service';

let siguiente = 0;

/** Los dos círculos del gemelo delante de una competencia o un curso: tú y lo que se pide.
 *  Se juntan con lo que sabes: te falta (el otro, solo en contorno), en tu CV o a medias,
 *  practicada y, demostrada, un solo círculo verde con ✓. */
@Component({
  selector: 'app-circulos',
  template: `
    @if (estado() === 'demostrada') {
      <svg viewBox="0 0 42 38">
        <circle class="ok" cx="21" cy="19" r="10.5" />
        <path d="m16.5 19.3 3.2 3.2 6-6.3" />
      </svg>
    } @else {
      @let p = posiciones();
      <svg viewBox="0 0 42 38">
        <clipPath [attr.id]="id"><circle [attr.cx]="p.a" cy="19" r="9.5" /></clipPath>
        <g class="va"><circle class="ella" [attr.cx]="p.b" cy="19" r="9.5" /></g>
        <circle class="yo" [attr.cx]="p.a" cy="19" r="9.5" />
        <g [attr.clip-path]="'url(#' + id + ')'" class="va">
          <circle class="comun" [attr.cx]="p.b" cy="19" r="9.5" />
        </g>
      </svg>
    }
  `,
  styles: `
    :host {
      display: block;
      flex: none;
      width: 42px;
      height: 38px;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .yo {
      fill: var(--color-acento);
    }
    .ella {
      fill: #b4adff;
    }
    .comun {
      fill: #2c2199;
    }
    .va {
      transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    :host(.falta) .yo {
      fill: #d9d5fb;
    }
    :host(.falta) .ella {
      fill: none;
      stroke: #c9c4ee;
      stroke-width: 1.5;
      stroke-dasharray: 3 2.6;
    }
    :host(.falta) .comun {
      fill: none;
    }
    .ok {
      fill: #12a150;
    }
    path {
      fill: none;
      stroke: #fff;
      stroke-width: 2.4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
  `,
  host: { 'aria-hidden': 'true', '[class]': 'estado()' },
})
export class Circulos {
  readonly estado = input.required<EstadoPractica>();

  protected readonly id = `gm-${++siguiente}`;
  /** Distancia entre los centros: cuanto más sabes, más se juntan */
  protected readonly posiciones = computed(() => {
    const d = { practicada: 8, cv: 13, falta: 20.5, demostrada: 0 }[this.estado()];
    return { a: 21 - d / 2, b: 21 + d / 2 };
  });
}
