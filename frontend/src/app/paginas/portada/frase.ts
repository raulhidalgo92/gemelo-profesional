// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, inject } from '@angular/core';

import { crearEfectos, limitar } from '../../nucleo/ui/efectos';

/** Titular fijo en pantalla que se pinta palabra a palabra al bajar. */
@Component({
  selector: 'app-frase',
  template: `
    <section class="pinta">
      <div class="quieto">
        <div class="cont">
          <h2>
            @for (p of titular; track $index) {
              <span>{{ p }}</span
              >{{ ' ' }}
            }
            <br />
            @for (p of realce; track $index) {
              <span class="acento">{{ p }}</span
              >{{ ' ' }}
            }
          </h2>
          <p class="sub">
            @for (p of apoyo; track $index) {
              <span>{{ p }}</span
              >{{ ' ' }}
            }
          </p>
        </div>
      </div>
    </section>
  `,
  styleUrls: ['./comun.css', './frase.css'],
})
export class Frase {
  protected readonly titular = 'Un gemelo.'.split(' ');
  protected readonly realce = 'Cuatro formas de avanzar.'.split(' ');
  protected readonly apoyo = 'Y todas aprenden de lo que haces.'.split(' ');

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const efectos = crearEfectos();
    afterNextRender(() => {
      // Cada palabra del titular ocupa el triple de recorrido que las de la frase pequeña
      let total = 0;
      const palabras = [...host.querySelectorAll('span')].map((el) => {
        const peso = el.closest('h2') ? 3 : 1;
        const palabra = { el, desde: total, dura: peso * 1.7 };
        total += peso;
        return palabra;
      });
      const pintar = () => {
        const caja = host.getBoundingClientRect();
        // En el ordenador el titular está fijo y se pinta mientras dura; en el móvil, al subir
        // desde el borde de abajo hasta media pantalla
        const fijo = innerWidth > 900;
        const inicio = innerHeight * (fijo ? 0.12 : 0.9);
        const recorrido = fijo ? (caja.height - innerHeight) * 0.9 : innerHeight * 0.45;
        const q = limitar((inicio - caja.top) / recorrido);
        for (const { el, desde, dura } of palabras) {
          const v = efectos.quieto ? 1 : limitar((q * (total + 0.7) - desde) / dura);
          el.style.setProperty('--v', v.toFixed(3));
        }
      };
      pintar();
      efectos.escuchar(window, 'scroll', pintar, { passive: true });
      efectos.escuchar(window, 'resize', pintar);
    });
  }
}
