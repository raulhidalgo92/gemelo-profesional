// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component } from '@angular/core';

import { EsqueletoAccesos } from '../../nucleo/ui/esqueletos';

import { alturasDestinos, curva, XD, XH, Y } from './geometria';

/** Mientras se calculan los caminos: la forma de la pantalla en gris, con un brillo suave
 *  que la recorre. Ocupa exactamente lo mismo que el contenido, así nada salta al cargar. */
@Component({
  selector: 'app-esqueleto-futuro',
  imports: [EsqueletoAccesos],
  templateUrl: './esqueleto.html',
  styleUrl: './esqueleto.css',
  host: { 'aria-busy': 'true', 'aria-label': 'Calculando tus caminos' },
})
export class EsqueletoFuturo {
  protected readonly ramas = alturasDestinos(4).map((y) => ({ y, d: curva(XH, Y, XD, y) }));
  protected readonly xh = XH;
  protected readonly y = Y;
}
