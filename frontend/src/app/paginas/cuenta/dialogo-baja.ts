// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { LucideAngularModule, X } from 'lucide-angular';

import { mensajeDeError, SesionService } from '../../nucleo/sesion.service';
import { abrirModal } from '../../nucleo/pantalla';
import { SinAutorrelleno } from '../../nucleo/ui/sin-autorrelleno';

/** Lo que tarda el gemelo en irse antes de salir de la aplicación */
const DESPEDIDA = 900;

/** Diálogo para eliminar la cuenta. El gemelo se aleja al escribir la contraseña. */
@Component({
  selector: 'app-dialogo-baja',
  imports: [LucideAngularModule, ReactiveFormsModule, SinAutorrelleno],
  templateUrl: './dialogo-baja.html',
  styleUrl: './dialogo-baja.css',
})
export class DialogoBaja {
  private readonly sesion = inject(SesionService);
  private readonly router = inject(Router);
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  protected readonly iconos = { X };
  protected readonly form = inject(NonNullableFormBuilder).group({
    contrasena: ['', Validators.required],
  });
  protected readonly enviando = signal(false);
  protected readonly adios = signal(false);
  protected readonly error = signal('');

  private readonly escrito = toSignal(this.form.controls.contrasena.valueChanges, {
    initialValue: '',
  });
  /** De 0 (juntos) a 1 (separados): cada letra aleja un poco más al gemelo */
  protected readonly lejania = computed(() => 1 - 0.72 ** this.escrito().length);

  abrir(): void {
    this.error.set('');
    this.form.reset();
    abrirModal(this.dialogo().nativeElement);
  }

  protected cerrar(): void {
    this.dialogo().nativeElement.close();
  }

  /** Esc cierra el diálogo, salvo mientras se está borrando la cuenta */
  protected alCancelar(e: Event): void {
    if (this.enviando()) e.preventDefault();
  }

  /** Un clic en el fondo oscuro llega al propio <dialog> */
  protected clicFuera(e: MouseEvent): void {
    if (e.target === this.dialogo().nativeElement && !this.enviando()) this.cerrar();
  }

  protected borrar(): void {
    if (this.form.invalid || this.enviando()) return;
    this.enviando.set(true);
    this.error.set('');
    this.sesion.darDeBaja(this.form.getRawValue().contrasena).subscribe({
      next: () => {
        this.adios.set(true);
        setTimeout(() => this.salir(), DESPEDIDA);
      },
      error: (e) => {
        this.enviando.set(false);
        this.error.set(mensajeDeError(e));
      },
    });
  }

  private salir(): void {
    this.sesion.usuario.set(null);
    this.router.navigateByUrl('/entrar', {
      state: { aviso: 'Hemos eliminado tu cuenta y todos tus datos.' },
    });
  }
}
