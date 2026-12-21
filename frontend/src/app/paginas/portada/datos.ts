// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Briefcase, Compass, GraduationCap, LucideAngularModule, Mic } from 'lucide-angular';
import { catchError, of } from 'rxjs';

import { ApiService } from '../../nucleo/api.service';
import { Aparece, crearEfectos, limitar, prepararLienzo, suavizar } from '../../nucleo/ui/efectos';

const ALTO_CABECERA = 72;

/** Fuentes públicas y módulos (por su posición en `modulos`) que las usan */
const FUENTES = [
  { dato: 'Ofertas', origen: 'Feina Activa y Castilla y León', usan: [1, 3] },
  { dato: 'Formaciones', origen: 'SEPE', usan: [2, 3] },
  { dato: 'Competencias', origen: 'ESCO', usan: [0, 1, 2, 3] },
  { dato: 'Ocupaciones', origen: 'ESCO y O*NET', usan: [0] },
  { dato: 'Salarios', origen: 'INE', usan: [0] },
];

/** Lo cargado en diciembre de 2026: se muestra si la API no responde */
const RESUMEN = { ofertas: 5958, formaciones: 7544, competencias: 13479, ocupaciones: 2938 };

/** Fuentes y módulos que se resaltan a la vez */
interface Foco {
  fuentes: number[];
  modulos: number[];
}

/** Línea entre una fuente y el gemelo, o entre el gemelo y un módulo (curva de Bézier) */
interface Hilo {
  entra: boolean;
  i: number;
  /** Intensidad: baja cuando se resalta otra línea */
  alfa: number;
  puntos: number[];
}

const bezier = (p: number[], t: number, eje: 0 | 1) => {
  const u = 1 - t;
  return (
    u * u * u * p[eje] +
    3 * u * u * t * p[eje + 2] +
    3 * u * t * t * p[eje + 4] +
    t * t * t * p[eje + 6]
  );
};

/** De dónde salen los datos: las fuentes entran en el gemelo y salen hacia los módulos. */
@Component({
  selector: 'app-datos',
  imports: [Aparece, LucideAngularModule],
  templateUrl: './datos.html',
  styleUrls: ['./comun.css', './datos.css', './flujo.css'],
})
export class Datos {
  private readonly resumen = toSignal(
    inject(ApiService)
      .resumenMercado()
      .pipe(catchError(() => of(RESUMEN))),
    { initialValue: RESUMEN },
  );

  protected readonly fuentes = FUENTES;
  protected readonly modulos = [
    { nombre: 'Mi futuro', icono: Compass },
    { nombre: 'Empleo', icono: Briefcase },
    { nombre: 'Formación', icono: GraduationCap },
    { nombre: 'Entrenador', icono: Mic },
  ];
  /** Cada cifra, en el mismo orden que su fuente */
  protected readonly cifras = computed(() => {
    const r = this.resumen();
    return [
      {
        nombre: 'ofertas',
        detalle: ' de empleo',
        para: 'Para saber qué piden las empresas.',
        n: r.ofertas,
      },
      { nombre: 'formaciones', para: 'Para aprender lo que te falta.', n: r.formaciones },
      { nombre: 'competencias', para: 'Para poner nombre a lo que sabes.', n: r.competencias },
      { nombre: 'ocupaciones', para: 'Para encontrar caminos nuevos.', n: r.ocupaciones },
    ];
  });
  /** Las cifras suben desde cero al llegar a la sección */
  private readonly subida = signal(1);

  protected readonly visto = signal(false);
  protected readonly foco = signal<Foco | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly orbita = viewChild.required<ElementRef<HTMLCanvasElement>>('orbita');
  private readonly pulsos = viewChild.required<ElementRef<HTMLCanvasElement>>('pulsos');
  private readonly efectos = crearEfectos();
  private readonly conRaton =
    typeof matchMedia === 'function' && matchMedia('(hover: hover)').matches;
  private hilos: Hilo[] = [];

  constructor() {
    afterNextRender(() => {
      const { efectos } = this;
      const seccion = this.host.querySelector<HTMLElement>('.cif')!;
      this.encajarEnPantalla(seccion);
      efectos.escuchar(window, 'resize', () => this.encajarEnPantalla(seccion));
      void document.fonts?.ready.then(() => this.encajarEnPantalla(seccion));

      const orbita = this.orbita().nativeElement.getContext('2d');
      if (orbita) this.girarBurbujas(this.orbita().nativeElement, orbita);
      const pulsos = this.pulsos().nativeElement.getContext('2d');
      if (pulsos) this.moverPulsos(seccion, this.pulsos().nativeElement, pulsos);

      efectos.alVer(seccion, 0.45, () => {
        this.visto.set(true);
        if (efectos.quieto) return;
        this.subida.set(0);
        efectos.animar(1500, (q) => this.subida.set(1 - Math.pow(1 - q, 4)), 1400);
      });
    });
  }

