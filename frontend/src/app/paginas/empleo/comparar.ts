// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';

import { EmpleoService } from '../../nucleo/empleo.service';
import { mensajeError, MIN_CARACTERES } from './pegar-oferta';

/**
 * Comparar una oferta vista en otro sitio, en una pantalla propia (prototipo móvil): el texto
 * en un cuadro grande y el botón abajo, sobre el teclado.
 */
@Component({
  selector: 'app-comparar',
  template: `
    <header class="mb-4">
      <h1 class="titulo-pagina">Comparar una oferta</h1>
      <p class="subtitulo-pagina">
        Pega el texto de una oferta que hayas visto en otro sitio y te decimos cuánto encaja
        contigo.
      </p>
    </header>
    <textarea
      #campo
      class="pega"
      placeholder="Pega aquí la oferta: el puesto, las funciones y lo que piden…"
      aria-label="Texto de la oferta"
      aria-describedby="nota-comparar"
      maxlength="20000"
      [attr.aria-invalid]="error() || null"
      [disabled]="!!ocupada()"
      (input)="escribir(campo.value)"
    ></textarea>
    <p id="nota-comparar" class="nota" [class.text-error]="error()" aria-live="polite">
      {{ nota() }}
    </p>
    <div class="pie-movil">
      <div>
        <button
          type="button"
          class="boton-pie"
          [disabled]="!texto().trim() || !!ocupada()"
          (click)="enviar()"
        >
          {{ ocupada() || 'Ver cuánto encaja' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .pega {
      display: block;
      width: 100%;
      height: 260px;
      padding: 14px 16px;
      border-radius: 18px;
      background: var(--color-superficie);
      box-shadow: inset 0 0 0 1px var(--color-borde);
      font-size: 16px;
      line-height: 1.5;
      resize: none;
      outline: none;
      transition: box-shadow 0.15s;
    }
    .pega:focus {
      box-shadow:
        inset 0 0 0 1.5px var(--color-acento),
        0 0 0 4px rgb(91 79 245 / 12%);
    }
    .nota {
      margin-top: 10px;
      color: var(--color-tinta-tenue);
      font-size: 13.5px;
    }
    .boton-pie:disabled {
      opacity: 0.45;
    }
  `,
})
export class CompararPagina {
  private readonly servicio = inject(EmpleoService);
  private readonly router = inject(Router);
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('campo');

  protected readonly texto = signal('');
  protected readonly nota = signal(
    'No guardamos el texto. Quitamos nombres y datos de contacto antes de analizarlo.',
  );
  protected readonly error = signal(false);
  /** Mientras se compara: qué está haciendo el gemelo */
  protected readonly ocupada = signal('');
  private reloj?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.reloj));
    afterNextRender(() => this.campo()?.nativeElement.focus());
  }

  protected escribir(valor: string): void {
    this.texto.set(valor);
    this.error.set(false);
  }

  protected enviar(): void {
    const texto = this.texto().trim();
    if (!texto || this.ocupada()) return;
    if (texto.length < MIN_CARACTERES) {
      this.avisar('Pega la descripción completa para poder compararla.');
      return;
    }
    this.ocupada.set('Leyendo la oferta…');
    this.reloj = setTimeout(() => this.ocupada.set('Comparándola con tu gemelo…'), 1100);
    this.servicio.pegar(texto).subscribe({
      next: () => {
        clearTimeout(this.reloj);
        this.router.navigate(['/empleo/pegada']);
      },
      error: (e: HttpErrorResponse) => {
        clearTimeout(this.reloj);
        this.ocupada.set('');
        this.avisar(mensajeError(e));
      },
    });
  }

  private avisar(texto: string): void {
    this.nota.set(texto);
    this.error.set(true);
  }
}
