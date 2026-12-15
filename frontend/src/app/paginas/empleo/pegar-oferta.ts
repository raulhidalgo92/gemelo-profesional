// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { ArrowUp, LucideAngularModule } from 'lucide-angular';

import { EmpleoService } from '../../nucleo/empleo.service';

export const MIN_CARACTERES = 40;
const ALTO_MIN = 104;
const ALTO_MAX = 260;
const NOTA = 'No guardamos el texto: solo lo comparamos con tu gemelo.';

/** Una oferta vista en otro sitio: se pega, el gemelo la compara y se abre el resultado. */
@Component({
  selector: 'app-pegar-oferta',
  imports: [LucideAngularModule],
  templateUrl: './pegar-oferta.html',
  styleUrl: './pegar-oferta.css',
})
export class PegarOferta {
  private readonly servicio = inject(EmpleoService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly campo = viewChild<ElementRef<HTMLTextAreaElement>>('campo');

  /** Se llega desde «Comparar otra oferta»: el cursor espera en el cuadro */
  readonly enfocar = input(false);

  protected readonly flecha = ArrowUp;
  protected readonly texto = signal('');
  protected readonly nota = signal(NOTA);
  protected readonly error = signal(false);
  /** Mientras se compara: qué está haciendo el gemelo */
  protected readonly ocupada = signal('');
  private reloj?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.reloj));
    // Al llegar con #comparar, o al abrirla en el móvil, el cursor espera en el campo
    effect(() => {
      if (!this.enfocar()) return;
      afterNextRender(
        () => {
          const campo = this.campo()?.nativeElement;
          if (!campo) return;
          campo.scrollIntoView({ block: 'center' });
          campo.focus({ preventScroll: true });
        },
        { injector: this.injector },
      );
    });
  }

  protected escribir(campo: HTMLTextAreaElement): void {
    this.texto.set(campo.value);
    if (this.error()) this.avisar(NOTA, false);
    // El cuadro crece con el texto, hasta un máximo
    campo.style.height = '';
    campo.style.height = `${Math.min(Math.max(campo.scrollHeight, ALTO_MIN), ALTO_MAX)}px`;
  }

  protected teclas(evento: KeyboardEvent): void {
    if (evento.key === 'Enter' && (evento.ctrlKey || evento.metaKey)) {
      evento.preventDefault();
      this.enviar();
    }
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
        afterNextRender(() => this.campo()?.nativeElement.focus(), { injector: this.injector });
      },
    });
  }

  protected enfocarCampo(evento: MouseEvent, campo: HTMLTextAreaElement): void {
    if (!(evento.target as HTMLElement).closest('button, textarea')) campo.focus();
  }

  private avisar(texto: string, error = true): void {
    this.nota.set(texto);
    this.error.set(error);
  }
}

export function mensajeError(e: HttpErrorResponse): string {
  if (e.status === 422 && e.error?.detail === 'sin_competencias') {
    return 'No hemos encontrado competencias en el texto. Pega la descripción completa.';
  }
  if (e.status === 429) return 'Has comparado muchas ofertas seguidas. Prueba dentro de un rato.';
  return 'No hemos podido compararla ahora. Inténtalo de nuevo en un momento.';
}
