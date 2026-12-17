// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';

/** Las preguntas de una práctica como puntos: las respondidas en lila claro y la actual, más
 *  larga, en lila. */
@Component({
  selector: 'app-puntitos',
  template: `
    @for (i of indices(); track i) {
      <u [class.si]="i < paso()" [class.ya]="i === paso()"></u>
    }
  `,
  styles: `
    :host {
      display: flex;
      gap: 5px;
    }
    u {
      width: 6px;
      height: 6px;
      border-radius: 99px;
      background: #e2e2e9;
      transition:
        width 0.4s cubic-bezier(0.2, 0.8, 0.2, 1),
        background 0.3s;
    }
    u.si {
      background: #b9b3fb;
    }
    u.ya {
      width: 18px;
      background: var(--color-acento);
    }
  `,
  host: { role: 'img', '[attr.aria-label]': 'etiqueta()' },
})
export class Puntitos {
  readonly total = input.required<number>();
  readonly paso = input.required<number>();

  protected readonly indices = computed(() => Array.from({ length: this.total() }, (_, i) => i));
  protected readonly etiqueta = computed(() =>
    this.paso() >= this.total()
      ? 'Entrevista terminada'
      : `Pregunta ${this.paso() + 1} de ${this.total()}`,
  );
}
