# 0006 · Mi futuro: caminos profesionales explicados

- **Estado**: aceptada
- **Fecha**: 2026-11-26

## Contexto

«Mi futuro» muestra de dónde viene el usuario, dónde está y hacia dónde puede ir. La propuesta del TFG pide un diagrama de trayectorias basado en datos abiertos y que toda recomendación vaya acompañada de su explicación. Hay que resolver cuatro problemas: situar la trayectoria del CV en ESCO, decidir qué destinos son posibles, medir cuánto se parece el usuario a cada destino y proponer pocos caminos que se entiendan de un vistazo.

## Decisiones

### 1. Punto de partida en ESCO

El CV da cargos libres («Responsable de equipo administrativo»). Para situarlos en ESCO:

1. Se buscan las 10 ocupaciones ESCO con el título más parecido al cargo (embeddings; sin IA disponible, similitud de texto con `pg_trgm`).
2. Se ordenan por `parecido del título + 0,5 × competencias en común con el gemelo`.

Solo el título no basta: el cargo de ejemplo se parece tanto a «responsable en documentación sanitaria» como a «director de departamento de administración», y las competencias del usuario deshacen el empate. El sector del CV **no** se añade a la consulta: desvía el resultado hacia ocupaciones de ese sector aunque sean otra cosa.

Se sitúan el puesto actual y el anterior (`gemelo.ocupacion_actual_uri` y `ocupacion_anterior_uri`). Se calculan una vez y se vacían cuando un CV nuevo cambia la trayectoria.

### 2. Destinos posibles

Los destinos son las ocupaciones que la matriz *Related Occupations* de O*NET relaciona con el puesto actual o el anterior, traídas de vuelta a ESCO con la tabla de correspondencias oficial. Se descartan las relaciones *Supplemental* (muy lejanas) y los destinos con menos de 5 competencias esenciales en ESCO, cuyo encaje no es fiable.

### 3. Encaje

`encaje = competencias esenciales del destino que el usuario cubre / competencias esenciales del destino`.

Una competencia está cubierta si alguna del gemelo tiene una similitud coseno ≥ **0,80** con ella. La coincidencia exacta de URI se descartó porque daba 1 o 2 coincidencias de 20 con perfiles razonables; 0,75 resultó demasiado permisivo. La API devuelve, para cada competencia cubierta, la competencia del usuario que la cubre; la página lo resume en «11 de 15 competencias».

### 4. Tres caminos con sentidos distintos

Antes, se descartan los destinos de menor nivel que el puesto actual (gran grupo ISCO mayor), las ocupaciones de la propia trayectoria y las fuerzas armadas. Después:

| Camino | Regla |
|---|---|
| Un giro cercano | El destino con más encaje |
| Crecer en lo tuyo | Un puesto de dirección (gran grupo ISCO 1) o, si no hay, de un gran grupo superior; primero los de relación directa en O*NET |
| Algo nuevo | El mejor encaje en otra familia profesional (subgrupo ISCO de dos dígitos distinto del actual y de los otros dos caminos) |

La API acompaña cada camino de **por qué** se propone, con los datos que lo sostienen (relación O*NET directa o habitual, desde qué puesto, si es el de más ofertas). El usuario también puede buscar **cualquier otro puesto** de ESCO; en ese caso indica si O*NET lo relaciona con su trayectoria. La página resume cada camino en su tipo, cuánto lleva cubierto el usuario y cómo cambia el salario.

### 5. Cifras y formación

- **Salario medio**: media anual del INE (Encuesta de Estructura Salarial) del subgrupo CNO-11 que corresponde al grupo ISCO del destino, igual que en el módulo de mercado (`servicios/salarios.py`).
- **Ofertas**: ofertas abiertas del mismo subgrupo ISCO de dos dígitos; un puesto concreto apenas tiene ofertas propias, pero su familia refleja la demanda.
- **Formación**: cada competencia que falta se enlaza con la especialidad del SEPE más parecida en significado (similitud ≥ **0,78** entre embeddings de la competencia y de la denominación del curso). La coincidencia por texto daba resultados sin sentido («economía» → un curso sobre residuos plásticos). Las 7.544 especialidades se vectorizaron una vez con la orden `embeddings` de la ingesta. Los cursos se ordenan del que más competencias cubre al que menos.

### 6. Visualización

Un Sankey dibujado con SVG propio (sin librería): la trayectoria a escala en el tiempo hasta «Hoy» y, desde ahí, una rama por camino, del mismo grosor (cuánto se cubre se lee en el banner, no en el ancho). La cuarta rama, «Elige cualquier puesto», se dibuja hueca hasta que el usuario elige uno. Se prefirió SVG propio a ECharts o D3 porque el diagrama mezcla una línea de tiempo con un Sankey, es pequeño y así se controla cada detalle (animación de relleno, etiquetas que no se solapan, versión móvil).

## Consecuencias

- Las reglas son deterministas y explicables, adecuadas para evaluarlas y justificarlas en la memoria; no aprenden de las elecciones de los usuarios.
- Los umbrales (0,80 y 0,78) se fijaron con perfiles sintéticos y conviene revisarlos en la evaluación con el conjunto etiquetado.
- O*NET es estadounidense: algunas transiciones son poco habituales en España. El encaje y las ofertas españolas compensan en parte, y el usuario siempre puede elegir otro puesto.
- ESCO da los títulos en masculino y femenino; de momento se muestra la primera forma.
