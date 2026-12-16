// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { ArrowRight, ChevronRight, LucideAngularModule, Search } from 'lucide-angular';
import { catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { FuturoService, Puesto } from '../../nucleo/futuro.service';

const ESPERA_ESCRITURA = 250;

/** «Otro destino»: buscar cualquier puesto, aunque sea de otro sector, y ver cuánto llevas. */
@Component({
  selector: 'app-otro-destino',
  imports: [LucideAngularModule],
  templateUrl: './otro-destino.html',
  styleUrl: './otro-destino.css',
})
export class OtroDestino {
  private readonly futuro = inject(FuturoService);
  private readonly campo = viewChild.required<ElementRef<HTMLInputElement>>('campo');

  /** Puestos con buen encaje que se muestran antes de escribir nada */
  readonly sugerencias = input<Puesto[]>([]);
  readonly elegido = output<Puesto>();

  protected readonly iconos = { ArrowRight, ChevronRight, Search };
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

  enfocar(): void {
    this.campo().nativeElement.focus();
  }
}
