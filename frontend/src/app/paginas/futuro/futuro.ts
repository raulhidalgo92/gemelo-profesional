// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Check, FileUp, LucideAngularModule } from 'lucide-angular';
import { catchError, forkJoin, map, of, timer } from 'rxjs';

import { Camino, FuturoService, Puesto, TipoCamino } from '../../nucleo/futuro.service';
import { Accesos, DestinoAccesos } from '../../nucleo/ui/accesos';
import { BannerCamino } from './banner-camino';
import { EsqueletoFuturo } from './esqueleto';
import { OtroDestino } from './otro-destino';
import { Sankey } from './sankey';

const DURACION_AVISO = 3500;
const MIN_ESQUELETO = 500;

/** «Mi futuro»: de dónde vienes, dónde estás y hacia dónde puedes ir. */
@Component({
  selector: 'app-futuro',
  imports: [
    Accesos,
    BannerCamino,
    EsqueletoFuturo,
    LucideAngularModule,
    OtroDestino,
    RouterLink,
    Sankey,
  ],
  templateUrl: './futuro.html',
  styleUrl: './futuro.css',
})
export class FuturoPagina {
  private readonly servicio = inject(FuturoService);
  private readonly injector = inject(Injector);
  private readonly sankey = viewChild(Sankey);
  private readonly buscador = viewChild(OtroDestino);

  protected readonly iconos = { Check, FileUp };

  /** undefined: cargando · null: error. El esqueleto se ve al menos medio segundo: si los
   *  caminos ya estaban calculados, la respuesta llega tan rápido que parpadearía. */
  protected readonly datos = toSignal(
    forkJoin([this.servicio.futuro().pipe(catchError(() => of(null))), timer(MIN_ESQUELETO)]).pipe(
      map(([futuro]) => futuro),
    ),
    { initialValue: undefined },
  );

  protected readonly caminos = computed(() => this.datos()?.caminos ?? []);
  /** Camino hasta el puesto buscado en «otro destino» (null: todavía sin elegir) */
  protected readonly otro = linkedSignal<Camino | null>(() => this.datos()?.otro_destino ?? null);
  protected readonly destino = linkedSignal(() => this.datos()?.destino_uri ?? null);

  /** Se empieza por el destino guardado; si no hay, sin pulsar ninguno */
  protected readonly elegido = linkedSignal<TipoCamino | null>(() => {
    const d = this.datos();
    if (d?.otro_destino) return 'otro';
    return d?.caminos.find((c) => c.ocupacion_uri === d.destino_uri)?.tipo ?? null;
  });

  protected readonly visible = computed(() =>
    this.elegido() === 'otro'
      ? this.otro()
      : (this.caminos().find((c) => c.tipo === this.elegido()) ?? null),
  );

  protected readonly cargandoOtro = signal(false);
  protected readonly guardando = signal(false);
  protected readonly aviso = signal('');
  private reloj?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.reloj));
  }

  /** Puesto elegido en el buscador: se trae su camino completo y su rama se rellena */
  protected alElegirPuesto(puesto: Puesto): void {
    this.cargandoOtro.set(true);
    this.servicio.camino(puesto.ocupacion_uri).subscribe({
      next: (camino) => {
        this.cargandoOtro.set(false);
        this.otro.set(camino);
        this.sankey()?.rellenar();
      },
      error: () => {
        this.cargandoOtro.set(false);
        this.avisar('No hemos podido calcular ese camino. Inténtalo de nuevo.');
      },
    });
  }

  protected cambiarOtro(): void {
    this.otro.set(null);
    afterNextRender(() => this.buscador()?.enfocar(), { injector: this.injector });
  }

  protected elegirDestino(camino: Camino): void {
    this.guardando.set(true);
    this.servicio.elegirDestino(camino.ocupacion_uri).subscribe({
      next: () => {
        this.guardando.set(false);
        this.destino.set(camino.ocupacion_uri);
        this.avisar(`Destino elegido: ${camino.titulo}`);
      },
      error: () => {
        this.guardando.set(false);
        this.avisar('No hemos podido guardar tu destino. Inténtalo de nuevo.');
      },
    });
  }

  /** Lo que la franja cuenta de las demás páginas */
  protected accesos(c: Camino): DestinoAccesos {
    return { ...c, cursos: c.cursos.length };
  }

  private avisar(texto: string): void {
    clearTimeout(this.reloj);
    this.aviso.set(texto);
    this.reloj = setTimeout(() => this.aviso.set(''), DURACION_AVISO);
  }
}
