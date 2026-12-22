// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, input } from '@angular/core';

/** El gemelo como avatar del entrenador: dos círculos que se acercan cuando piensa o habla. */
@Component({
  selector: 'app-marca-entrenador',
  template: `
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <circle class="iz" cx="11" cy="16" r="10" fill="#5b4ff5" />
      <circle class="de" cx="21" cy="16" r="10" fill="#9b93ff" />
      <path class="medio" d="M16 7.34A10 10 0 0 1 16 24.66A10 10 0 0 1 16 7.34Z" fill="#2c2199" />
    </svg>
  `,
  styles: `
    :host {
      display: grid;
      place-items: center;
    }
    svg {
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    circle {
      transform-box: fill-box;
      transform-origin: center;
    }
    .medio {
      transition: opacity 0.35s;
    }
    /* Piensa: los dos círculos se acercan y se separan, y la parte común se apaga */
    :host(.piensa) .iz {
      animation: acerca-iz 0.6s ease-in-out infinite alternate;
    }
    :host(.piensa) .de {
      animation: acerca-de 0.6s ease-in-out infinite alternate;
    }
    :host(.piensa) .medio {
      opacity: 0;
    }
    /* Antesala: los dos círculos llegan desde los lados y se juntan */
    :host(.junta) .iz {
      animation: junta-iz 1s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }
    :host(.junta) .de {
      animation: junta-de 1s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }
    :host(.junta) .medio {
      animation: aparece 0.4s 0.85s both;
    }
    @keyframes acerca-iz {
      to {
        transform: translateX(5px);
      }
    }
    @keyframes acerca-de {
      to {
        transform: translateX(-5px);
      }
    }
    @keyframes junta-iz {
      from {
        opacity: 0;
        transform: translateX(-26px);
      }
    }
    @keyframes junta-de {
      from {
        opacity: 0;
        transform: translateX(26px);
      }
    }
    @keyframes aparece {
      from {
        opacity: 0;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      circle,
      path {
        animation: none !important;
      }
    }
  `,
  host: { '[class.piensa]': 'piensa()', '[class.junta]': 'junta()' },
})
export class MarcaEntrenador {
  readonly piensa = input(false);
  readonly junta = input(false);
}
