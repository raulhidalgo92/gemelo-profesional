// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, ElementRef, afterNextRender, inject, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ArrowRight, LucideAngularModule } from 'lucide-angular';

import { crearEfectos, limitar, mezclar, prepararLienzo, suavizar } from '../../nucleo/ui/efectos';

const COLORES = ['#5b4ff5', '#9b93ff', '#2c2199', '#8fd6f7', '#eeb4f3', '#c9c9d6'];
/** Altura de las tres ramas del último paso, en radios */
const RAMAS = [-0.82, 0, 0.82];

type Par = [number, number];

/** Un punto del dibujo y el sitio que ocupa en cada paso. */
interface Punto {
  /** Desvío por el ratón y su velocidad */
  ox: number;
  oy: number;
  vx: number;
  vy: number;
  /** Valores al azar, fijos para cada punto */
  avance: number;
  turno: number;
  angulo: number;
  inicioX: number;
  inicioY: number;
  /** Paso 0 · los dos círculos de la marca */
  marca: Par;
  colorMarca: number;
  /** Paso 1 · la hoja del currículum */
  hoja: Par;
  colorHoja: number;
  /** Paso 2 · lo declarado (izquierda) y lo demostrado */
  izquierda: boolean;
  disco: Par;
  /** Paso 3 · la rama por la que viaja */
  rama: number;
  grosor: number;
}

