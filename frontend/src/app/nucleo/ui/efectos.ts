// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { DestroyRef, Directive, ElementRef, afterNextRender, inject, signal } from '@angular/core';

export const limitar = (v: number, min = 0, max = 1) => Math.max(min, Math.min(max, v));
export const mezclar = (a: number, b: number, t: number) => a + (b - a) * t;
export const suavizar = (t: number) => t * t * (3 - 2 * t);

/** Ajusta el lienzo a su tamaño en pantalla y a la densidad de píxeles, y lo deja en blanco. */
export function prepararLienzo(lienzo: HTMLCanvasElement, x: CanvasRenderingContext2D) {
  const d = Math.min(devicePixelRatio || 1, 2);
  const ancho = lienzo.clientWidth;
  const alto = lienzo.clientHeight;
  if (lienzo.width !== Math.round(ancho * d) || lienzo.height !== Math.round(alto * d)) {
    lienzo.width = Math.round(ancho * d);
    lienzo.height = Math.round(alto * d);
  }
  x.setTransform(d, 0, 0, d, 0, 0);
  x.clearRect(0, 0, ancho, alto);
  return { ancho, alto };
}

/**
 * Animaciones y escuchas de un componente. Todo lo que se pone en marcha aquí se detiene solo
 * al salir de la portada. Con «reducir movimiento» activado, `quieto` es verdadero.
 */
export class Efectos {
  readonly quieto =
    typeof matchMedia !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly control = new AbortController();
  private readonly observadores: { disconnect(): void }[] = [];

  escuchar<T extends Event>(
    objetivo: EventTarget,
    evento: string,
    fn: (e: T) => void,
    opciones: AddEventListenerOptions = {},
  ): void {
    objetivo.addEventListener(evento, fn as EventListener, {
      ...opciones,
      signal: this.control.signal,
    });
  }

  /** Ejecuta `fn` en cada fotograma hasta que devuelva `false`. */
  cadaFotograma(fn: (ahora: number) => boolean | void): void {
    const paso = (ahora: number) => {
      if (this.control.signal.aborted || fn(ahora) === false) return;
      requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }

  /** Avance de 0 a 1 durante `ms`; `fn` puede cortarlo devolviendo `false`. */
  animar(ms: number, fn: (avance: number) => boolean | void, retraso = 0): void {
    const inicio = performance.now() + retraso;
    this.cadaFotograma((ahora) => {
      const avance = limitar((ahora - inicio) / ms);
      return fn(avance) !== false && avance < 1;
    });
  }

  esperar(ms: number, fn: () => void): void {
    setTimeout(() => {
      if (!this.control.signal.aborted) fn();
    }, ms);
  }

  /** Avisa una sola vez, cuando se ve la parte indicada del elemento. */
  alVer(el: Element, parte: number, fn: () => void): void {
    const o = new IntersectionObserver(
      (entradas) => {
        if (!entradas.some((e) => e.isIntersecting)) return;
        o.disconnect();
        fn();
      },
      { threshold: parte },
    );
    o.observe(el);
    this.observadores.push(o);
  }

  /** Para no gastar batería con lo que no está en pantalla. */
  viendo(el: Element, parte = 0): () => boolean {
    let visto = false;
    const o = new IntersectionObserver((e) => (visto = e[e.length - 1].isIntersecting), {
      threshold: parte,
    });
    o.observe(el);
    this.observadores.push(o);
    return () => visto;
  }

  alCambiarTamano(el: Element, fn: () => void): void {
    const o = new ResizeObserver(fn);
    o.observe(el);
    this.observadores.push(o);
  }

  detener(): void {
    this.control.abort();
    this.observadores.forEach((o) => o.disconnect());
  }
}

/** Efectos ligados a la vida del componente que los crea. */
export function crearEfectos(): Efectos {
  const efectos = new Efectos();
  inject(DestroyRef).onDestroy(() => efectos.detener());
  return efectos;
}

/** Aparece con un desplazamiento suave al llegar a la pantalla (estilos en comun.css). */
@Directive({
  selector: '[appAparece]',
  host: { class: 'aparece', '[class.visto]': 'visto()' },
})
export class Aparece {
  protected readonly visto = signal(false);

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const efectos = crearEfectos();
    afterNextRender(() => efectos.alVer(el, 0.2, () => this.visto.set(true)));
  }
}
