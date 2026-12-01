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
  input,
  model,
  signal,
} from '@angular/core';

import { Experiencia } from '../../nucleo/gemelo.service';
import { Camino, TipoCamino } from '../../nucleo/futuro.service';
import { COLOR, ETIQUETA, hoyEtiqueta } from './caminos';
import {
  ALTO,
  alturasDestinos,
  anioDecimal,
  ANCHO,
  curva,
  largoCurva,
  llegaA,
  pct,
  tramos,
  VELOCIDAD,
  XD,
  XH,
  Y,
} from './geometria';

/** Opacidad de las ramas no elegidas, y de todas si aún no hay ninguna */
const APAGADO = 0.38;
const SIN_ELEGIR = 0.7;
/** Grosor de las ramas: todas iguales */
const GROSOR = 11;
const GRIS_TRAMOS = ['#e3e3e9', '#cfcfd8'];
const INDIGO = '#332c78';
const DURACION_RELLENO = 750;

interface Rama {
  tipo: TipoCamino;
  titulo: string;
  /** Segunda línea de la etiqueta: «Un giro cercano», «Tu destino» */
  detalle: string;
  color: string;
  y: number;
  d: string;
  dMovil: string;
  yMovil: number;
  /** Rama de «otro destino» sin puesto elegido: solo su contorno */
  abierta: boolean;
  /** Al cargar: cuánto tarda en dibujarse y cuándo llega a su destino (ms) */
  duracion: number;
  llegada: number;
}

/** Sankey de «Mi futuro»: la trayectoria hasta «Hoy» y los caminos que se abren. */
@Component({
  selector: 'app-sankey',
  templateUrl: './sankey.html',
  styleUrl: './sankey.css',
})
export class Sankey {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  readonly experiencias = input.required<Experiencia[]>();
  readonly caminos = input.required<Camino[]>();
  /** Camino hasta el puesto que el usuario ha buscado en «otro destino» */
  readonly otro = input<Camino | null>(null);
  /** El destino guardado: su etiqueta dice «Tu destino» */
  readonly destino = input<string | null>(null);
  /** null: todavía sin pulsar ninguno; todas las ramas se ven igual */
  readonly elegido = model.required<TipoCamino | null>();

  protected readonly ancho = ANCHO;
  protected readonly alto = ALTO;
  protected readonly y = Y;
  protected readonly xh = XH;
  protected readonly xd = XD;
  protected readonly grosor = GROSOR;
  protected readonly apagado = computed(() => (this.elegido() ? APAGADO : SIN_ELEGIR));
  protected readonly indigo = INDIGO;
  protected readonly pct = pct;
  protected readonly llegaA = llegaA;
  protected readonly velocidad = VELOCIDAD;

  private readonly hoy = new Date();
  protected readonly hoyTexto = hoyEtiqueta(this.hoy);
  protected readonly tramos = computed(() => tramos(this.experiencias(), anioDecimal(this.hoy)));
  protected readonly grisTramo = (i: number) => GRIS_TRAMOS[i % GRIS_TRAMOS.length];

  protected readonly ramas = computed<Rama[]>(() => {
    const otro = this.otro();
    const filas = [
      ...this.caminos().map((c) => ({ c, abierta: false })),
      { c: otro, abierta: !otro },
    ];
    const alturas = alturasDestinos(filas.length);
    const alturasMovil = alturasDestinos(filas.length).map((v) => 20 + ((v - 30) / 192) * 135);
    return filas.map(({ c, abierta }, i) => {
      const tipo = c?.tipo ?? 'otro';
      return {
        tipo,
        titulo: c?.titulo ?? 'Elige cualquier puesto',
        detalle: !c
          ? 'Para reciclarte o dar un giro'
          : c.ocupacion_uri === this.destino()
            ? 'Tu destino'
            : ETIQUETA[tipo],
        color: COLOR[tipo],
        y: alturas[i],
        d: curva(XH, Y, XD, alturas[i]),
        yMovil: alturasMovil[i],
        dMovil: curva(30, 85, 330, alturasMovil[i]),
        abierta,
        duracion: largoCurva(XH, Y, XD, alturas[i]) / VELOCIDAD,
        llegada: llegaA(XH) + largoCurva(XH, Y, XD, alturas[i]) / VELOCIDAD,
      };
    });
  });

  /** Orden de dibujo: la rama abierta, por detrás de las demás */
  protected readonly ramasDibujo = computed(() =>
    [...this.ramas()].sort((a, b) => Number(b.abierta) - Number(a.abierta)),
  );

  /** El nodo del camino elegido se enciende cuando su rama termina de rellenarse */
  protected readonly llegando = signal(false);
  private reloj?: ReturnType<typeof setTimeout>;

  constructor() {
    afterNextRender(() => this.trazar());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.reloj));
  }

  protected elegir(tipo: TipoCamino): void {
    if (tipo === this.elegido()) return;
    this.elegido.set(tipo);
    this.rellenar();
  }

  /** Para el componente padre: la rama de «otro destino» se rellena al elegir un puesto */
  rellenar(): void {
    clearTimeout(this.reloj);
    this.llegando.set(true);
    this.reloj = setTimeout(() => this.llegando.set(false), DURACION_RELLENO + 600);
    afterNextRender(
      () => {
        if (sinMovimiento()) return;
        for (const p of this.host.nativeElement.querySelectorAll<SVGPathElement>('.relleno')) {
          dibujar(p, `stroke-dashoffset ${DURACION_RELLENO}ms cubic-bezier(.4,0,.2,1)`);
        }
      },
      { injector: this.injector },
    );
  }

  /** Al cargar, una sola línea avanza a velocidad constante desde el primer puesto hasta
   *  «Hoy» y allí se abre en todas las ramas a la vez. Cada pieza sabe cuándo empieza
   *  (`data-retraso`) y cuánto dura (`data-dur`); nodos y etiquetas aparecen cuando
   *  la línea llega a ellos (`data-aparece`). */
  private trazar(): void {
    if (sinMovimiento()) return;
    const host = this.host.nativeElement;
    for (const el of host.querySelectorAll<SVGElement>('[data-retraso]')) {
      const { retraso, dur } = el.dataset;
      // Un tramo es un trazo; una rama es un grupo con su trazo tenue y, si está elegida, el relleno
      const trazos = el instanceof SVGPathElement ? [el] : [...el.querySelectorAll('path')];
      for (const t of trazos) {
        dibujar(t, `stroke-dashoffset ${dur}ms linear ${retraso}ms`);
      }
    }
    for (const el of host.querySelectorAll<HTMLElement | SVGElement>('[data-aparece]')) {
      el.style.transition = 'none';
      el.style.opacity = '0';
      el.getBoundingClientRect();
      el.style.transition = `opacity 250ms ease-out ${el.dataset['aparece']}ms`;
      el.style.opacity = '';
      // Después, cada elemento recupera sus propias transiciones (el fondo de las etiquetas…)
      el.addEventListener('transitionend', () => (el.style.transition = ''), { once: true });
    }
  }
}

/** Quien pide menos movimiento (o un entorno sin animaciones) ve el gráfico ya dibujado */
function sinMovimiento(): boolean {
  return typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Dibuja un trazo desde su inicio: lo oculta con un guion de su longitud y lo desplaza. */
function dibujar(p: SVGGeometryElement, transicion: string): void {
  const largo = p.getTotalLength();
  p.style.transition = 'none';
  p.style.strokeDasharray = `${largo}`;
  p.style.strokeDashoffset = `${largo}`;
  p.getBoundingClientRect();
  p.style.transition = transicion;
  p.style.strokeDashoffset = '0';
}