  /** Miles con punto también en las cifras de cuatro dígitos */
  protected cifra(n: number): string {
    return `${Math.round(n * this.subida())}`.replace(/\B(?=(\d{3})+$)/g, '.');
  }

  protected deFuente(i: number): Foco {
    return { fuentes: [i], modulos: FUENTES[i].usan };
  }
  protected deModulo(i: number): Foco {
    return { fuentes: FUENTES.flatMap((f, j) => (f.usan.includes(i) ? [j] : [])), modulos: [i] };
  }

  /** Con ratón se resalta al pasar por encima; con el dedo, al tocar. */
  protected entrar(e: PointerEvent, foco: Foco): void {
    if (e.pointerType === 'mouse') this.foco.set(foco);
  }
  protected salir(e: PointerEvent): void {
    if (e.pointerType === 'mouse') this.foco.set(null);
  }
  protected enfocar(e: FocusEvent, foco: Foco): void {
    if ((e.target as HTMLElement).matches(':focus-visible')) this.foco.set(foco);
  }
  protected tocar(foco: Foco): void {
    if (this.conRaton) return;
    const actual = this.foco();
    const igual = JSON.stringify(actual) === JSON.stringify(foco);
    this.foco.set(igual ? null : foco);
  }

  /**
   * En el ordenador, la sección ocupa una pantalla exacta, con el mismo aire arriba (hasta las
   * letras del título) y abajo. Si no cabe, el contenido se reduce un poco.
   */
  private encajarEnPantalla(seccion: HTMLElement): void {
    const cont = seccion.querySelector<HTMLElement>('.cont')!;
    const hijos = [...cont.children] as HTMLElement[];
    hijos.forEach((h) => (h.style.zoom = ''));
    if (innerWidth <= 900) {
      seccion.style.minHeight = seccion.style.height = '';
      cont.style.paddingTop = cont.style.paddingBottom = '';
      return;
    }
    const pantalla = document.documentElement.clientHeight;
    const margen = limitar(pantalla * 0.07, 28, 80);
    // Espacio entre el borde de la caja del título y el alto de sus mayúsculas
    const titulo = getComputedStyle(cont.querySelector('h2')!);
    const letra = parseFloat(titulo.fontSize);
    const linea = parseFloat(titulo.lineHeight) || letra;
    const arriba = Math.max(0, ALTO_CABECERA + margen - Math.max(0, (linea - letra * 0.727) / 2));

    seccion.style.minHeight = seccion.style.height = `${pantalla}px`;
    cont.style.paddingTop = `${arriba}px`;
    cont.style.paddingBottom = `${margen}px`;

    const natural = hijos.reduce((total, h) => {
      const k = getComputedStyle(h);
      const margenes = parseFloat(k.marginTop) + parseFloat(k.marginBottom);
      return total + h.getBoundingClientRect().height + margenes;
    }, 0);
    const libre = pantalla - arriba - margen;
    if (natural <= libre + 2) return;
    const escala = libre / natural;
    if (escala < 0.8) seccion.style.height = 'auto';
    hijos.forEach((h) => (h.style.zoom = `${Math.max(0.8, escala)}`));
  }

