// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowRight, GraduationCap, LucideAngularModule } from 'lucide-angular';

import { CursoRuta } from '../../nucleo/formacion.service';

/** Un curso de la ruta: su número de orden y cuánto llevarías al terminarlo. Los que no están
 *  en la ruta llevan un birrete y las ofertas que piden lo que enseñan. */
@Component({
  selector: 'app-fila-curso',
  imports: [LucideAngularModule, NgTemplateOutlet, RouterLink],
  template: `
    @let c = curso();
    <a class="fila" [routerLink]="['/formacion', c.codigo]">
      <span class="orden" [class.mas]="!c.en_ruta" aria-hidden="true">
        @if (c.en_ruta) {
          {{ numero() }}
        } @else {
          <lucide-icon [img]="iconos.GraduationCap" [size]="16" />
        }
      </span>
      <span class="tx">
        <b>{{ c.denominacion }}</b>
        <small>
          @if (c.en_ruta) {
            <span class="movil">{{ c.llegas }} de {{ total() }} competencias · </span>
          }
          {{ datos() }}
        </small>
        @if (c.en_ruta) {
          <ng-container *ngTemplateOutlet="linea; context: { clase: 'movil' }" />
        }
      </span>
      <span class="cuantas">
        @if (c.en_ruta) {
          <span
            ><b>{{ c.llegas }} de {{ total() }}</b> competencias</span
          >
          <ng-container *ngTemplateOutlet="linea; context: { clase: '' }" />
        } @else {
          <span
            >Lo piden <b>{{ c.ofertas }}</b> {{ c.ofertas === 1 ? 'oferta' : 'ofertas' }}</span
          >
        }
      </span>
      <lucide-icon class="ir" [img]="iconos.ArrowRight" [size]="16" />
    </a>
    <ng-template #linea let-clase="clase">
      <span class="linea" [class]="clase" aria-hidden="true">
        <i [style.width.%]="(100 * c.antes) / total()"></i>
        <u
          [style.left.%]="(100 * c.antes) / total()"
          [style.width.%]="(100 * (c.llegas - c.antes)) / total()"
        ></u>
      </span>
    </ng-template>
  `,
  styleUrl: './fila-curso.css',
})
export class FilaCurso {
  readonly curso = input.required<CursoRuta>();
  /** Posición en la ruta (desde 1) */
  readonly numero = input(0);
  /** Competencias esenciales del destino */
  readonly total = input.required<number>();

  protected readonly iconos = { ArrowRight, GraduationCap };
  protected readonly datos = computed(() => datosCurso(this.curso()));
}

/** «48 h · Presencial» */
export function datosCurso(c: CursoRuta): string {
  return [c.horas ? `${c.horas} h` : null, c.modalidad].filter(Boolean).join(' · ');
}
