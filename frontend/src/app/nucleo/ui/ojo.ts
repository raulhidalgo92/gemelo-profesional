// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, model } from '@angular/core';
import { Eye, EyeOff, LucideAngularModule } from 'lucide-angular';

/** Botón para mostrar u ocultar la contraseña; va dentro de un contenedor «relative». No
 *  quita el foco al campo: en el móvil, cerrar el teclado movía la página y el toque se perdía. */
@Component({
  selector: 'app-ojo',
  imports: [LucideAngularModule],
  template: `
    <button
      type="button"
      class="absolute inset-y-0 right-0 grid w-11 place-items-center text-tinta-tenue transition hover:text-tinta"
      [attr.aria-label]="ver() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
      (mousedown)="$event.preventDefault()"
      (click)="ver.set(!ver())"
    >
      <lucide-icon [img]="ver() ? iconos.EyeOff : iconos.Eye" [size]="18" />
    </button>
  `,
})
export class Ojo {
  readonly ver = model(false);
  protected readonly iconos = { Eye, EyeOff };
}
