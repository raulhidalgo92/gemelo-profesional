// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Check, FileUp, LucideAngularModule } from 'lucide-angular';

import { conEsqueleto } from '../../nucleo/esqueleto';
import { Camino, FuturoService, Puesto, TipoCamino } from '../../nucleo/futuro.service';
import { Accesos, DestinoAccesos } from '../../nucleo/ui/accesos';
import { ArbolCaminos } from './arbol';
import { BannerCamino } from './banner-camino';
import { HojaCamino } from './hoja-camino';
import { EsqueletoFuturo } from './esqueleto';
import { OtroDestino } from './otro-destino';
import { Sankey } from './sankey';

const DURACION_AVISO = 3500;

/** «Mi futuro»: de dónde vienes, dónde estás y hacia dónde puedes ir. */
@Component({
  selector: 'app-futuro',
  imports: [
    Accesos,
    ArbolCaminos,
    BannerCamino,
    EsqueletoFuturo,
    HojaCamino,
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
  private readonly buscador = viewChild('buscadorEscritorio', { read: OtroDestino });
  private readonly buscadorMovil = viewChild('buscadorMovil', { read: OtroDestino });

  protected readonly iconos = { Check, FileUp };

  /** undefined: cargando · null: error. El esqueleto se ve al menos medio segundo: si los
   *  caminos ya estaban calculados, la respuesta llega tan rápido que parpadearía. */
  protected readonly datos = toSignal(conEsqueleto(this.servicio.futuro()), {
    initialValue: undefined,
  });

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

  /** El camino del destino elegido, para el banner de arriba en el móvil */
  protected readonly caminoDestino = computed(() => {
    const destino = this.destino();
    if (!destino) return null;
    const otro = this.otro();
    if (otro?.ocupacion_uri === destino) return otro;
    return this.caminos().find((c) => c.ocupacion_uri === destino) ?? null;
  });

  private readonly hoja = viewChild<ElementRef<HTMLDialogElement>>('hoja');
  /** Móvil: el banner del destino recién elegido se ilumina un momento */
  protected readonly ilumina = signal(false);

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
        // Móvil: se cierra la hoja, la página sube y el banner del destino se ilumina
        const hoja = this.hoja()?.nativeElement;
        if (hoja?.open) {
          hoja.close();
          window.scrollTo({ top: 0, behavior: 'smooth' });
          this.ilumina.set(true);
          setTimeout(() => this.ilumina.set(false), 1400);
        }
      },
      error: () => {
        this.guardando.set(false);
        this.avisar('No hemos podido guardar tu destino. Inténtalo de nuevo.');
      },
    });
  }

  /** Móvil: un camino se abre en una hoja; «otro» abre el buscador si aún no hay puesto */
  protected abrirHoja(tipo: TipoCamino, cambiar = false): void {
    if (cambiar) this.otro.set(null);
    this.elegido.set(tipo);
    this.hoja()?.nativeElement.showModal();
    if (tipo === 'otro' && !this.otro()) {
      afterNextRender(() => this.buscadorMovil()?.enfocar(), { injector: this.injector });
    }
  }

  /** Al cerrar la hoja se vuelve al destino, como al entrar */
  protected alCerrarHoja(): void {
    const d = this.datos();
    if (!this.otro() && this.elegido() === 'otro') {
      this.elegido.set(d?.caminos.find((c) => c.ocupacion_uri === this.destino())?.tipo ?? null);
    }
  }

  /** Un clic en el fondo oscuro llega al propio <dialog> */
  protected clicFueraHoja(evento: MouseEvent): void {
    if (evento.target === this.hoja()?.nativeElement) this.hoja()?.nativeElement.close();
  }

  /** Lo que la franja cuenta de las demás páginas */
  protected accesos(c: Camino): DestinoAccesos {
    return { ...c, cursos: c.cursos.length, faltan: c.faltan.length };
  }

  private avisar(texto: string): void {
    clearTimeout(this.reloj);
    this.aviso.set(texto);
    this.reloj = setTimeout(() => this.aviso.set(''), DURACION_AVISO);
  }
}
