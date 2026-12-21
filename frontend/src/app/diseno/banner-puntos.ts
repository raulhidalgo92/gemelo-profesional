// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { crearEfectos, limitar, mezclar, prepararLienzo, suavizar } from '../nucleo/ui/efectos';
import { Logo } from '../nucleo/ui/logo';

type Par = [number, number];
/** Sitio de un punto respecto al centro del dibujo y color que le toca */
type Sitio = [number, number, number];

/** Las tres figuras de la portada, con su frase y el fondo de la tarjeta */
const FIGURAS = [
  { fondo: '#d9d4ff', frase: ['Tú pones el destino.', 'Tu gemelo, el camino.'] },
  { fondo: '#bfe7fa', frase: ['Empieza', 'con tu currículum.'] },
  { fondo: '#f6d0f8', frase: ['Y ahora, mira', 'hasta dónde llegas.'] },
];
const COLORES = ['#5b4ff5', '#ffffff', '#2c2199'];
const PUNTOS = 1900;
/** Lo que se queda cada figura y lo que tarda en pasar a la siguiente */
const DURA = 7600;
const CAMBIO = 1.5;
const VUELTA = Math.PI * 2;

/** Líneas del currículum: altura, inicio, largo, grosor y color */
const LINEAS: [number, number, number, number, number][] = [
  [-0.8, -0.3, 0.95, 3, 2],
  [-0.67, -0.3, 0.6, 1.6, 0],
  ...[-0.42, 0.06, 0.5].flatMap((y): [number, number, number, number, number][] => [
    [y, -0.8, 0.5, 2.6, 0],
    [y + 0.115, -0.8, 1.55, 1.3, 1],
    [y + 0.2, -0.8, 1.4, 1.3, 1],
    [y + 0.285, -0.8, 1.05, 1.3, 1],
  ]),
];
const PESOS = LINEAS.map(([, , largo, grosor]) => largo * (grosor + 0.4));
const PESO_TOTAL = PESOS.reduce((a, b) => a + b, 0);

interface Punto {
  /** Valores al azar, fijos para cada punto */
  a: number;
  b: number;
  c: number;
  grosor: number;
  /** Desvío por el ratón y su velocidad */
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  /** Dónde está y de dónde salió en el último cambio de figura */
  x: number;
  y: number;
  color: number;
  desdeX: number;
  desdeY: number;
  desdeColor: number;
}

function crearPuntos(): Punto[] {
  // Números «al azar» siempre iguales: el dibujo no cambia de una visita a otra
  let s = 77;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: PUNTOS }, () => ({
    a: azar(),
    b: azar(),
    c: azar(),
    grosor: (azar() + azar() + azar()) / 1.5 - 1,
    ...{ ox: 0, oy: 0, vx: 0, vy: 0, x: 0, y: 0, color: 0, desdeX: 0, desdeY: 0, desdeColor: 0 },
  }));
}

