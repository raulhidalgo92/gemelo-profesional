// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component } from '@angular/core';

/** Siluetas del panel mientras llega el gemelo: el banner del destino, los accesos, la
 *  trayectoria, el avance y las competencias, con sus medidas reales. */
@Component({
  selector: 'app-esqueleto-gemelo',
  templateUrl: './esqueleto.html',
  styleUrl: './esqueleto.css',
  host: { 'aria-busy': 'true', 'aria-label': 'Cargando tu gemelo' },
})
export class EsqueletoGemelo {
  protected readonly tres = [0, 1, 2];
  protected readonly cuatro = [0, 1, 2, 3];
  protected readonly cinco = [0, 1, 2, 3, 4];
  protected readonly seis = [0, 1, 2, 3, 4, 5];
}
