// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { afterRenderEffect, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';

/** Chips en una sola línea: se ocultan los que no caben y el último chip («.mas») dice
 *  cuántos quedan («+9»). El primero siempre se ve, recortado si hace falta (clase «encoge»).
 *  Se recalcula al cambiar el contenido o el ancho disponible. */
@Directive({ selector: '[appUnaLinea]' })
export class UnaLinea {
  private readonly caja = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Total de elementos, aunque no todos lleguen como chips */
  readonly appUnaLinea = input.required<number>();

  constructor() {
    afterRenderEffect(() => this.ajustar(this.appUnaLinea()));
    // Sin ResizeObserver (navegadores muy antiguos o pruebas) solo se ajusta al pintar
    if (typeof ResizeObserver === 'undefined') return;
    const observador = new ResizeObserver(() => this.ajustar(this.appUnaLinea()));
    observador.observe(this.caja);
    inject(DestroyRef).onDestroy(() => observador.disconnect());
  }

  private ajustar(total: number): void {
    const chips = [...this.caja.querySelectorAll<HTMLElement>('.chip:not(.mas)')];
    const mas = this.caja.querySelector<HTMLElement>('.mas');
    if (!mas) return;
    if (!chips.length) {
      mas.hidden = true;
      return;
    }
    const limite = this.caja.getBoundingClientRect().right + 0.5;
    const cabe = (visibles: number) => {
      const ultimo = visibles ? chips[visibles - 1] : null;
      const borde = ultimo ? ultimo.getBoundingClientRect().right : 0;
      return borde <= limite && (visibles === total || mas.getBoundingClientRect().right <= limite);
    };
    chips[0].classList.remove('encoge');
    for (let visibles = chips.length; visibles >= 1; visibles--) {
      chips.forEach((c, i) => (c.hidden = i >= visibles));
      mas.hidden = visibles === total;
      mas.textContent = `+${total - visibles}`;
      if (cabe(visibles)) return;
    }
    // Ni el primero cabe entero: se queda, recortado con puntos suspensivos
    chips[0].classList.add('encoge');
  }
}