/** Reparte n puntos por igual en un círculo de radio 1. */
function enDisco(i: number, n: number): Par {
  const r = Math.sqrt((i + 0.5) / n);
  const a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/** Los dos círculos de la marca: giran despacio en sentidos contrarios. */
function enGemelo(i: number, R: number, t: number): Sitio {
  const lado = i % 2 ? 1 : -1;
  const [a, b] = enDisco(i >> 1, PUNTOS / 2);
  const giro = t * 0.03 * lado;
  const x = a * Math.cos(giro) - b * Math.sin(giro) + lado * (0.56 + Math.sin(t * 0.6) * 0.015);
  const y = a * Math.sin(giro) + b * Math.cos(giro);
  const comun = Math.hypot(x + lado * 0.56, y) < 1;
  return [x * R * 0.88, y * R * 0.88, comun ? 2 : lado < 0 ? 0 : 1];
}

/** El currículum: foto, borde y líneas de texto. */
function enHoja(p: Punto, i: number, R: number): Sitio {
  const w = R * 1.6;
  const h = R * 2.2;
  const foto = Math.floor(PUNTOS * 0.1);
  const borde = Math.floor(PUNTOS * 0.2);
  if (i < foto) {
    const [a, b] = enDisco(i, foto);
    return [-w * 0.335 + a * R * 0.19, -h * 0.375 + b * R * 0.19, 0];
  }
  if (i < foto + borde) {
    const t = ((i - foto) / borde) * 2 * (w + h);
    if (t < w) return [t - w / 2, -h / 2, 0];
    if (t < w + h) return [w / 2, t - w - h / 2, 0];
    if (t < 2 * w + h) return [w / 2 - (t - w - h), h / 2, 0];
    return [-w / 2, h / 2 - (t - 2 * w - h), 0];
  }
  let z = ((i - foto - borde) / (PUNTOS - foto - borde)) * PESO_TOTAL;
  let j = 0;
  while (j < LINEAS.length - 1 && z > PESOS[j]) z -= PESOS[j++];
  const [y, x, largo, grosor, color] = LINEAS[j];
  return [
    ((x + limitar(z / PESOS[j]) * largo) * w) / 2,
    (y * h) / 2 + (p.c - 0.5) * grosor * R * 0.017,
    color,
  ];
}

/** Tres caminos que salen de hoy y llegan al borde de la tarjeta. */
function enCaminos(p: Punto, i: number, R: number, ancho: number, t: number): Sitio {
  const avance = (p.a + t * 0.045) % 1;
  const hoy = -ancho * 0.2;
  const y = p.grosor * R * 0.16;
  if (avance < 0.3) return [mezclar(-ancho / 2 - 16, hoy, avance / 0.3), y, 2];
  const u = (avance - 0.3) / 0.7;
  const rama = i % 3;
  return [
    mezclar(hoy, ancho / 2 + 16, u),
    (rama - 1) * R * 0.9 * suavizar(limitar(u * 1.25)) + y,
    [0, 2, 1][rama],
  ];
}

/**
 * Tarjeta de las pantallas de acceso y de bienvenida: los mismos puntos forman el gemelo, el
 * currículum y los caminos, como en la portada. Solo se ve en el ordenador.
 */
@Component({
  selector: 'app-banner-puntos',
  imports: [Logo, RouterLink],
  template: `
    <div class="tarjeta-puntos" [style.background]="figuras[visible()].fondo">
      <canvas #lienzo aria-hidden="true"></canvas>
      <!-- En la bienvenida no es un enlace: salir haría perder el paso -->
      @if (figura() === null) {
        <a class="marca" routerLink="/" aria-label="Gemelo profesional: ir a la portada"
          ><app-logo
        /></a>
      } @else {
        <app-logo class="marca" />
      }
      @for (f of figuras; track $index) {
        <p [class.si]="visible() === $index" [attr.aria-hidden]="visible() !== $index || null">
          {{ f.frase[0] }}<br />{{ f.frase[1] }}
        </p>
      }
    </div>
  `,
  styles: `
    :host {
      position: sticky;
      top: 0;
      display: none;
      height: 100dvh;
      padding: 14px 0 14px 14px;
      font-family: 'Inter Portada', 'Inter Variable', system-ui, sans-serif;
      font-feature-settings: normal;
    }
    @media (width >= 64rem) {
      :host {
        display: block;
      }
    }
    .tarjeta-puntos {
      position: relative;
      height: 100%;
      border-radius: 32px;
      overflow: hidden;
      transition: background 1.1s;
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
    }
    .marca {
      position: absolute;
      left: 34px;
      top: 30px;
      display: flex;
      border-radius: 8px;
      --color-tinta-tenue: #55556a;
    }
    .marca:focus-visible {
      outline: 3px solid rgb(91 79 245 / 45%);
      outline-offset: 4px;
    }
    p {
      position: absolute;
      left: 34px;
      top: calc(60px + clamp(28px, 7.4vh, 72px));
      font-size: min(3.26vw, 6.7vh);
      font-weight: 680;
      line-height: 1.02;
      letter-spacing: -0.042em;
      white-space: nowrap;
      opacity: 0;
      transform: translateY(14px);
      transition:
        opacity 0.45s,
        transform 0.7s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .si {
      opacity: 1;
      transform: none;
      transition-delay: 0.45s;
    }
    @media (prefers-reduced-motion: reduce) {
      .tarjeta-puntos,
      p {
        transition: none;
      }
    }
  `,
})
export class BannerPuntos {
  /** Figura fija (0 gemelo, 1 currículum, 2 caminos). Sin ella, van pasando solas. */
  readonly figura = input<number | null>(null);

  protected readonly figuras = FIGURAS;
  private readonly turno = signal(0);
  protected readonly visible = computed(() => this.figura() ?? this.turno());

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly efectos = crearEfectos();
  private readonly puntos = crearPuntos();
  private readonly raton = { x: -999, y: -999 };

  /** Figura dibujada y momento (en segundos) en que empezó a formarse; -1: aún ninguna */
  private dibujada = -1;
  private desde = 0;
  private entrando = true;

  constructor() {
    afterNextRender(() => {
      const lienzo = this.lienzo().nativeElement;
      const x = lienzo.getContext('2d');
      if (x) this.animar(lienzo, x);
    });
  }

  private animar(lienzo: HTMLCanvasElement, x: CanvasRenderingContext2D): void {
    const { efectos, raton } = this;
    efectos.escuchar<PointerEvent>(
      window,
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        const caja = this.host.firstElementChild!.getBoundingClientRect();
        raton.x = e.clientX - caja.left;
        raton.y = e.clientY - caja.top;
      },
      { passive: true },
    );
    const visible = efectos.viendo(lienzo);
    let t = 0;
    let antes = performance.now();
    let espera = 0;
    // El primer dibujo no espera a la animación: la tarjeta no se ve vacía en equipos lentos
    if (lienzo.clientWidth) this.dibujar(lienzo, x, 0);
    efectos.cadaFotograma((ahora) => {
      const dt = limitar(ahora - antes, 0, 50);
      antes = ahora;
      // En el móvil la tarjeta está oculta: no se dibuja nada
      if (!visible()) return;
      if (!efectos.quieto) {
        t += dt / 1000;
        espera += dt;
        if (espera > DURA) {
          espera = 0;
          this.turno.update((n) => (n + 1) % FIGURAS.length);
        }
      }
      this.dibujar(lienzo, x, t);
    });
  }

  private sitio(p: Punto, i: number, figura: number, R: number, ancho: number, t: number): Sitio {
    if (figura === 0) return enGemelo(i, R, t);
    return figura === 1 ? enHoja(p, i, R) : enCaminos(p, i, R, ancho, t);
  }

  private dibujar(lienzo: HTMLCanvasElement, x: CanvasRenderingContext2D, t: number): void {
    const { ancho, alto } = prepararLienzo(lienzo, x);
    const { quieto } = this.efectos;
    const R = Math.min(ancho * 0.3, alto * 0.235);
    const cx = ancho / 2;
    const cy = alto * 0.635;
    const figura = this.visible();
    if (figura !== this.dibujada) {
      // Al llegar, los puntos salen de toda la tarjeta; después, de la figura anterior
      this.entrando = this.dibujada < 0;
      for (const p of this.puntos) {
        p.desdeX = this.entrando ? p.a * ancho - cx : p.x;
        p.desdeY = this.entrando ? p.b * alto - cy : p.y;
        p.desdeColor = p.color;
      }
      this.dibujada = figura;
      // Con una figura fija se llega con el dibujo ya hecho: viene de la pantalla anterior
      this.desde = this.entrando && this.figura() !== null ? t - CAMBIO : t;
    }
    const avance = quieto ? 1 : limitar((t - this.desde) / CAMBIO);
    const escala = Math.min(1.15, R / 190);

    const lotes: number[][] = COLORES.map(() => []);
    this.puntos.forEach((p, i) => {
      const [fx, fy, color] = this.sitio(p, i, figura, R, ancho, t);
      const e = suavizar(limitar(avance * 1.5 - p.c * 0.5));
      const arco = this.entrando ? 0 : Math.sin(e * Math.PI) * R * 0.34;
      p.x = mezclar(p.desdeX, fx, e) + Math.cos(p.b * VUELTA) * arco;
      p.y = mezclar(p.desdeY, fy, e) + Math.sin(p.b * VUELTA) * arco;
      p.color = e < 0.5 && !this.entrando ? p.desdeColor : color;
      if (!quieto) this.apartar(p, cx + p.x, cy + p.y);
      lotes[p.color].push(cx + p.x + p.ox, cy + p.y + p.oy, (1.4 + p.b * 1.3) * escala);
    });
    lotes.forEach((l, c) => {
      x.fillStyle = COLORES[c];
      x.beginPath();
      for (let i = 0; i < l.length; i += 3) {
        x.moveTo(l[i] + l[i + 2], l[i + 1]);
        x.arc(l[i], l[i + 1], l[i + 2], 0, VUELTA);
      }
      x.fill();
    });
  }

  /** El ratón aparta los puntos y un muelle los devuelve. */
  private apartar(p: Punto, x: number, y: number): void {
    const mx = x + p.ox - this.raton.x;
    const my = y + p.oy - this.raton.y;
    const m = Math.hypot(mx, my);
    if (m < 95 && m > 0) {
      const g = (1 - m / 95) * 2.6;
      p.vx += (mx / m) * g;
      p.vy += (my / m) * g;
    }
    p.vx = (p.vx - p.ox * 0.055) * 0.86;
    p.vy = (p.vy - p.oy * 0.055) * 0.86;
    p.ox += p.vx;
    p.oy += p.vy;
  }
}