/** Números «al azar» siempre iguales: el dibujo no cambia de una visita a otra. */
function generador(semilla: number): () => number {
  let s = semilla;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Reparte n puntos por igual en un círculo de radio 1. */
function enDisco(i: number, n: number): Par {
  const r = Math.sqrt((i + 0.5) / n);
  const a = i * 2.399963;
  return [r * Math.cos(a), r * Math.sin(a)];
}

/**
 * Apertura de la portada: el lienzo se queda quieto y, al bajar, los mismos puntos forman el
 * gemelo, el currículum, lo declarado y demostrado, y los caminos posibles.
 */
@Component({
  selector: 'app-historia',
  imports: [RouterLink, LucideAngularModule],
  template: `
    <section class="historia">
      <div class="escena">
        <canvas #lienzo aria-hidden="true"></canvas>
        <div class="pasos">
          <div class="paso ini">
            <h1 aria-label="Tú pones el destino. Tu gemelo, el camino.">
              <span class="l"><span>Tú pones el destino.</span></span>
              <span class="l"><span class="acento">Tu gemelo, el camino.</span></span>
            </h1>
            <p class="sub">
              Descubre a dónde puedes llegar con lo que ya sabes, y qué te falta para conseguirlo.
            </p>
            <div class="bts">
              <a class="bt p" routerLink="/registro"
                >Crear mi gemelo <lucide-icon [img]="ArrowRight" [size]="18"
              /></a>
              <a class="bt s" href="/#modulos" (click)="comoFunciona.emit($event)">Cómo funciona</a>
            </div>
          </div>
          <div class="paso">
            <h2>Empieza<br />con tu currículum.</h2>
            <p class="sub">
              Tu gemelo lee tus puestos, tus estudios y las competencias que hay detrás.
            </p>
          </div>
          <div class="paso">
            <h2>Una cosa es decirlo.<br />Otra, demostrarlo.</h2>
            <p class="sub">
              Practica entrevistas: lo que declaras y lo que demuestras se van juntando.
            </p>
          </div>
          <div class="paso">
            <h2>Y ahora, mira<br />hasta dónde llegas.</h2>
            <p class="sub">Crece en lo tuyo, ve a por tu destino o empieza algo nuevo.</p>
          </div>
        </div>
        <div class="rot">Lo que declaras<small>Tu currículum</small></div>
        <div class="rot">Lo que demuestras<small>Tus entrevistas</small></div>
        <div class="rot">Tesorero de banco<small>Crecer en lo tuyo</small></div>
        <div class="rot">Analista contable<small>Tu destino</small></div>
        <div class="rot">Científico de datos<small>Algo nuevo</small></div>
        <div class="rot">Hoy</div>
        <div class="baja" aria-hidden="true"></div>
      </div>
    </section>
  `,
  styleUrls: ['./comun.css', './historia.css'],
})
export class Historia {
  readonly comoFunciona = output<MouseEvent>();
  protected readonly ArrowRight = ArrowRight;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly efectos = crearEfectos();

  private pasos: HTMLElement[] = [];
  private rotulos: HTMLElement[] = [];
  private puntos: Punto[] = [];
  private x!: CanvasRenderingContext2D;

  /** Tamaño del lienzo, centro del dibujo, radio y final de los caminos */
  private ancho = 0;
  private alto = 0;
  private cx = 0;
  private cy = 0;
  private radio = 0;
  private fin = 0;
  private movil = false;

  /** Paso en el que está la página (0 a 3) y el que se dibuja, que lo sigue con suavidad */
  private meta = 0;
  private paso = 0;
  private inicio = 0;
  private readonly raton = { x: -999, y: -999 };

  constructor() {
    afterNextRender(() => {
      const x = this.lienzo().nativeElement.getContext('2d');
      if (x) this.arrancar(x);
    });
  }

  private arrancar(x: CanvasRenderingContext2D): void {
    this.x = x;
    this.pasos = [...this.host.querySelectorAll<HTMLElement>('.paso')];
    this.rotulos = [...this.host.querySelectorAll<HTMLElement>('.rot')];
    const seccion = this.host.querySelector<HTMLElement>('.historia')!;
    const escena = this.host.querySelector<HTMLElement>('.escena')!;
    const baja = this.host.querySelector<HTMLElement>('.baja')!;
    const { efectos, raton } = this;

    const avanzar = () => {
      const r = seccion.getBoundingClientRect();
      this.meta = limitar(-r.top / (r.height - innerHeight)) * 3;
    };
    efectos.escuchar(window, 'scroll', avanzar, { passive: true });
    let anchoAntes = innerWidth;
    efectos.escuchar(window, 'resize', () => {
      // En el móvil, la barra del navegador cambia el alto al bajar: ahí no se recoloca nada
      if (innerWidth !== anchoAntes || innerWidth > 900) {
        anchoAntes = innerWidth;
        this.medir();
      }
      avanzar();
    });
    efectos.escuchar<PointerEvent>(
      window,
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        raton.x = e.clientX;
        raton.y = e.clientY - escena.getBoundingClientRect().top;
      },
      { passive: true },
    );
    efectos.escuchar(document, 'pointerleave', () => (raton.x = -999));

    this.medir();
    avanzar();
    void document.fonts?.ready.then(() => this.medir());
    this.paso = this.meta;
    this.inicio = performance.now();
    const visible = efectos.viendo(seccion);
    efectos.cadaFotograma((ahora) => {
      if (!visible()) return;
      const { meta, paso } = this;
      this.paso = efectos.quieto ? Math.round(meta) : paso + (meta - paso) * 0.14;
      this.dibujar((ahora - this.inicio) / 1000);
      this.colocarTextos();
      baja.style.opacity = this.paso < 0.12 ? '1' : '0';
    });
  }

  /** Coloca el dibujo según la pantalla y calcula el sitio de cada punto en cada paso. */
  private medir(): void {
    const { ancho, alto } = prepararLienzo(this.lienzo().nativeElement, this.x);
    this.ancho = ancho;
    this.alto = alto;
    // Móvil en horizontal: como en el ordenador, con el dibujo a la derecha
    const apaisado = ancho <= 900 && ancho >= 560 && ancho > alto && alto < 560;
    const movil = (this.movil = ancho <= 900 && !apaisado);
    const radioMovil = Math.min(ancho * 0.29, alto * 0.19);
    // Móvil: lo que sobra se reparte encima del dibujo, entre el dibujo y el texto, y debajo
    const cabecera = 62;
    const libre = Math.max(0, alto - cabecera - radioMovil * 2 - this.pasos[0].offsetHeight);
    const arriba = cabecera + libre * 0.29;
    const separa = libre * 0.27;
    this.pasos.forEach((e, i) => {
      e.style.bottom = movil ? 'auto' : '';
      // El resto de pasos deja sitio a los rótulos que van debajo del dibujo
      const hueco = i ? Math.max(separa, 64) : separa;
      e.style.top = movil ? `${arriba + radioMovil * 2 + hueco}px` : '';
    });

    // La frase siguiente sube al hueco que deja el último texto, a 72 px de él (28 son suyos)
    const ultimo = this.pasos[3];
    const fin = arriba + radioMovil * 2 + Math.max(separa, 64) + ultimo.offsetHeight;
    this.host.style.marginBottom = movil ? `${-Math.max(0, alto - fin - 44)}px` : '';

    const util = Math.min(ancho, 1240);
    if (movil) {
      this.radio = radioMovil;
      this.cx = ancho / 2;
      this.cy = arriba + radioMovil;
      this.fin = radioMovil * 0.42;
    } else {
      const r = Math.min(util * (apaisado ? 0.13 : 0.15), alto * 0.27);
      this.radio = r;
      this.cx = apaisado ? ancho * 0.745 : (ancho - util) / 2 + util * 0.765;
      this.cy = alto * (apaisado ? 0.56 : 0.52);
      const hueco = ancho - this.cx - (apaisado ? 142 : 160);
      this.fin = Math.max(r * 0.25, Math.min(r * 0.72, hueco));
    }
    this.repartir(movil ? 1000 : 1900);
  }

  private repartir(total: number): void {
    const R = this.radio;
    const azar = generador(77);
    const anteriores = this.puntos;

    // La hoja: foto, borde y líneas de texto; cada línea recibe puntos según su tamaño
    const w = R * 1.55;
    const h = R * 2.15;
    const filas: { y: number; x: number; largo: number; grosor: number; color: number }[] = [];
    const fila = (y: number, x: number, largo: number, grosor: number, color: number) =>
      filas.push({ y, x, largo, grosor, color });
    fila(-0.8, -0.3, 0.95, 3, 2);
    fila(-0.67, -0.3, 0.6, 1.6, 1);
    for (const y of [-0.42, 0.06, 0.5]) {
      fila(y, -0.8, 0.5, 2.4, 0);
      fila(y + 0.115, -0.8, 1.55, 1.2, 5);
      fila(y + 0.2, -0.8, 1.4, 1.2, 5);
      fila(y + 0.285, -0.8, 1.05, 1.2, 5);
    }
    const pesos = filas.map((f) => f.largo * (f.grosor + 0.4));
    const pesoTotal = pesos.reduce((a, b) => a + b, 0);
    const enFoto = Math.floor(total * 0.1);
    const enBorde = Math.floor(total * 0.2);

    const enHoja = (i: number, turno: number): { hoja: Par; colorHoja: number } => {
      if (i < enFoto) {
        const [a, b] = enDisco(i, enFoto);
        return { hoja: [-w * 0.335 + a * R * 0.19, -h * 0.375 + b * R * 0.19], colorHoja: 0 };
      }
      if (i < enFoto + enBorde) {
        const t = ((i - enFoto) / enBorde) * 2 * (w + h);
        let hoja: Par;
        if (t < w) hoja = [t - w / 2, -h / 2];
        else if (t < w + h) hoja = [w / 2, t - w - h / 2];
        else if (t < 2 * w + h) hoja = [w / 2 - (t - w - h), h / 2];
        else hoja = [-w / 2, h / 2 - (t - 2 * w - h)];
        return { hoja, colorHoja: 1 };
      }
      let z = ((i - enFoto - enBorde) / (total - enFoto - enBorde)) * pesoTotal;
      let j = 0;
      while (j < filas.length - 1 && z > pesos[j]) z -= pesos[j++];
      const f = filas[j];
      return {
        hoja: [
          ((f.x + limitar(z / pesos[j]) * f.largo) * w) / 2,
          (f.y * h) / 2 + (turno - 0.5) * f.grosor * (this.movil ? 2.1 : 3.1),
        ],
        colorHoja: f.color,
      };
    };

    this.puntos = Array.from({ length: total }, (_, i) => {
      const avance = azar();
      const turno = azar();
      const angulo = azar() * 6.28;
      const inicioX = azar();
      const inicioY = azar();
      const izquierda = i % 2 === 0;
      const disco = enDisco(Math.floor(i / 2), total / 2);
      const x = disco[0] + (izquierda ? -0.5 : 0.5);
      const comun = Math.hypot(x + (izquierda ? -0.5 : 0.5), disco[1]) < 1;
      const antes = anteriores.length === total ? anteriores[i] : null;
      return {
        ox: antes?.ox ?? 0,
        oy: antes?.oy ?? 0,
        vx: antes?.vx ?? 0,
        vy: antes?.vy ?? 0,
        avance,
        turno,
        angulo,
        inicioX,
        inicioY,
        marca: [x * R, disco[1] * R],
        colorMarca: comun ? 2 : izquierda ? 0 : 1,
        ...enHoja(i, turno),
        izquierda,
        disco,
        rama: i % 3,
        grosor: (inicioY - 0.5 + (angulo / 6.28 - 0.5) * 0.6) * R * 0.125,
      };
    });
  }

  /** Sitio en los caminos: primero el tronco hasta «Hoy» y después su rama. */
  private enCamino(q: Punto, t: number): Par {
    const R = this.radio;
    if (t < 0.3) return [mezclar(-R * 1.62, -R * 0.72, t / 0.3), q.grosor * 0.75];
    const u = (t - 0.3) / 0.7;
    return [mezclar(-R * 0.72, this.fin, u), RAMAS[q.rama] * R * suavizar(u) + q.grosor];
  }

  private get separacion(): number {
    return mezclar(1.16, 0.62, suavizar(limitar((this.paso - 1.88) / 0.42)));
  }
  private get escalaDiscos(): number {
    return this.movil ? 0.74 : 0.7;
  }

  private dibujar(t: number): void {
    const { x, radio: R, raton, paso, separacion, escalaDiscos } = this;
    const { quieto } = this.efectos;
    const entrada = quieto ? 1 : limitar(t / 1.9);
    // Cada forma se queda quieta un rato y cambia entre medias
    const k = Math.min(2, Math.floor(paso));
    const cambio = limitar((paso - k - 0.2) / 0.6);
    const giro = quieto ? 0 : Math.sin(t * 0.45) * 0.045;
    const cos = Math.cos(giro);
    const sen = Math.sin(giro);

    const sitio = (q: Punto, i: number): Par => {
      if (i === 0) {
        const b = 1 + (quieto ? 0 : Math.sin(t * 1.1 + q.angulo) * 0.012);
        const [a, c] = [q.marca[0] * b, q.marca[1] * b];
        return [a * cos - c * sen, a * sen + c * cos];
      }
      if (i === 1) return q.hoja;
      if (i === 2) {
        const s = q.izquierda ? -separacion : separacion;
        return [(q.disco[0] + s) * R * escalaDiscos, q.disco[1] * R * escalaDiscos];
      }
      return this.enCamino(q, (q.avance + (quieto ? 0 : t * 0.055)) % 1);
    };
    const color = (q: Punto, i: number): number => {
      if (i === 0) return q.colorMarca;
      if (i === 1) return q.colorHoja;
      if (i === 3) return [3, 0, 4][q.rama];
      const s = q.izquierda ? -separacion : separacion;
      return Math.hypot(q.disco[0] + s * 2, q.disco[1]) < 1 ? 2 : q.izquierda ? 0 : 1;
    };

    // Los puntos se agrupan por color: un solo trazo por color en cada fotograma
    const lotes: number[][] = COLORES.map(() => []);
    for (const q of this.puntos) {
      const a = sitio(q, k);
      const b = sitio(q, k + 1);
      const e = suavizar(limitar(cambio * 1.5 - q.turno * 0.5));
      const arco = Math.sin(e * Math.PI) * R * 0.34;
      let px = mezclar(a[0], b[0], e) + Math.cos(q.angulo) * arco + this.cx;
      let py = mezclar(a[1], b[1], e) + Math.sin(q.angulo) * arco + this.cy;
      if (entrada < 1) {
        const z = 1 - Math.pow(1 - limitar(entrada * 1.5 - q.turno * 0.5), 4);
        px = mezclar(q.inicioX * this.ancho, px, z);
        py = mezclar(q.inicioY * this.alto, py, z);
      }
      if (!quieto) {
        // El ratón aparta los puntos y un muelle los devuelve
        const mx = px + q.ox - raton.x;
        const my = py + q.oy - raton.y;
        const m = Math.hypot(mx, my);
        if (m < 95 && m > 0) {
          const g = (1 - m / 95) * 2.6;
          q.vx += (mx / m) * g;
          q.vy += (my / m) * g;
        }
        q.vx = (q.vx - q.ox * 0.055) * 0.86;
        q.vy = (q.vy - q.oy * 0.055) * 0.86;
        q.ox += q.vx;
        q.oy += q.vy;
      }
      const tamano = (this.movil ? 1.45 : 2) * (0.7 + q.turno * 0.75);
      lotes[color(q, e < 0.5 ? k : k + 1)].push(px + q.ox, py + q.oy, tamano);
    }

    x.clearRect(0, 0, this.ancho, this.alto);
    lotes.forEach((l, c) => {
      x.fillStyle = COLORES[c];
      x.beginPath();
      for (let i = 0; i < l.length; i += 3) {
        x.moveTo(l[i] + l[i + 2], l[i + 1]);
        x.arc(l[i], l[i + 1], l[i + 2], 0, 6.283);
      }
      x.fill();
    });
  }

  private colocarTextos(): void {
    const { paso: p, movil, radio: R, fin } = this;
    this.pasos.forEach((el, i) => {
      const d = p - i;
      const o = Math.min(
        i ? limitar((d + 0.5) / 0.2) : 1,
        i < 3 ? 1 - limitar((d - 0.32) / 0.18) : 1,
      );
      el.style.opacity = `${o}`;
      el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
      const y = (-d * (movil ? 26 : 70)).toFixed(1);
      el.style.transform = `translateY(calc(${movil ? 0 : -50}% + ${y}px))`;
    });

    const poner = (i: number, x: number, y: number, o: number, ancla: string) => {
      const e = this.rotulos[i].style;
      e.opacity = `${o}`;
      e.transform = `translate(${(this.cx + x).toFixed(1)}px,${(this.cy + y).toFixed(1)}px) translate(${ancla})`;
    };
    const discos = Math.min(limitar((p - 1.8) / 0.15), 1 - limitar((p - 2.22) / 0.14));
    const caminos = limitar((p - 2.82) / 0.14);
    const lejos = this.separacion * R * this.escalaDiscos + R * 0.12;
    const debajo = R * this.escalaDiscos + 20;
    poner(0, -lejos, debajo, discos, '-50%,0');
    poner(1, lejos, debajo, discos, '-50%,0');
    RAMAS.forEach((y, i) =>
      poner(2 + i, movil ? R * 0.5 : fin + R * 0.08, y * R, caminos, '0,-50%'),
    );
    poner(5, -R * 0.72, -R * 0.2, caminos, '-50%,-100%');
  }
}
