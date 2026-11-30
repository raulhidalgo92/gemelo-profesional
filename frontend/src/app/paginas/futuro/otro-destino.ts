// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ArrowRight, LucideAngularModule, Search } from 'lucide-angular';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { FuturoService, Puesto } from '../../nucleo/futuro.service';
import { euros } from './caminos';

const ESPERA_ESCRITURA = 250;

/** «Otro destino»: buscar cualquier puesto, aunque sea de otro sector, y ver su encaje. */
@Component({
  selector: 'app-otro-destino',
  imports: [LucideAngularModule],
  templateUrl: './otro-destino.html',
  styleUrl: './otro-destino.css',
})
export class OtroDestino {
  private readonly futuro = inject(FuturoService);

  /** Puestos con buen encaje que se muestran antes de escribir nada */
  readonly sugerencias = input<Puesto[]>([]);
  readonly elegido = output<Puesto>();

  protected readonly iconos = { ArrowRight, Search };
  protected readonly euros = euros;
  protected readonly busqueda = signal('');

  /** undefined: buscando · lista: resultados de la búsqueda */
  private readonly encontrados = toSignal(
    toObservable(this.busqueda).pipe(
      map((q) => q.trim()),
      debounceTime(ESPERA_ESCRITURA),
      distinctUntilChanged(),
      switchMap((q) =>
        q.length < 2 ? of(null) : this.futuro.buscarPuestos(q).pipe(catchError(() => of([]))),
      ),
    ),
    { initialValue: null },
  );

  protected readonly puestos = computed(() => this.encontrados() ?? this.sugerencias());
  protected readonly buscando = computed(() => this.busqueda().trim().length >= 2);
}
