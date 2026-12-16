// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Directive, ElementRef, inject } from '@angular/core';

/**
 * Campo de contraseña en el que no tiene sentido que el navegador ofrezca las guardadas
 * (cambiar la contraseña, confirmar la baja). Algunos navegadores ignoran `autocomplete="off"`,
 * pero no muestran sugerencias en un campo de solo lectura: el campo lo es hasta que recibe el
 * foco, y vuelve a serlo al perderlo.
 */
@Directive({
  selector: 'input[appSinAutorrelleno]',
  host: {
    readonly: '',
    autocomplete: 'off',
    'data-1p-ignore': '',
    'data-lpignore': 'true',
    '(focus)': 'desbloquear()',
    '(blur)': 'bloquear()',
  },
})
export class SinAutorrelleno {
  private readonly campo = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  protected desbloquear(): void {
    setTimeout(() => (this.campo.readOnly = false));
  }

  protected bloquear(): void {
    this.campo.readOnly = true;
  }
}
