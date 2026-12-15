// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0

/** Pantalla de móvil (por debajo de 40rem): las acciones se abren en hojas desde abajo */
export function esMovil(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(width < 40rem)').matches;
}
