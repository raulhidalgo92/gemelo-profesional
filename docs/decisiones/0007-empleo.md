# 0007 · Empleo: ofertas para el destino y ofertas pegadas

- **Estado**: aceptada
- **Fecha**: 2026-12-11

## Contexto

El módulo Empleo cubre dos requisitos: consultar ofertas vigentes ordenadas por su encaje (RF6) y conocer el encaje de una oferta vista en otro sitio pegando su texto (RF7). Las ofertas proceden de los servicios públicos de empleo de Cataluña y Castilla y León ([fuentes de datos](../fuentes-de-datos.md)) y sus competencias ESCO se extraen cada noche ([0003](0003-extraccion-competencias.md)).

## Decisiones

### 1. Qué ofertas se muestran

Las del mismo subgrupo ISCO (dos dígitos) que el destino elegido en Mi futuro, es decir, su familia profesional; las de la misma ocupación quedan delante (punto 2). Sin destino no se muestra ninguna: la página invita a elegirlo.

Se descartan las ofertas con menos de 3 competencias detectadas, cuyo encaje no es fiable (un «2 de 2» no dice nada), y las publicadas varias veces (mismo título, empresa y lugar). Es el mismo criterio con el que Mi gemelo y Mi futuro cuentan las ofertas, para que las cifras coincidan.

### 2. Encaje y orden

Una competencia de la oferta se cubre si el gemelo tiene alguna con un parecido semántico mayor o igual que el umbral de Mi futuro ([0006](0006-mi-futuro.md)). Cada cubierta se acompaña de la competencia del usuario que la cubre, como explicación.

Se ordena por `cubiertas / (pedidas + 2)`, más 0,15 si la oferta es de la misma ocupación (subgrupo de tres dígitos) que el destino. El suavizado evita que un «3 de 3» quede por delante de un «11 de 12».

### 3. Cómo se muestra

La interfaz no enumera competencias ni porcentajes: el encaje se expresa como «6 de 7 competencias», con una línea en la lista y un tramo por competencia en la página de la oferta. Esa página ofrece tres acciones: ver la oferta en su origen, practicar la entrevista y formarse en lo que falta.

### 4. Oferta pegada

El texto se procesa con el mismo procedimiento que las ofertas abiertas (términos, búsqueda en ESCO y elección), de modo que el resultado es comparable. Antes de enviarlo al modelo se borran los datos de contacto y se seudonimiza; el texto no se guarda ni se registra. El resultado solo vive en la página del usuario.

Cada análisis son varias llamadas al modelo, así que se limita a 20 por usuario y hora. Un texto de menos de 40 caracteres no se analiza y, si no se detecta ninguna competencia, se pide la descripción completa.

## Consecuencias

- Las cifras de ofertas coinciden en Mi gemelo, Mi futuro y Empleo.
- El encaje de una oferta pegada se calcula igual que el de una abierta y se puede comparar con ellas.
- Las ofertas del ECyL traen textos breves: casi la mitad no llega a 3 competencias y no se muestran.
- Pendiente: el conjunto de datos del ECyL sigue publicando ofertas que su portal ya ha retirado y no indica cuáles siguen abiertas. En una muestra de 12 ofertas (11-12-2026), 9 enlaces daban 404. Se valorará comprobar el enlace al abrir la oferta.
