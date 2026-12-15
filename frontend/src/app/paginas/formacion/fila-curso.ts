// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  GraduationCap,
  LucideAngularModule,
} from 'lucide-angular';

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
        <small class="escritorio">{{ datos() }}</small>
        <!-- Móvil y tableta: horas, encaje y lo que ganas, en una línea (prototipo móvil) -->
        <span class="encaje movil">
          @if (c.horas) {
            <span class="horas"
              ><lucide-icon [img]="iconos.Clock" [size]="13" />{{ c.horas }} h</span
            >
          }
          @if (c.en_ruta) {
            <ng-container *ngTemplateOutlet="linea; context: { clase: '' }" />
            <span
              ><b>{{ c.llegas }} de {{ total() }}</b>
              @if (c.llegas > c.antes) {
                · <span class="gana">+{{ c.llegas - c.antes }}</span>
              }
            </span>
          } @else {
            <span
              >Lo piden <b>{{ c.ofertas }} {{ c.ofertas === 1 ? 'oferta' : 'ofertas' }}</b></span
            >
          }
        </span>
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
      <lucide-icon class="ir escritorio" [img]="iconos.ArrowRight" [size]="16" />
      <lucide-icon class="ir-movil movil" [img]="iconos.ChevronRight" [size]="16" />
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

  protected readonly iconos = { ArrowRight, ChevronRight, Clock, GraduationCap };
  protected readonly datos = computed(() => datosCurso(this.curso()));
}

/** «48 h · Presencial» */
export function datosCurso(c: CursoRuta): string {
  return [c.horas ? `${c.horas} h` : null, c.modalidad].filter(Boolean).join(' · ');
}
