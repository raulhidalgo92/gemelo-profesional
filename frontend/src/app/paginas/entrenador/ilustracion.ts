// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component } from '@angular/core';

/** Dibujo de la franja del Entrenador: el gemelo pregunta, tú respondes hablando y una
 *  competencia queda demostrada. */
@Component({
  selector: 'app-ilustracion-entrenador',
  template: `
    <svg class="ilus" viewBox="0 0 360 230" aria-hidden="true">
      <!-- La pregunta del entrenador -->
      <g class="b1">
        <circle cx="60" cy="62" r="19" fill="#fff" stroke="#e4e1fb" />
        <circle class="d-iz" cx="55.5" cy="62" r="8" fill="#5b4ff5" />
        <circle class="d-de" cx="64.5" cy="62" r="8" fill="#9b93ff" opacity=".85" />
        <rect x="84" y="40" width="150" height="46" rx="14" fill="#fff" stroke="#e4e1fb" />
        <rect x="98" y="54" width="104" height="6" rx="3" fill="#e4e1fb" />
        <rect x="98" y="66" width="70" height="6" rx="3" fill="#efeff3" />
      </g>
      <!-- Tu respuesta, hablada -->
      <g class="b2">
        <rect x="120" y="102" width="176" height="50" rx="14" fill="#5b4ff5" />
        <g transform="translate(140 127)">
          <rect class="onda" x="0" y="-10" width="4" height="20" rx="2" fill="#fff" />
          <rect class="onda" x="9" y="-14" width="4" height="28" rx="2" fill="#fff" />
          <rect class="onda" x="18" y="-8" width="4" height="16" rx="2" fill="#fff" />
          <rect class="onda" x="27" y="-13" width="4" height="26" rx="2" fill="#fff" />
          <rect class="onda" x="36" y="-6" width="4" height="12" rx="2" fill="#fff" />
        </g>
        <rect x="196" y="120" width="80" height="6" rx="3" fill="#a9a2ff" />
        <rect x="196" y="131" width="52" height="5" rx="2.5" fill="#8a80ff" />
      </g>
      <!-- Competencia demostrada -->
      <g class="b3">
        <rect x="70" y="168" width="150" height="38" rx="19" fill="#fff" stroke="#d3eedd" />
        <rect x="140" y="183" width="64" height="7" rx="3.5" fill="#d3eedd" />
        <circle class="sello" cx="96" cy="187" r="13" fill="#12a150" />
        <path
          class="sello"
          d="M90 187l4 4 8-8"
          fill="none"
          stroke="#fff"
          stroke-width="2.6"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </g>
      <path d="M318 46l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#c9c4ff" />
      <circle cx="36" cy="150" r="3" fill="#dcd8fb" />
    </svg>
  `,
  styles: `
    :host {
      display: contents;
    }
    g {
      transform-box: fill-box;
      transform-origin: center;
    }
    .b1 {
      animation: globo 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) 0.1s both;
    }
    .b2 {
      animation: globo 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) 0.7s both;
    }
    .b3 {
      animation: globo 0.5s cubic-bezier(0.2, 0.8, 0.2, 1) 1.3s both;
    }
    @keyframes globo {
      from {
        opacity: 0;
        transform: translateY(8px) scale(0.9);
      }
    }
    .onda {
      transform-box: fill-box;
      transform-origin: center;
      animation: onda 1.1s ease-in-out infinite alternate;
    }
    .onda:nth-child(2) {
      animation-delay: 0.15s;
    }
    .onda:nth-child(3) {
      animation-delay: 0.3s;
    }
    .onda:nth-child(4) {
      animation-delay: 0.45s;
    }
    .onda:nth-child(5) {
      animation-delay: 0.6s;
    }
    @keyframes onda {
      from {
        transform: scaleY(0.35);
      }
      to {
        transform: scaleY(1);
      }
    }
    .sello {
      transform-box: fill-box;
      transform-origin: center;
      animation: sello 0.5s ease-out 2s both;
    }
    @keyframes sello {
      from {
        opacity: 0;
        transform: scale(0.85);
      }
    }
    .d-iz,
    .d-de {
      transform-box: fill-box;
    }
    .d-iz {
      animation: d-iz 1.6s ease-in-out infinite alternate;
    }
    .d-de {
      animation: d-de 1.6s ease-in-out infinite alternate;
    }
    @keyframes d-iz {
      to {
        transform: translateX(2.6px);
      }
    }
    @keyframes d-de {
      to {
        transform: translateX(-2.6px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      * {
        animation: none !important;
      }
    }
  `,
})
export class IlustracionEntrenador {}
