// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, input, output } from '@angular/core';
import { Check, ChevronRight, LucideAngularModule, Search } from 'lucide-angular';

import { Experiencia } from '../../nucleo/gemelo.service';
import { Camino, TipoCamino } from '../../nucleo/futuro.service';
import { COLOR, ETIQUETA } from './caminos';

/** Qué quiere decir cada camino, debajo de su nombre */
const SENTIDO: Record<TipoCamino, string> = {
  crecer: 'Lo que ya haces, con más alcance',
  giro: 'Otra función, con mucho de lo tuyo',
  nuevo: 'Un cambio mayor, con camino',
  otro: '',
};

/**
 * «Tus caminos» en el móvil y la tableta: en lugar del Sankey, de dónde vienes en una fila que
 * se desliza y, debajo, un árbol vertical con una rama por camino (prototipo móvil).
 */
@Component({
  selector: 'app-arbol-caminos',
  imports: [LucideAngularModule, NgTemplateOutlet],
  styleUrl: './arbol.css',
  template: `
    <ol class="vienes" aria-label="De dónde vienes">
      @for (e of vienes(); track $index) {
        <li class="paso" [class.hoy]="$last">
          <small>{{ $last ? 'Hoy' : e.inicio }}</small>
          {{ e.puesto }}
        </li>
        @if (!$last) {
          <lucide-icon class="flecha" [img]="iconos.ChevronRight" [size]="16" aria-hidden="true" />
        }
      }
    </ol>

    <div class="arbol">
      @for (c of caminos(); track c.ocupacion_uri) {
        <div class="rama" [style.--c]="color[c.tipo]">
          <h3>
            {{ etiqueta[c.tipo] }} <small>· {{ sentido[c.tipo] }}</small>
          </h3>
          <ng-container *ngTemplateOutlet="tarjeta; context: { $implicit: c }" />
        </div>
      }

      <div class="rama" [style.--c]="color.otro">
        <h3>
          {{ etiqueta.otro }}
          @if (otro()) {
            <button type="button" class="cambiar-otro" (click)="cambiar.emit()">Cambiar</button>
          }
        </h3>
        @if (otro(); as c) {
          <ng-container *ngTemplateOutlet="tarjeta; context: { $implicit: c }" />
        } @else {
          <button type="button" class="pegar" (click)="abrir.emit('otro')">
            <span class="ico"><lucide-icon [img]="iconos.Search" [size]="16" /></span>
            <span>
              <b>¿Tienes otro puesto en mente?</b>
              <small>Búscalo y te decimos qué te falta</small>
            </span>
          </button>
        }
      </div>
    </div>

    <ng-template #tarjeta let-c>
      <button
        type="button"
        class="camino"
        [class.es]="c.ocupacion_uri === destino()"
        (click)="abrir.emit(c.tipo)"
      >
        <span class="t">
          <b>{{ c.titulo }}</b>
          @if (c.ocupacion_uri === destino()) {
            <span class="marca-destino"
              ><lucide-icon [img]="iconos.Check" [size]="14" />Tu destino</span
            >
          } @else {
            <lucide-icon [img]="iconos.ChevronRight" [size]="16" class="text-tinta-tenue" />
          }
        </span>
        <span class="d">
          <span class="flex items-center gap-2">
            <span class="barrita" aria-hidden="true"><i [style.width.%]="porcentaje(c)"></i></span>
            {{ c.tiene.length }} de {{ c.competencias_total }}
          </span>
          @if (diferencia(c); as dif) {
            <span [class.sube]="dif > 0">{{ dif > 0 ? '+' : '' }}{{ euros(dif) }}/año</span>
          }
        </span>
      </button>
    </ng-template>
  `,
})
export class ArbolCaminos {
  readonly experiencias = input.required<Experiencia[]>();
  readonly caminos = input.required<Camino[]>();
  readonly otro = input<Camino | null>(null);
  readonly destino = input<string | null>(null);
  readonly salarioActual = input<number | null>(null);
  /** Se toca un camino: la página abre su hoja */
  readonly abrir = output<TipoCamino>();
  readonly cambiar = output<void>();

  protected readonly iconos = { Check, ChevronRight, Search };
  protected readonly color = COLOR;
  protected readonly etiqueta = ETIQUETA;
  protected readonly sentido = SENTIDO;

  /** Los tres últimos puestos, con el actual al final */
  protected readonly vienes = computed(() => this.experiencias().slice(-3));

  protected porcentaje(c: Camino): number {
    return c.competencias_total ? (c.tiene.length / c.competencias_total) * 100 : 0;
  }

  protected diferencia(c: Camino): number | null {
    const actual = this.salarioActual();
    if (c.salario === null || actual === null) return null;
    return Math.round(c.salario) - Math.round(actual) || null;
  }

  protected euros(n: number): string {
    return `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('es-ES')} €`;
  }
}
