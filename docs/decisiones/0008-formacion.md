# 0008 · Formación: la ruta de cursos hacia el destino

- **Estado**: aceptada
- **Fecha**: 2026-12-11

## Contexto

El módulo de formación (antes «Formarte») responde a qué aprender primero para llegar al destino elegido en Mi futuro. El objetivo específico OE6 pide ordenar la formación como una ruta según las competencias que cubre cada curso y las ofertas que abre. La formación disponible es el catálogo de especialidades formativas del SEPE ([fuentes de datos](../fuentes-de-datos.md)), que no incluye centros, fechas ni un enlace a cada especialidad.

## Decisiones

### 1. Nombre

El módulo se llama «Formación», un sustantivo como «Empleo» y «Entrenador». La ruta de la aplicación ya era `/formacion`.

### 2. Cursos de la ruta

Son los que cubren las competencias esenciales del destino que faltan, con el mismo emparejamiento competencia–especialidad que Mi futuro ([0006](0006-mi-futuro.md)). Se ordenan por:

1. Competencias que cubre (más primero).
2. Ofertas que piden algo de lo que enseña.
3. Horas (el más corto primero).

Cada curso indica cuántas competencias del destino se tendrían antes y después de hacerlo, siguiendo la ruta en orden.

### 3. Más cursos

Las competencias esenciales de ESCO no recogen todo lo que pide el mercado. Se proponen hasta tres cursos más para las competencias que más piden las ofertas abiertas del puesto y que el usuario no tiene. Solo cuentan las ofertas del mismo subgrupo ISCO de tres dígitos: la familia de dos dígitos mezcla puestos distintos (en la de «Analista contable» están las ofertas de orientación laboral, que hacían proponer cursos de búsqueda de empleo).

### 4. Ofertas de cada curso

Ofertas abiertas del mismo puesto, de las que se ven en Empleo, que piden alguna competencia que el curso enseña, con el mismo criterio de parecido que el encaje. La interfaz dice «Lo piden N ofertas» y no «se te abren», porque hacer el curso no garantiza encajar en ellas. Desde la página del curso, «Ofertas que lo piden» abre Empleo filtrado por el curso (`?curso=`), con esas mismas ofertas; si el curso ya no está en la ruta, se quita el filtro.

### 5. Enlace al curso

El catálogo del SEPE no tiene una dirección por especialidad: el acceso abre su buscador e indica el código con el que encontrarla.

## Consecuencias

- La ruta, Mi futuro y Empleo usan los mismos datos y umbrales, así que sus cifras son coherentes.
- La calidad depende del emparejamiento competencia–especialidad por parecido semántico. Hay casos dudosos (por ejemplo, «legislación fiscal» → un curso de normativa sobre economía circular) que habrá que medir en la evaluación.
