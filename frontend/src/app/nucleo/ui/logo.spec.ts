// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { TestBed } from '@angular/core/testing';

import { Logo } from './logo';

describe('Logo', () => {
  it('extendido lleva el nombre; reducido, solo el símbolo', () => {
    const logo = TestBed.createComponent(Logo);
    logo.detectChanges();
    const el = logo.nativeElement as HTMLElement;
    expect(el.textContent?.trim()).toBe('Gemelo profesional');

    logo.componentRef.setInput('conNombre', false);
    logo.detectChanges();
    expect(el.textContent?.trim()).toBe('');
    expect(el.querySelector('svg')).not.toBeNull();
  });
});
