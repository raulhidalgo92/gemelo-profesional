// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input, output } from '@angular/core';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  Info,
  LucideAngularModule,
  Pencil,
} from 'lucide-angular';

import { Camino } from '../../nucleo/futuro.service';
import { AYUDA, COLOR, ETIQUETA, euros, horasFormacion } from './caminos';
import { CompetenciasCamino } from './competencias-camino';

/** Tarjeta de un camino: el puesto, sus cifras, las competencias y por qué se propone. */
@Component({
  selector: 'app-detalle-camino',
  imports: [CompetenciasCamino, LucideAngularModule],
  templateUrl: './detalle-camino.html',
  styleUrl: './detalle-camino.css',
  host: { '[style.--c]': 'color()' },
})
export class DetalleCamino {
  readonly camino = input.required<Camino>();
  readonly salarioActual = input<number | null>(null);
  readonly esDestino = input(false);
  readonly guardando = input(false);
  readonly elegir = output<void>();
  /** Solo en «otro destino»: volver al buscador */
  readonly cambiar = output<void>();

  protected readonly iconos = {
    ArrowDown,
    ArrowRight,
    ArrowUp,
    Check,
    Info,
    Pencil,
  };
  protected readonly ayuda = AYUDA;
  protected readonly euros = euros;

  protected readonly color = computed(() => COLOR[this.camino().tipo]);
  protected readonly etiqueta = computed(() => ETIQUETA[this.camino().tipo]);
  protected readonly formacion = computed(() => horasFormacion(this.camino()));
  protected readonly diferencia = computed(() => {
    const { salario } = this.camino();
    const actual = this.salarioActual();
    return salario !== null && actual !== null ? salario - actual : null;
  });
}
