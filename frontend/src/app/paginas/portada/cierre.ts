// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowRight, LucideAngularModule } from 'lucide-angular';

import { crearEfectos, limitar, suavizar } from '../../nucleo/ui/efectos';
import { Pie } from './pie';

/** Final de la portada: los dos círculos se juntan al llegar. Con el pie, ocupa una pantalla. */
@Component({
  selector: 'app-cierre',
  imports: [RouterLink, LucideAngularModule, Pie],
  template: `
    <div class="cierre">
      <section class="fin">
        <div class="cir c1"></div>
        <div class="cir c2"></div>
        <div class="tx">
          <h2>Tu siguiente paso<br />empieza aquí.</h2>
          <p>Solo necesitas tu currículum.</p>
          <div class="bts">
            <a class="bt p" routerLink="/registro"
              >Crear mi gemelo <lucide-icon [img]="ArrowRight" [size]="18"
            /></a>
            <a class="bt v" routerLink="/entrar">Ya tengo cuenta</a>
          </div>
        </div>
      </section>
      <app-pie />
    </div>
  `,
  styleUrls: ['./comun.css', './cierre.css'],
})
export class Cierre {
  protected readonly ArrowRight = ArrowRight;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const efectos = crearEfectos();
    afterNextRender(() => {
      const fin = host.querySelector<HTMLElement>('.fin')!;
      const juntar = () => {
        const caja = fin.getBoundingClientRect();
        const q = limitar((innerHeight - caja.top) / (caja.height * 0.95));
        fin.style.setProperty('--j', efectos.quieto ? '1' : suavizar(q).toFixed(3));
      };
      juntar();
      efectos.escuchar(window, 'scroll', juntar, { passive: true });
      efectos.escuchar(window, 'resize', juntar);
    });
  }
}
