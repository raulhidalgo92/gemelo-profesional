// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { SinAutorrelleno } from './sin-autorrelleno';

@Component({ imports: [SinAutorrelleno], template: '<input appSinAutorrelleno />' })
class Anfitrion {}

describe('SinAutorrelleno', () => {
  const campo = (tactil: boolean) => {
    vi.stubGlobal('matchMedia', () => ({ matches: tactil }));
    const f = TestBed.createComponent(Anfitrion);
    f.detectChanges();
    return f.nativeElement.querySelector('input') as HTMLInputElement;
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('con ratón, es de solo lectura hasta que recibe el foco', () => {
    vi.useFakeTimers();
    const c = campo(false);
    expect(c.readOnly).toBe(true);
    c.dispatchEvent(new Event('focus'));
    vi.runAllTimers();
    expect(c.readOnly).toBe(false);
    c.dispatchEvent(new Event('blur'));
    expect(c.readOnly).toBe(true);
  });

  it('en pantallas táctiles nunca lo es: el iPhone no sacaría el teclado', () => {
    const c = campo(true);
    expect(c.readOnly).toBe(false);
    c.dispatchEvent(new Event('blur'));
    expect(c.readOnly).toBe(false);
  });
});
