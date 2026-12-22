// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Directive, ElementRef, inject } from '@angular/core';

import { esTactil } from '../pantalla';

/**
 * Campo de contraseña en el que no tiene sentido que el navegador ofrezca las guardadas
 * (cambiar la contraseña, confirmar la baja). Algunos navegadores ignoran `autocomplete="off"`,
 * pero no muestran sugerencias en un campo de solo lectura: el campo lo es hasta que recibe el
 * foco, y vuelve a serlo al perderlo.
 *
 * En pantallas táctiles no se bloquea: el iPhone decide si saca el teclado en el momento del
 * foco, y en un campo de solo lectura no lo saca.
 */
@Directive({
  selector: 'input[appSinAutorrelleno]',
  host: {
    autocomplete: 'off',
    'data-1p-ignore': '',
    'data-lpignore': 'true',
    '(focus)': 'desbloquear()',
    '(blur)': 'bloquear()',
  },
})
export class SinAutorrelleno {
  private readonly campo = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private readonly bloquea = !esTactil();

  constructor() {
    this.bloquear();
  }

  protected desbloquear(): void {
    setTimeout(() => (this.campo.readOnly = false));
  }

  protected bloquear(): void {
    this.campo.readOnly = this.bloquea;
  }
}
