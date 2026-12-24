// What Data Peek says in Spanish, by the sentences of its code.

export const es = {
    "The file is broken, or a part of it is missing": "El archivo está dañado o le falta una parte",
    "A part of the file is too large to be read here": "Una parte del archivo es demasiado grande para leerla aquí",
    "{n} rows in {time} s": { one: "{n} fila en {time} s", other: "{n} filas en {time} s" },
    "More than {n} rows": { one: "Más de {n} fila", other: "Más de {n} filas" },
    "Line {line}, character {place}:": "Línea {line}, carácter {place}:",
    "{n} rows read": { one: "{n} fila leída", other: "{n} filas leídas" },
    "Question in SQL": "Consulta SQL",
    "Ctrl+Enter asks it": "Ctrl+Enter la ejecuta",
    "Save as": "Guardar como",
    Save: "Guardar",
    "“{name}” is saved": "“{name}” está guardado",
    Ask: "Consultar",
    "{name} answer": "{name} respuesta",
    "Earlier questions": "Consultas anteriores",
    Tables: "Tablas",
    "And {n} more.": "Y {n} más.",
    Table: "Tabla",
    "{name} ({n} rows)": { one: "{name} ({n} fila)", other: "{name} ({n} filas)" },
    "{name} (view)": "{name} (vista)",
    "Counting the rows of “{name}”": "Contando las filas de “{name}”",
    "Reading the rows": "Leyendo las filas",
    "Count all rows": "Contar todas las filas",
    "There are no rows in it.": "No tiene filas.",
    "All {n} rows are counted.": { one: "Se ha contado la única fila.", other: "Se han contado las {n} filas." },
    "The first {n} rows are counted.": {
        one: "Se ha contado la primera fila.",
        other: "Se han contado las primeras {n} filas.",
    },
    "These are the first {n} of {all} columns": "Estas son las primeras {n} de {all} columnas",
    "{n} files are made": { one: "El archivo está creado", other: "{n} archivos creados" },
    "Convert to": "Convertir a",
    Convert: "Convertir",
    File: "Archivo",
    Rows: "Filas",
    "The tables of a file go into a new folder beside it, each as a file of its own.":
        "Las tablas de un archivo van a una carpeta nueva junto a él, cada una en su propio archivo.",
    "The {n} new files go beside the old ones.": {
        one: "El archivo nuevo va junto al antiguo.",
        other: "Los {n} archivos nuevos van junto a los antiguos.",
    },
    "{name}: {n} rows": { one: "{name}: {n} fila", other: "{name}: {n} filas" },
    "{made} of {n} files are made": { one: "No se creó el archivo", other: "Se crearon {made} de {n} archivos" },
    "What is wrong": "Qué falla",
    "What to know": "Notas",
    "CSV for Excel": "CSV para Excel",
    "JSON lines": "JSON Lines",
    "TSV, with tabs": "TSV, con tabulaciones",
    "{agent} looks at the tables": "{agent} está mirando las tablas",
    "In your own words": "Con tus palabras",
    "What do you want to know?": "¿Qué quieres saber?",
    "Your agent sees the tables and their rows, and uses your own account":
        "Tu agente ve las tablas y sus filas, y usa tu propia cuenta",
    "Ask {agent}": "Preguntar a {agent}",
    "Double-click a row to see all of it.": "Haz doble clic en una fila para verla entera.",
    "Without a value: {names}": "Sin valor: {names}",
    Columns: "Columnas",
    Name: "Nombre",
    Type: "Tipo",
    "About the file": "Sobre el archivo",
    Kind: "Tipo",
    Column: "Columna",
    Empty: "Vacíos",
    Different: "Distintos",
    Least: "Mínimo",
    Greatest: "Máximo",
    Mean: "Media",
    "over {n}": "más de {n}",
    "It has too many different values to count each of them": "Tiene demasiados valores distintos para contar cada uno",
    "No value is in it more than once": "Ningún valor aparece más de una vez",
    "Most frequent values of": "Valores más frecuentes de",
    "{agent} tries {question}": "{agent} prueba {question}",
    "It is a Feather file of the first version, which can't be read here":
        "Es un archivo Feather de la primera versión, que aquí no se puede leer",
    "Its numbers are written for another kind of processor, and can't be read here":
        "Sus números están escritos para otro tipo de procesador y aquí no se pueden leer",
    "Arrow stream": "Flujo de Arrow",
    "One of its columns has a type that isn't known here": "Una de sus columnas tiene un tipo que aquí no se conoce",
    "There is nothing in this file": "En este archivo no hay nada",
    "There are no tables in it": "No contiene tablas",
    "This is no {kind} file": "Esto no es un archivo {kind}",
    "This SQLite database is encrypted, or it is something else":
        "Esta base de datos SQLite está cifrada, o es otra cosa",
    "This is no SQLite database": "Esto no es una base de datos SQLite",
    "It is encrypted, so nothing in it can be read without its key":
        "Está cifrado, así que sin su clave no se puede leer nada",
    "Groups of rows": "Grupos de filas",
    "Written by": "Escrito por",
    "Its values are written in a way that can't be read here":
        "Sus valores están escritos de una forma que aquí no se puede leer",
    "“{name}” isn't shown. SQLite needs its extension {extension} for it":
        "“{name}” no se muestra. SQLite necesita para ella su extensión {extension}",
    "“{name}” can't be read. {reason}": "“{name}” no se puede leer. {reason}",
    Separator: "Separador",
    Encoding: "Codificación",
    "{n} lines above the table are left out": {
        one: "Se omite una línea que está encima de la tabla",
        other: "Se omiten {n} líneas que están encima de la tabla",
    },
    "The first line has no names, so the columns are called by their numbers":
        "La primera línea no tiene nombres, así que las columnas se llaman por su número",
    Tab: "Tabulación",
    Semicolon: "Punto y coma",
    "Vertical bar": "Barra vertical",
    Comma: "Coma",
    "This is no text, so there is no table in it": "Esto no es un texto, así que no contiene ninguna tabla",
    "It isn't JSON": "No es JSON",
    "{n} lines aren't JSON and are left out. The first one is line {line}": {
        one: "La línea {line} no es JSON y se omite",
        other: "{n} líneas no son JSON y se omiten. La primera es la línea {line}",
    },
    "Columns that no row at the beginning of the file has are missing here":
        "Aquí faltan las columnas que no aparecen en ninguna fila del principio del archivo",
    "Line {line} isn't JSON": "La línea {line} no es JSON",
    "More than one file has “{name}”. Say which one is meant, as in {example}":
        "Más de un archivo tiene “{name}”. Indica cuál quieres decir, como en {example}",
    "There is no table “{name}”. There are {names}": "No hay ninguna tabla “{name}”. Hay: {names}",
    "There is no table “{name}”, as the file has none":
        "No hay ninguna tabla “{name}”, porque el archivo no tiene ninguna",
    "There is no file “{file}” here. There are {names}": "Aquí no hay ningún archivo “{file}”. Hay: {names}",
    "The view “{name}” can't be read. {reason}": "La vista “{name}” no se puede leer. {reason}",
    "There is no function “{name}”. Is “{like}” meant?": "No hay ninguna función “{name}”. ¿Quieres decir “{like}”?",
    "There is no function “{name}”": "No hay ninguna función “{name}”",
    "{name} takes {n} values": { one: "{name} toma {n} valor", other: "{name} toma {n} valores" },
    "{name} takes {n} values or more": { one: "{name} toma {n} valor o más", other: "{name} toma {n} valores o más" },
    "{name} takes {least} to {most} values": "{name} toma de {least} a {most} valores",
    "{name} can't stand here. It is known only in SELECT, HAVING and ORDER BY":
        "{name} no puede ir aquí. Solo se conoce en SELECT, HAVING y ORDER BY",
    "Only {name} takes a *": "Solo {name} admite un *",
    "More than {n} parts stand in a row here": "Aquí hay más de {n} partes seguidas",
    "“{sign}” is missing at the end": "Falta “{sign}” al final",
    "“{sign}” is missing before “{found}”": "Falta “{sign}” antes de “{found}”",
    "A name is missing at the end": "Falta un nombre al final",
    "A name is missing before “{found}”": "Falta un nombre antes de “{found}”",
    "More than {n} parts stand in one another here": "Aquí hay más de {n} partes unas dentro de otras",
    "IN, LIKE or BETWEEN is missing at the end": "Falta IN, LIKE o BETWEEN al final",
    "IN, LIKE or BETWEEN is missing before “{found}”": "Falta IN, LIKE o BETWEEN antes de “{found}”",
    "{word} isn't there. LIKE and GLOB are": "{word} no existe aquí. Existen LIKE y GLOB",
    "There are BINARY, NOCASE and RTRIM behind COLLATE, and no “{name}”":
        "Detrás de COLLATE van BINARY, NOCASE y RTRIM, y no “{name}”",
    "Several values in brackets can stand only behind IN":
        "Varios valores entre paréntesis solo pueden ir detrás de IN",
    "Functions with OVER aren't there. GROUP BY and queries in FROM are":
        "No hay funciones con OVER. Hay GROUP BY y consultas en FROM",
    "A value is missing at the end": "Falta un valor al final",
    "A value is missing before “{found}”": "Falta un valor antes de “{found}”",
    "There are {n} values here, and {first} in the first brackets": {
        one: "Aquí hay {n} valor, y en los primeros paréntesis {first}",
        other: "Aquí hay {n} valores, y en los primeros paréntesis {first}",
    },
    "ON can use only the tables that it joins": "ON solo puede usar las tablas que une",
    "USING wants a column “{name}” on both sides": "USING necesita una columna “{name}” en ambos lados",
    "“{text}” is no JSON": "“{text}” no es JSON",
    "“{path}” is no path in JSON. One looks like {example}":
        "“{path}” no es una ruta de JSON. Una ruta es así: {example}",
    "More than one table has “{name}”. Say which one is meant, as in {example}":
        "Más de una tabla tiene “{name}”. Indica cuál quieres decir, como en {example}",
    "There is no column “{name}”, as FROM names no table":
        "No hay ninguna columna “{name}”, porque FROM no nombra ninguna tabla",
    "FROM names no “{table}”, but {names}": "FROM no nombra “{table}”, sino {names}",
    "There is no column “{name}”. A text stands between single quotes: '{name}'":
        "No hay ninguna columna “{name}”. Un texto va entre comillas simples: '{name}'",
    "There is no column “{name}”. There are {names}": "No hay ninguna columna “{name}”. Hay: {names}",
    "LIMIT and OFFSET take whole numbers": "LIMIT y OFFSET toman números enteros",
    "* stands for the columns of a table, and FROM names none":
        "* representa las columnas de una tabla, y FROM no nombra ninguna",
    "FROM names no “{table}”": "FROM no nombra “{table}”",
    "{number} means the column with this number, and there are {n}": {
        one: "{number} significa la columna con ese número, y solo hay una",
        other: "{number} significa la columna con ese número, y solo hay {n}",
    },
    "ESCAPE takes one character": "ESCAPE toma un solo carácter",
    "{word} would change the file, and files are only read here":
        "{word} cambiaría el archivo, y aquí los archivos solo se leen",
    "A question begins with SELECT, as in SELECT * FROM orders":
        "Una consulta empieza con SELECT, como en SELECT * FROM orders",
    "One question at a time: another one begins here": "Una consulta cada vez: aquí empieza otra",
    "The order is SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT":
        "El orden es SELECT, FROM, WHERE, GROUP BY, HAVING, ORDER BY, LIMIT",
    "“{found}” can't stand here": "“{found}” no puede ir aquí",
    "A comma or FROM is missing before “{found}”": "Falta una coma o FROM antes de “{found}”",
    "The name of a table is missing at the end": "Falta el nombre de una tabla al final",
    "The name of a table is missing before “{found}”": "Falta el nombre de una tabla antes de “{found}”",
    "“{name}” names another number of columns than its SELECT has, which is {n}":
        "“{name}” nombra un número de columnas distinto del de su SELECT, que es {n}",
    "This SELECT has {n} columns, and the first one has {first}": {
        one: "Este SELECT tiene {n} columna, y el primero tiene {first}",
        other: "Este SELECT tiene {n} columnas, y el primero tiene {first}",
    },
    "Behind UNION, ORDER BY takes a column of the answer. There are {names}":
        "Detrás de UNION, ORDER BY toma una columna de la respuesta. Hay: {names}",
    "A query that reads itself has no ORDER BY. Put it at the end of the question":
        "Una consulta que se lee a sí misma no lleva ORDER BY. Ponlo al final de toda la consulta",
    "This SELECT stands for one value, and it has {n} columns":
        "Este SELECT representa un solo valor, y tiene {n} columnas",
    "“{text}” is neither a number nor a name": "“{text}” no es ni un número ni un nombre",
    "A text stands between straight quotes, as in 'Berlin'": "Un texto va entre comillas rectas, como en 'Berlin'",
    "“{text}” stands for a value that is given later. Write the value itself":
        "“{text}” representa un valor que se da después. Escribe el valor mismo",
    "“{text}” means nothing here": "“{text}” no significa nada aquí",
    "What begins with {quote} here has no end": "Lo que empieza aquí con {quote} no tiene final",
    "Its values are packed with {name}, which can't be read here":
        "Sus valores están comprimidos con {name}, que aquí no se puede leer",
    "There isn't enough memory for so much at once. Ask with SQL for fewer rows or columns":
        "No hay memoria suficiente para tanto a la vez. Consulta con SQL menos filas o columnas",
    "While a program has this file open, its newest changes can stand in “{name}” and be missing here":
        "Mientras un programa tenga abierto este archivo, sus cambios más recientes pueden estar en “{name}” y faltar aquí",
    '“{word}” is a word of SQL. A name like that stands between "…"':
        '“{word}” es una palabra de SQL. Un nombre así va entre "…"',
    "“{name}” reads itself. It has to be a SELECT that begins, UNION ALL, and one that goes on":
        "“{name}” se lee a sí mismo. Tiene que ser un SELECT que empieza, UNION ALL y otro que continúa",
    "*, DISTINCT, ORDER BY and FILTER stand only in functions such as {example}":
        "*, DISTINCT, ORDER BY y FILTER solo van en funciones como {example}",
    "HAVING needs a GROUP BY or a function such as {example}":
        "HAVING necesita un GROUP BY o una función como {example}",
};
