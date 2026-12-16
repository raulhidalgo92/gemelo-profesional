// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';

/** Siluetas de la fila de accesos (tres tarjetas en una, como «Ofertas para ti» o los pasos de
 *  una oferta), con sus medidas reales: una columna hasta xl y tres desde xl. */
@Component({
  selector: 'app-esqueleto-accesos',
  template: `
    <section class="tarjeta accesos-esq grid p-0! xl:grid-cols-3">
      @for (a of tres; track a) {
        <div class="flex items-center gap-[13px] px-5 py-[18px]">
          <i class="hueso size-[42px] shrink-0 rounded-xl!"></i>
          <span class="grid flex-1 gap-2">
            <i class="hueso h-3.5 w-32"></i>
            <i class="hueso h-3 w-40 max-w-full"></i>
          </span>
          @if (cifras()) {
            <i class="hueso h-7 w-12 shrink-0"></i>
          } @else {
            <i class="hueso size-4 shrink-0 rounded!"></i>
          }
        </div>
      }
    </section>
  `,
})
export class EsqueletoAccesos {
  /** Con la cifra grande a la derecha (Mi gemelo, Mi futuro) o con la flecha (oferta, curso) */
  readonly cifras = input(false);
  protected readonly tres = [0, 1, 2];
}

/** Siluetas de las filas de una lista de ofertas (64 px, sello) o de cursos (72 px, círculo),
 *  con el texto, el encaje a la derecha y la flecha; opcionalmente, la fila «Ver más». */
@Component({
  selector: 'app-esqueleto-filas',
  template: `
    <div class="lista-esq-d">
      @for (n of indices(); track n) {
        <div class="flex items-center gap-4 px-3" [style.height.px]="tipo() === 'curso' ? 72 : 64">
          @if (tipo() === 'curso') {
            <span class="grid size-[42px] shrink-0 place-items-center">
              <i class="hueso size-[38px] rounded-full!"></i>
            </span>
          } @else {
            <i class="hueso size-[42px] shrink-0 rounded-[13px]!"></i>
          }
          <span class="grid min-w-0 flex-1 gap-2">
            <i class="hueso h-3.5" [style.width.%]="anchos[n % anchos.length]"></i>
            <i class="hueso h-3 w-1/4"></i>
          </span>
          <span
            class="grid shrink-0 justify-items-end gap-2"
            [style.width.px]="tipo() === 'curso' ? 160 : 140"
          >
            <i class="hueso h-3 w-28"></i>
            @if (tipo() === 'oferta') {
              <i class="hueso h-1 w-[66px] rounded-full!"></i>
            }
          </span>
          <i class="hueso size-4 shrink-0 rounded!"></i>
        </div>
      }
      @if (verMas()) {
        <div class="flex h-16 items-center gap-4 px-3">
          <i class="hueso size-[42px] shrink-0 rounded-[13px]!"></i>
          <i class="hueso h-3.5 w-28"></i>
        </div>
      }
    </div>
  `,
})
export class EsqueletoFilas {
  readonly filas = input(5);
  readonly tipo = input<'oferta' | 'curso'>('oferta');
  readonly verMas = input(false);
  protected readonly indices = computed(() => [...Array(this.filas()).keys()]);
  /** Títulos de distinto largo, para que no parezcan una plantilla repetida */
  protected readonly anchos = [46, 38, 30, 42, 26];
}
