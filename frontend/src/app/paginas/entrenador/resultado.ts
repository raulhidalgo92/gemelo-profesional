// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component, computed, input, signal } from '@angular/core';
import { Check, ChevronDown, LucideAngularModule } from 'lucide-angular';

import { nota, Practica, PreguntaValorada } from '../../nucleo/entrenador.service';
import { mayuscula } from '../../nucleo/texto';

/** Nota con la que una respuesta demuestra (la misma regla que el servidor) */
const DEMUESTRA = 3.5;
const NIVELES = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const STAR = ['la situación', 'la tarea', 'la acción', 'el resultado'];
const INGLES = ['la comprensión', 'la gramática', 'el vocabulario', 'la fluidez'];

/** «a, b y c» */
export const enumerar = (xs: string[]): string =>
  xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs.at(-1)}` : (xs[0] ?? '');

/** El resultado de una práctica: el aro con la nota (o el nivel de inglés), una frase, qué
 *  cambia en el gemelo y, pregunta a pregunta, lo que faltó; al abrir una, el consejo. */
@Component({
  selector: 'app-resultado-practica',
  imports: [LucideAngularModule],
  templateUrl: './resultado.html',
  styleUrl: './resultado.css',
})
export class ResultadoPractica {
  readonly practica = input.required<Practica>();

  protected readonly iconos = { Check, ChevronDown };
  protected readonly abierta = signal<number | null>(null);

  protected readonly r = computed(() => this.practica().resultado!);
  protected readonly ingles = computed(() => this.practica().tipo === 'ingles');
  /** [«3,4», «de 5»] o [«B1», «nivel»] */
  protected readonly cifra = computed((): [string, string] => {
    const r = this.r();
    return this.ingles() && r.nivel ? [r.nivel, 'nivel'] : [nota(r.nota), 'de 5'];
  });
  /** Largo del aro, sobre 400 */
  protected readonly arco = computed(() => {
    const r = this.r();
    if (this.ingles() && r.nivel) return ((NIVELES.indexOf(r.nivel) + 1) / NIVELES.length) * 400;
    return (r.nota / 5) * 400;
  });
  protected readonly titular = computed(() =>
    this.r().completa ? this.r().titular : 'Valoración parcial',
  );
  protected readonly detalle = computed(() => {
    const r = this.r();
    const p = this.practica();
    return r.completa
      ? r.detalle
      : `Has respondido a ${p.respondidas} de ${p.total} preguntas. Termina la práctica para que cuente en tu gemelo.`;
  });
  /** Qué cambia en el gemelo (en verde) o, si nada, por qué */
  protected readonly alGemelo = computed((): { ok: boolean; html: string } | null => {
    const r = this.r();
    const p = this.practica();
    if (!r.completa) return null;
    if (r.demostradas.length) {
      const nombres = enumerar(r.demostradas.map((t) => `<b>${escapar(mayuscula(t))}</b>`));
      const verbo = r.demostradas.length === 1 ? 'pasa a demostrada' : 'pasan a demostradas';
      return { ok: true, html: `${nombres} ${verbo} en tu gemelo` };
    }
    if (r.nivel_al_gemelo) {
      return { ok: true, html: `<b>Inglés ${r.nivel_al_gemelo}</b> se añade a tu gemelo` };
    }
    if (this.ingles()) return { ok: false, html: 'Tu gemelo mantiene el nivel que ya tenía' };
    if (p.tipo === 'competencia') {
      return { ok: false, html: 'Con un <b>3,5</b> de media pasaría a demostrada' };
    }
    return {
      ok: false,
      html: 'Una competencia se demuestra con una respuesta de <b>3,5</b> o más',
    };
  });

  protected faltan(p: PreguntaValorada): string {
    const nombres = this.ingles() ? INGLES : STAR;
    const faltan = nombres.filter((_, i) => !p.criterios[i]);
    if (!faltan.length) {
      // Bien contada pero sin responder a lo que se preguntaba
      return this.completa(p) ? 'Completa' : 'No responde del todo a la pregunta';
    }
    if (this.ingles()) return `Trabaja ${enumerar(faltan)}`;
    return `${faltan.length > 1 ? 'Te faltan' : 'Te falta'} ${enumerar(faltan)}`;
  }

  /** Con check: cumple todos los criterios y la nota es de las que demuestran */
  protected completa(p: PreguntaValorada): boolean {
    return p.criterios.every(Boolean) && p.puntuacion >= DEMUESTRA;
  }

  /** «Para mejorar:» en negrita, como en el prototipo */
  protected consejo(texto: string): string {
    return escapar(texto).replace(/Para mejorar:/g, '<b>Para mejorar:</b>');
  }
}

function escapar(t: string): string {
  return t.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!,
  );
}
