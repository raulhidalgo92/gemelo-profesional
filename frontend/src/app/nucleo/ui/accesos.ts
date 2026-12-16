// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ArrowRight, Briefcase, GraduationCap, LucideAngularModule, Mic } from 'lucide-angular';

export interface DestinoAccesos {
  titulo: string;
  ofertas: number;
  cursos: number;
  horas_formacion: number;
  /** Competencias del puesto que faltan: lo que conviene practicar */
  faltan: number;
}

/** Ofertas, formación y entrevistas: se abren al elegir destino y hablan de ese puesto.
 *  Con `cifras` (en «Mi gemelo»), cada uno lleva a la derecha su número en grande. */
@Component({
  selector: 'app-accesos',
  imports: [LucideAngularModule, NgTemplateOutlet, RouterLink],
  templateUrl: './accesos.html',
  styleUrl: './accesos.css',
  host: { class: 'block' },
})
export class Accesos {
  readonly destino = input<DestinoAccesos | null>(null);
  readonly cifras = input(false);

  protected readonly flecha = ArrowRight;
  protected readonly accesos = computed(() => {
    const d = this.destino();
    const bloqueado = 'Las verás al elegir tu destino';
    // Con la cifra aparte, el texto de debajo dice qué es; sin ella, lo cuenta todo
    const cifras = this.cifras();
    return [
      {
        titulo: 'Ofertas para ti',
        corto: 'Ofertas',
        icono: Briefcase,
        ruta: '/empleo',
        cifra: d?.ofertas,
        detalle: !d
          ? bloqueado
          : cifras
            ? 'Abiertas para tu destino'
            : `${d.ofertas} ofertas abiertas`,
      },
      {
        titulo: 'Formaciones clave',
        corto: 'Cursos',
        icono: GraduationCap,
        ruta: '/formacion',
        cifra: d?.cursos,
        detalle: !d
          ? bloqueado
          : !d.cursos
            ? 'Ya tienes lo que pide el puesto'
            : cifras
              ? 'Cubren lo que te falta'
              : `${d.cursos} ${d.cursos === 1 ? 'curso' : 'cursos'} del SEPE · ${d.horas_formacion} h`,
      },
      {
        titulo: 'Entrevistas por practicar',
        corto: 'Entrevistas',
        icono: Mic,
        ruta: '/entrenador',
        cifra: d?.faltan,
        detalle: !d ? bloqueado : cifras ? 'Sobre lo que te falta' : `Para ${d.titulo}`,
      },
    ];
  });
}
