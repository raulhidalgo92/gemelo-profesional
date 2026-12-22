// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0

/** Primera letra en mayúscula: los títulos de ESCO van en minúscula */
export const mayuscula = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);

/** Sin tildes, en minúscula y sin espacios en los extremos, para comparar textos */
const comparable = (texto: string): string =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/** El texto del CV solo aporta si no repite el nombre de la competencia («Drupal», «Drupal») */
export const aportaTexto = (texto: string | null | undefined, titulo: string): boolean =>
  !!texto && comparable(texto) !== comparable(titulo);
