// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';
import { Check, GraduationCap, LucideAngularModule } from 'lucide-angular';

import { Camino } from '../../nucleo/futuro.service';
import { AYUDA, nombreCurso, origenes, tresFilas } from './caminos';
import { UnaLinea } from './una-linea';

/** Dos columnas: las competencias del puesto que ya llevas (y de qué competencias tuyas
 *  vienen) y las que te faltan (y con qué cursos del SEPE se cubren). */
@Component({
  selector: 'app-competencias-camino',
  imports: [LucideAngularModule, UnaLinea],
  templateUrl: './competencias-camino.html',
  styleUrl: './competencias-camino.css',
})
export class CompetenciasCamino {
  readonly camino = input.required<Camino>();

  protected readonly iconos = { Check, GraduationCap };
  protected readonly ayuda = AYUDA;
  protected readonly nombreCurso = nombreCurso;

  protected readonly origenes = computed(() => tresFilas(origenes(this.camino().tiene)));
  protected readonly cursos = computed(() => tresFilas(this.camino().cursos));
  /** El curso que más competencias cubre: por ahí se empieza */
  protected readonly primerPaso = computed(() => this.camino().cursos[0]?.codigo);
}
