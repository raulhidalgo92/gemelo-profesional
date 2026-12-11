// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ArrowRight, ChevronDown, LucideAngularModule } from 'lucide-angular';

import { conEsqueleto } from '../../nucleo/esqueleto';
import { FormacionService } from '../../nucleo/formacion.service';
import { FilaCurso } from './fila-curso';
import { Medidor } from './medidor';

const NUMEROS = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco'];
/** Cursos a la vista antes de «Ver N más», como en Empleo */
export const PRIMEROS = 5;

/** «Formación»: los cursos del SEPE que te acercan a tu destino, en el orden en que
 *  conviene hacerlos. */
@Component({
  selector: 'app-formacion',
  imports: [FilaCurso, LucideAngularModule, Medidor, RouterLink],
  templateUrl: './formacion.html',
  styleUrl: './formacion.css',
})
export class FormacionPagina {
  protected readonly iconos = { ArrowRight, ChevronDown };

  /** undefined: cargando · null: error */
  protected readonly datos = toSignal(conEsqueleto(inject(FormacionService).ruta(true)), {
    initialValue: undefined,
  });
  protected readonly verTodos = signal(false);

  protected readonly enRuta = computed(() => this.datos()?.cursos.filter((c) => c.en_ruta) ?? []);
  protected readonly extra = computed(() => this.datos()?.cursos.filter((c) => !c.en_ruta) ?? []);
  protected readonly primero = computed(() => this.enRuta()[0] ?? null);
  /** Los de la ruta primero, numerados, y luego los demás */
  protected readonly visibles = computed(() => {
    const cursos = [...this.enRuta(), ...this.extra()];
    return this.verTodos() ? cursos : cursos.slice(0, PRIMEROS);
  });
  protected readonly ocultos = computed(
    () => this.enRuta().length + this.extra().length - this.visibles().length,
  );

  /** «Tres cursos y llegas a Analista financiera» */
  protected readonly resumen = computed(() => {
    const d = this.datos();
    const ruta = this.enRuta();
    if (!d?.destino) return '';
    if (!ruta.length) {
      return d.cubiertas === d.total
        ? 'Ya tienes todo lo que pide el puesto.'
        : 'No hay cursos del SEPE para lo que te falta.';
    }
    const cursos = ruta.length === 1 ? 'Un curso' : `${ruta.length} cursos`;
    const completa = ruta[ruta.length - 1].llegas === d.total;
    return completa ? `${cursos} y llegas a ${d.destino}.` : `${cursos} te acercan a ${d.destino}.`;
  });

  /** «dos competencias» */
  protected cuantas(n: number): string {
    const texto = NUMEROS[n] ?? String(n);
    return `${texto} ${n === 1 ? 'competencia' : 'competencias'}`;
  }
}
