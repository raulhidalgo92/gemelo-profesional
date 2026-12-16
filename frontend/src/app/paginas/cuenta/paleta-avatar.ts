// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, input, output } from '@angular/core';

import { Avatar, AVATARES } from '../../nucleo/ui/avatar';

const NOMBRES: Record<string, string> = {
  gemelo: 'Gemelo',
  lila: 'Lila',
  montana: 'Montaña',
  sol: 'Sol',
  ola: 'Ola',
  luna: 'Luna',
  rombo: 'Rombo',
  brote: 'Brote',
};

/** Colección de avatares para elegir: la inicial y las ilustraciones de la app. */
@Component({
  selector: 'app-paleta-avatar',
  imports: [Avatar],
  host: { role: 'group', 'aria-label': 'Elige un avatar', '[class.en-hoja]': 'enHoja()' },
  template: `
    @if (!enHoja()) {
      <p class="mb-2.5 text-[13px] font-medium text-tinta-suave">Elige un avatar</p>
    }
    <div class="grid gap-2" [class]="enHoja() ? 'grid-cols-5 gap-y-3' : 'grid-cols-3'">
      @for (a of opciones; track $index) {
        <button
          type="button"
          class="opcion-avatar"
          [class.elegida]="a === avatar()"
          [attr.aria-pressed]="a === avatar()"
          [attr.aria-label]="nombreDe(a)"
          [title]="nombreDe(a)"
          (click)="elegido.emit(a)"
        >
          <app-avatar [nombre]="nombre()" [avatar]="a" [tamano]="enHoja() ? 52 : 44" />
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      width: max-content;
      padding: 14px;
      border: 1px solid var(--color-borde);
      border-radius: 16px;
      background: var(--color-superficie);
      box-shadow: 0 18px 40px -18px rgb(23 23 28 / 35%);
    }
    /* En la hoja del móvil, sin tarjeta propia (prototipo móvil) */
    :host(.en-hoja) {
      width: auto;
      padding: 0;
      border: 0;
      box-shadow: none;
    }
    :host(.en-hoja) .opcion-avatar {
      justify-self: center;
      padding: 4px;
    }
    /* En rejilla: el avatar no deja hueco de línea debajo y el aro queda centrado */
    .opcion-avatar {
      display: grid;
      place-items: center;
      padding: 3px;
      border-radius: 50%;
      transition:
        box-shadow 0.15s ease,
        transform 0.15s ease;
    }
    .opcion-avatar:hover {
      transform: scale(1.06);
    }
    .opcion-avatar:focus-visible {
      outline: none;
      box-shadow: 0 0 0 3px rgb(91 79 245 / 25%);
    }
    .opcion-avatar.elegida {
      box-shadow: 0 0 0 2px var(--color-acento);
    }
  `,
})
export class PaletaAvatar {
  readonly nombre = input('');
  readonly avatar = input<string | null>(null);
  /** Dentro de la hoja del móvil */
  readonly enHoja = input(false);
  readonly elegido = output<string | null>();

  /** La inicial (null) y los avatares de la colección */
  protected readonly opciones: (string | null)[] = [null, ...AVATARES];

  protected nombreDe(a: string | null): string {
    return a ? NOMBRES[a] : 'Tu inicial';
  }
}
