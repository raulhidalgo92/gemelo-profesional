// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { TestBed } from '@angular/core/testing';

import { PrivacidadPagina } from './privacidad';

describe('Política de privacidad', () => {
  it('muestra los cinco apartados en una sola hoja', () => {
    const pagina = TestBed.createComponent(PrivacidadPagina);
    pagina.detectChanges();
    const html: HTMLElement = pagina.nativeElement;

    const titulos = [...html.querySelectorAll('.hoja > section h2')].map((h) => h.textContent);
    expect(titulos).toEqual([
      'Quién trata tus datos y para qué',
      'Qué datos guardamos',
      'Inteligencia artificial',
      'Entrenador: tu voz y tus documentos',
      'Tus derechos',
    ]);
  });
});
