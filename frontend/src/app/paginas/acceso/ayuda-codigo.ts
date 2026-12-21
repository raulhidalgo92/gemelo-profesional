// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, input, output } from '@angular/core';

/** Pie de las pantallas del código: dónde buscar el correo y cómo pedir otro. */
@Component({
  selector: 'app-ayuda-codigo',
  template: `
    <div
      class="mt-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-borde pt-5 text-sm text-tinta-suave"
    >
      <p>¿No te llega? Mira en spam.</p>
      @if (segundos() > 0) {
        <span class="text-tinta-tenue tabular-nums">Reenviar en {{ segundos() }} s</span>
      } @else {
        <button type="button" class="enlace" (click)="reenviar.emit()">Reenviar el código</button>
      }
    </div>
  `,
})
export class AyudaCodigo {
  /** Segundos que faltan para poder pedir otro código */
  readonly segundos = input.required<number>();
  readonly reenviar = output<void>();
}
