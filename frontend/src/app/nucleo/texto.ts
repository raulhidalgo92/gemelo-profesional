// Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
// SPDX-License-Identifier: Apache-2.0

/** Primera letra en mayúscula: los títulos de ESCO van en minúscula */
export const mayuscula = (texto: string): string => texto.charAt(0).toUpperCase() + texto.slice(1);
