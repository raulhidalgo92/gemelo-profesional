// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import {
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
} from '@angular/core';
import { Check, Copy, LucideAngularModule, ThumbsDown, ThumbsUp, Volume2 } from 'lucide-angular';

import { LectorEntrenador } from './lector';
import { MarcaEntrenador } from './marca';

/** Pausa tras cada palabra (ms): más larga tras un punto o una coma, como al leer en voz alta */
export function compas(palabras: string[]): number[] {
  let ms = 0;
  return palabras.map((p) => {
    const aqui = ms;
    ms += 30 + Math.min(p.length, 10) * 2 + (/[.?!:]$/.test(p) ? 190 : /[,;]$/.test(p) ? 80 : 0);
    return aqui;
  });
}

const QUIETO =
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Un mensaje del entrenador. Recién llegado, su texto aparece como tinta que se asienta,
 *  palabra a palabra, con el párrafo ya en su sitio (nada salta). Debajo: valorar y copiar. */
@Component({
  selector: 'app-mensaje-entrenador',
  imports: [LucideAngularModule, MarcaEntrenador],
  template: `
    <app-marca-entrenador class="av" />
    <div class="min-w-0">
      @if (animar() && !QUIETO) {
        <p>
          @for (p of palabras(); track $index) {
            <span class="w" [style.--d.ms]="tiempos()[$index]">{{ p }}</span
            >{{ ' ' }}
          }
        </p>
      } @else {
        <p>{{ texto() }}</p>
      }
      @if (acciones()) {
        <div class="acciones-msg">
          @if (votable()) {
            <button
              type="button"
              title="Buena pregunta"
              aria-label="Buena pregunta"
              [attr.aria-pressed]="voto() === 'si'"
              (click)="votar.emit(voto() === 'si' ? null : 'si')"
            >
              <lucide-icon [img]="iconos.ThumbsUp" [size]="16" />
            </button>
            <button
              type="button"
              title="Mala pregunta"
              aria-label="Mala pregunta"
              [attr.aria-pressed]="voto() === 'no'"
              (click)="votar.emit(voto() === 'no' ? null : 'no')"
            >
              <lucide-icon [img]="iconos.ThumbsDown" [size]="16" />
            </button>
          }
          <button
            type="button"
            [class.hecho]="copiado()"
            [title]="copiado() ? 'Copiado' : 'Copiar'"
            [attr.aria-label]="copiado() ? 'Copiado' : 'Copiar'"
            (click)="copiar()"
          >
            <lucide-icon [img]="copiado() ? iconos.Check : iconos.Copy" [size]="16" />
          </button>
          <button
            type="button"
            class="altavoz"
            [class.preparando]="preparando()"
            [title]="sonando() ? 'Parar' : 'Escuchar'"
            [attr.aria-label]="sonando() ? 'Parar' : 'Escuchar'"
            [attr.aria-pressed]="sonando()"
            (click)="lector.alternar(texto(), voz(), ingles())"
          >
            <lucide-icon [img]="iconos.Volume2" [size]="18" />
          </button>
        </div>
      }
    </div>
  `,
  styleUrl: './mensaje.css',
  host: { class: 'msg', '[class.escribiendo]': 'escribiendo()' },
})
export class MensajeEntrenador implements OnInit, OnDestroy {
  readonly texto = input.required<string>();
  /** Recién llegado: se escribe; al terminar, avisa (`listo`) */
  readonly animar = input(false);
  readonly votable = input(false);
  /** Para leerlo con una voz en inglés */
  readonly ingles = input(false);
  /** Dirección del audio con la voz del entrenador (sin ella, lee el navegador) */
  readonly voz = input<string | null>(null);
  readonly voto = input<'si' | 'no' | null>(null);
  readonly votar = output<'si' | 'no' | null>();
  readonly listo = output<void>();

  protected readonly QUIETO = QUIETO;
  protected readonly iconos = { Check, Copy, ThumbsDown, ThumbsUp, Volume2 };
  protected readonly lector = inject(LectorEntrenador);
  protected readonly sonando = computed(
    () => this.lector.sonando() === this.texto() || this.preparando(),
  );
  protected readonly preparando = computed(() => this.lector.cargando() === this.texto());
  protected readonly palabras = computed(() => this.texto().split(' '));
  protected readonly tiempos = computed(() => compas(this.palabras()));
  protected readonly escribiendo = signal(false);
  protected readonly copiado = signal(false);
  protected readonly acciones = computed(() => !this.escribiendo());
  private reloj?: ReturnType<typeof setTimeout>;

  ngOnInit(): void {
    if (!this.animar()) return;
    const dura = QUIETO ? 0 : this.tiempos().at(-1)! + 420;
    this.escribiendo.set(dura > 0);
    this.reloj = setTimeout(() => {
      this.escribiendo.set(false);
      this.listo.emit();
    }, dura);
  }

  ngOnDestroy(): void {
    clearTimeout(this.reloj);
  }

  protected copiar(): void {
    navigator.clipboard?.writeText(this.texto()).then(
      () => {
        this.copiado.set(true);
        setTimeout(() => this.copiado.set(false), 1600);
      },
      () => undefined,
    );
  }
}
