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
}

/** Ofertas, formación y entrevistas: se abren al elegir destino y hablan de ese puesto. */
@Component({
  selector: 'app-accesos',
  imports: [LucideAngularModule, NgTemplateOutlet, RouterLink],
  templateUrl: './accesos.html',
  styleUrl: './accesos.css',
  host: { class: 'block' },
})
export class Accesos {
  readonly destino = input<DestinoAccesos | null>(null);

  protected readonly flecha = ArrowRight;
  protected readonly accesos = computed(() => {
    const d = this.destino();
    const bloqueado = 'Las verás al elegir tu destino';
    return [
      {
        titulo: 'Ofertas para ti',
        icono: Briefcase,
        ruta: '/empleo',
        detalle: d ? `${d.ofertas} ofertas abiertas` : bloqueado,
      },
      {
        titulo: 'Formaciones clave',
        icono: GraduationCap,
        ruta: '/formacion',
        detalle: !d
          ? bloqueado
          : d.cursos
            ? `${d.cursos} ${d.cursos === 1 ? 'curso' : 'cursos'} del SEPE · ${d.horas_formacion} h`
            : 'Ya tienes lo que pide el puesto',
      },
      {
        titulo: 'Entrevistas por practicar',
        icono: Mic,
        ruta: '/entrenador',
        detalle: d ? `Para ${d.titulo}` : bloqueado,
      },
    ];
  });
}
