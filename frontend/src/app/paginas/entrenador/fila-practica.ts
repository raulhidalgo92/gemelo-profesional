// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input, output } from '@angular/core';
import { ChevronRight, Languages, LucideAngularModule } from 'lucide-angular';

import { haceCuanto, nota, OpcionPractica } from '../../nucleo/entrenador.service';
import { mayuscula } from '../../nucleo/texto';
import { Sello } from '../empleo/sello';
import { Circulos } from './circulos';
import { Puntitos } from './puntitos';

/** Algo que practicar: delante, la empresa (ofertas) o los dos círculos del gemelo; a la
 *  derecha, tu última nota o, si la dejaste a medias, «Continuar» con los cinco puntos. */
@Component({
  selector: 'app-fila-practica',
  imports: [Circulos, LucideAngularModule, Puntitos, Sello],
  template: `
    @let o = opcion();
    <button type="button" class="fila" (click)="elegir.emit(o)">
      @if (o.tipo === 'oferta') {
        <app-sello [empresa]="o.empresa" />
      } @else {
        <app-circulos [estado]="o.estado ?? 'falta'" />
      }
      <span class="tx">
        <b>{{ titulo() }}</b>
        <small>{{ detalle() }}</small>
      </span>
      @if (aMedias(); as u) {
        <span class="seguir">
          <span>Continuar</span>
          <app-puntitos [total]="u.total" [paso]="u.respondidas" />
        </span>
      } @else if (calificacion(); as c) {
        <span class="nota"
          >{{ c[0] }}<small>{{ c[1] }}</small></span
        >
      } @else {
        <lucide-icon class="ir" [img]="iconos.ChevronRight" [size]="16" />
      }
    </button>
  `,
  styleUrls: ['../empleo/fila-oferta.css', './fila-practica.css'],
})
export class FilaPractica {
  readonly opcion = input.required<OpcionPractica>();
  readonly elegir = output<OpcionPractica>();

  protected readonly iconos = { ChevronRight, Languages };
  protected readonly titulo = computed(() => mayuscula(this.opcion().titulo));
  protected readonly aMedias = computed(() => {
    const u = this.opcion().ultima;
    return u?.estado === 'en_curso' && u.respondidas ? u : null;
  });
  /** [«3,4», «de 5»] o, en inglés, [«B1», «nivel»] */
  protected readonly calificacion = computed((): [string, string] | null => {
    const u = this.opcion().ultima;
    if (u?.estado !== 'terminada') return null;
    if (u.nivel && this.opcion().tipo === 'ingles') return [u.nivel, 'nivel'];
    return u.nota === null ? null : [nota(u.nota), 'de 5'];
  });
  protected readonly detalle = computed(() => {
    const o = this.opcion();
    const partes = [o.detalle, o.horas ? `${o.horas} h` : ''];
    if (o.ultima?.estado === 'terminada') partes.push(`practicada ${haceCuanto(o.ultima.cuando)}`);
    return partes.filter(Boolean).join(' · ');
  });
}
