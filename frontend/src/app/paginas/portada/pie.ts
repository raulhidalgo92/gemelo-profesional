// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Pie de las páginas públicas. */
@Component({
  selector: 'app-pie',
  imports: [RouterLink],
  template: `
    <footer>
      <div class="cont">
        <p>
          Gemelo profesional · <span class="largo">Trabajo Fin de Grado</span
          ><span class="corto">TFG</span> en Ingeniería Informática, UNIR
        </p>
        <a routerLink="/privacidad">Privacidad</a>
        <a href="https://github.com/raulhidalgo92/gemelo-profesional">Código en GitHub</a>
      </div>
    </footer>
  `,
  styleUrls: ['./comun.css', './pie.css'],
})
export class Pie {}
