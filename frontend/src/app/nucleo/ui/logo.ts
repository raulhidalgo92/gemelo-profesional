// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, input } from '@angular/core';

/**
 * Marca: dos círculos, la persona y su gemelo. La zona en la que se solapan es lo que ambos
 * comparten: las competencias que el gemelo ha confirmado.
 *
 * Dos formatos: extendido (símbolo y nombre) y reducido (solo el símbolo). En el móvil se
 * muestra siempre el reducido, así que el enlace que lo envuelva necesita «aria-label».
 */
@Component({
  selector: 'app-logo',
  host: { '[class.claro]': 'claro()' },
  template: `
    <svg [attr.width]="tamano()" [attr.height]="tamano()" viewBox="0 0 32 32" aria-hidden="true">
      <circle class="persona" cx="11" cy="16" r="10" />
      <circle class="gemelo" cx="21" cy="16" r="10" />
      <path class="comun" d="M16 7.34A10 10 0 0 1 16 24.66A10 10 0 0 1 16 7.34Z" />
    </svg>
    @if (conNombre()) {
      <span class="nombre" [style.font-size.px]="tamano() * 0.6"
        >Gemelo <span class="apellido">profes<span class="i">i</span>onal</span></span
      >
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 11px;
    }
    svg {
      flex: none;
      overflow: visible;
    }
    .persona {
      fill: #5b4ff5;
    }
    .gemelo {
      fill: #9b93ff;
    }
    .comun {
      fill: #2c2199;
      transition: opacity 0.2s;
    }
    .nombre {
      line-height: 1;
      font-weight: 640;
      font-feature-settings: normal;
      letter-spacing: -0.02em;
      white-space: nowrap;
    }
    .apellido {
      font-weight: 400;
      color: var(--color-tinta-tenue);
    }

    /* El punto de la i, en el color de la marca: la letra se pinta con un degradado de corte seco,
       así el texto sigue siendo texto */
    .i {
      background: linear-gradient(var(--punto, #5b4ff5) 0.385em, currentColor 0);
      background-clip: text;
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }

    /* Sobre el morado de la marca: lo común, en blanco */
    :host(.claro) {
      color: #fff;
    }
    :host(.claro) .persona {
      fill: #7b70ff;
    }
    :host(.claro) .gemelo {
      fill: #b4adff;
    }
    :host(.claro) .comun {
      fill: #fff;
    }
    :host(.claro) .i {
      --punto: #fff;
    }
    :host(.claro) .apellido {
      color: #cfcaff;
    }

    @media (width <= 520px) {
      .nombre {
        display: none;
      }
    }

    /* Al pasar el ratón, la persona y su gemelo se acercan */
    circle {
      transition: transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    @media (hover: hover) and (prefers-reduced-motion: no-preference) {
      :host(:hover) .persona {
        transform: translateX(3px);
      }
      :host(:hover) .gemelo {
        transform: translateX(-3px);
      }
      :host(:hover) .comun {
        opacity: 0;
      }
    }
  `,
})
export class Logo {
  readonly tamano = input(30);
  readonly conNombre = input(true);
  readonly claro = input(false);
}