  /** Dos burbujas de puntos que giran en el lateral y se difuminan hacia el centro. */
  private girarBurbujas(lienzo: HTMLCanvasElement, x: CanvasRenderingContext2D): void {
    const visible = this.efectos.viendo(lienzo, 0.05);
    this.efectos.cadaFotograma((ahora) => {
      if (!visible()) return;
      x.globalCompositeOperation = 'source-over';
      const { ancho, alto } = prepararLienzo(lienzo, x);
      const estrecho = ancho < 760;
      const r = estrecho ? ancho * 0.62 : Math.min(ancho * 0.3, alto * 0.62);
      const cx = ancho * (estrecho ? 0.98 : 0.93);
      const cy = alto * (estrecho ? 0.16 : 0.28);
      const t = this.efectos.quieto ? 0 : ahora / 1000;
      x.fillStyle = 'rgba(165,158,255,.7)';
      x.beginPath();
      for (const lado of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const n = 34 + i * 9;
          const q = r * (0.28 + i * 0.09);
          for (let j = 0; j < n; j++) {
            const a = (j / n) * 6.283 - t * (0.1 - i * 0.008) * lado;
            const px = cx + lado * r * 0.5 + Math.cos(a) * q;
            const py = cy + Math.sin(a) * q;
            x.moveTo(px + 1.3, py);
            x.arc(px, py, 1.3, 0, 6.283);
          }
        }
      }
      x.fill();
      x.globalCompositeOperation = 'destination-in';
      const g = x.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * (estrecho ? 1.5 : 1.7));
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(0.6, 'rgba(0,0,0,.8)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, ancho, alto);
    });
  }

  /** Pulsos de luz que van de cada fuente al gemelo y de ahí a los módulos. */
  private moverPulsos(
    seccion: HTMLElement,
    lienzo: HTMLCanvasElement,
    x: CanvasRenderingContext2D,
  ): void {
    const { efectos } = this;
    const flujo = lienzo.parentElement!;
    const visible = efectos.viendo(flujo);
    efectos.alCambiarTamano(flujo, () => (this.hilos = this.trazar(flujo)));
    let inicio = 0;
    efectos.alVer(seccion, 0.45, () => (inicio = performance.now()));

    let reloj = 0;
    let antes = 0;
    efectos.cadaFotograma((ahora) => {
      const dt = Math.min(50, ahora - antes);
      antes = ahora;
      if (!visible() || !inicio) return;
      reloj += dt;
      const s = efectos.quieto ? 9 : (ahora - inicio) / 1000;
      const foco = this.foco();
      prepararLienzo(lienzo, x);
      x.lineCap = 'round';
      for (const h of this.hilos) {
        const activo = !foco || (h.entra ? foco.fuentes : foco.modulos).includes(h.i);
        h.alfa += ((activo ? 1 : 0.16) - h.alfa) * 0.09;
        // La línea se dibuja al entrar
        const espera = h.entra ? 0.45 + h.i * 0.07 : 1.05 + h.i * 0.09;
        const v = suavizar(limitar((s - espera) / 0.95));
        if (v <= 0) continue;
        x.globalAlpha = h.alfa * 0.9;
        x.strokeStyle = '#574cc9';
        x.lineWidth = 1.5;
        x.beginPath();
        for (let j = 0; j <= 36; j++) {
          const q = (j / 36) * v;
          x.lineTo(bezier(h.puntos, q, 0), bezier(h.puntos, q, 1));
        }
        x.stroke();
        // Dos pulsos con estela por línea, repartidos para que lleguen a ritmo constante
        const nace = limitar((s - (h.entra ? 1.3 : 2)) / 0.9);
        if (efectos.quieto || !nace) continue;
        x.fillStyle = h.entra ? '#c9c4ff' : '#fff';
        for (let n = 0; n < 2; n++) {
          const turno = n / 2 + h.i / (h.entra ? 10 : 8) + (h.entra ? 0 : 0.25);
          const cabeza = ((reloj / 5200 + turno) % 1) * 1.16;
          for (let j = 0; j < 16; j++) {
            const q = cabeza - j * 0.0095;
            if (q < 0 || q > 1) continue;
            const z = 1 - j / 16;
            const borde = Math.min(1, q / 0.1, (1 - q) / 0.1);
            x.globalAlpha = h.alfa * nace * borde * z * z * 0.95;
            x.beginPath();
            x.arc(bezier(h.puntos, q, 0), bezier(h.puntos, q, 1), 0.7 + 2 * z, 0, 6.283);
            x.fill();
          }
        }
      }
      x.globalAlpha = 1;
    });
  }

  private trazar(flujo: HTMLElement): Hilo[] {
    const caja = flujo.getBoundingClientRect();
    const centro = flujo.querySelector('.nucleo')!.getBoundingClientRect();
    const nx = centro.left + centro.width / 2 - caja.left;
    const ny = centro.top + centro.height / 2 - caja.top;
    const vertical = innerWidth <= 900;

    const hilo = (li: Element, entra: boolean, i: number, total: number): Hilo => {
      // Se mide el <li>, que no se mueve al aparecer
      const q = li.getBoundingClientRect();
      let puntos: number[];
      if (vertical) {
        const x = q.left + q.width / 2 - caja.left;
        const y = (entra ? q.bottom : q.top) - caja.top;
        const m = (y + ny) / 2;
        const ox = nx + (x - nx) * 0.22;
        puntos = entra ? [x, y, x, m, ox, m, ox, ny] : [ox, ny, ox, m, x, m, x, y];
      } else {
        const x = (entra ? q.right : q.left) - caja.left;
        const y = q.top + q.height / 2 - caja.top;
        const m = (x + nx) / 2;
        const oy = ny + ((i - (total - 1) / 2) / total) * centro.height * 0.5;
        puntos = entra ? [x, y, m, y, m, oy, nx, oy] : [nx, oy, m, oy, m, y, x, y];
      }
      return { entra, i, alfa: 1, puntos };
    };
    const lado = (clase: string, entra: boolean) =>
      [...flujo.querySelectorAll(`.${clase} li`)].map((li, i, todos) =>
        hilo(li, entra, i, todos.length),
      );
    return [...lado('entra', true), ...lado('sale', false)];
  }
}
