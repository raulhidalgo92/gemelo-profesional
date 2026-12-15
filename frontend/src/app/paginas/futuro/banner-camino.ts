// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input, output } from '@angular/core';
import { ArrowRight, Check, LucideAngularModule, Pencil } from 'lucide-angular';

import { Camino } from '../../nucleo/futuro.service';
import { COLOR, ETIQUETA, textoSalario, textoSalarioCorto } from './caminos';

/** Banner del camino pulsado: cuánto llevas, cómo cambia el salario y elegirlo como destino. */
@Component({
  selector: 'app-banner-camino',
  imports: [LucideAngularModule],
  templateUrl: './banner-camino.html',
  styleUrl: './banner-camino.css',
  host: { '[style.--c]': 'color()' },
})
export class BannerCamino {
  readonly camino = input.required<Camino>();
  readonly salarioActual = input<number | null>(null);
  readonly esDestino = input(false);
  readonly guardando = input(false);
  readonly elegir = output<void>();
  /** Solo en un puesto buscado: volver al buscador */
  readonly cambiar = output<void>();

  protected readonly iconos = { ArrowRight, Check, Pencil };

  protected readonly color = computed(() => COLOR[this.camino().tipo]);
  protected readonly etiqueta = computed(() =>
    this.esDestino() ? 'Tu destino' : ETIQUETA[this.camino().tipo],
  );
  protected readonly salarioCorto = computed(() =>
    textoSalarioCorto(this.camino().salario, this.salarioActual()),
  );
  protected readonly salario = computed(() =>
    textoSalario(this.camino().salario, this.salarioActual()),
  );
  /** Un tramo por competencia del puesto: true, la que ya cubres */
  protected readonly tramos = computed(() =>
    Array.from(
      { length: this.camino().competencias_total },
      (_, i) => i < this.camino().tiene.length,
    ),
  );
}
