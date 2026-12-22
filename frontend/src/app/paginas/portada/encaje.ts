// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, computed, inject, signal } from '@angular/core';

import { crearEfectos } from '../../nucleo/ui/efectos';

/** Ofertas de ejemplo: competencias que se tienen, las que se piden y lo que falta. */
const OFERTAS = [
  { puesto: 'Técnico/a de contabilidad', tienes: 12, piden: 13, falta: 'Te falta consolidación' },
  { puesto: 'Controller financiero/a', tienes: 12, piden: 12, falta: 'Lo tienes todo' },
  { puesto: 'Contable sénior', tienes: 15, piden: 17, falta: 'Te faltan auditoría y NIIF' },
];

/**
 * Tarjeta de Empleo: la barra crece o encoge hasta la oferta siguiente, el número cuenta y los
 * textos se relevan.
 */
@Component({
  selector: 'app-encaje',
  host: { '[class]': 'textos()' },
  template: `
    <p class="falta">
      <span>{{ oferta().falta }}</span>
    </p>
    <div class="hueco">
      <div class="pieza" [class.cero]="!abierta()" [style.width.%]="abierta() ? parte() : 0">
        <div class="num">
          <span>{{ numero() }}</span
          ><small>de {{ oferta().piden }}</small>
        </div>
        <div class="que">{{ oferta().puesto }}</div>
      </div>
    </div>
  `,
  styleUrl: './encaje.css',
})
export class Encaje {
  private readonly efectos = crearEfectos();
  private readonly indice = signal(0);
  protected readonly oferta = computed(() => OFERTAS[this.indice()]);
  protected readonly parte = computed(() => (this.oferta().tienes / this.oferta().piden) * 100);
  protected readonly abierta = signal(this.efectos.quieto);
  protected readonly numero = signal(this.efectos.quieto ? OFERTAS[0].tienes : 0);
  /** Los textos salen hacia arriba («fuera») y los nuevos llegan desde abajo («entra») */
  protected readonly textos = signal<'' | 'fuera' | 'entra'>(this.efectos.quieto ? '' : 'entra');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const { efectos } = this;
    if (efectos.quieto) return;
    afterNextRender(() => {
      const visible = efectos.viendo(host.querySelector('.hueco')!, 0.5);
      let siguiente = 0;
      efectos.cadaFotograma((ahora) => {
        if (!visible() || ahora < siguiente) return;
        if (!this.abierta()) {
          siguiente = ahora + 4600;
          this.abierta.set(true);
          this.contar();
          efectos.esperar(750, () => this.textos.set(''));
        } else {
          siguiente = ahora + 4200;
          this.textos.set('fuera');
          efectos.esperar(380, () => this.pasar());
        }
      });
    });
  }

  private pasar(): void {
    this.indice.update((i) => (i + 1) % OFERTAS.length);
    this.textos.set('entra');
    this.contar();
    // Un instante para que el navegador coloque los textos nuevos abajo antes de moverlos
    this.efectos.esperar(50, () => this.textos.set(''));
  }

  private contar(): void {
    const desde = this.numero();
    const hasta = this.oferta().tienes;
    this.efectos.animar(900, (q) =>
      this.numero.set(Math.round(desde + (hasta - desde) * (1 - Math.pow(1 - q, 3)))),
    );
  }
}
