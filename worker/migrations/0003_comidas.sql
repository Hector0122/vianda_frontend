-- Lo que se comió y el agua. El id lo pone el celular: mandarlo dos veces no lo repite.
CREATE TABLE comidas (
  id TEXT PRIMARY KEY,
  fecha TEXT NOT NULL,                 -- 'YYYY-MM-DD', el día de la persona
  tipo TEXT NOT NULL CHECK (tipo IN ('comida', 'agua')),
  nombre TEXT NOT NULL,
  kcal INTEGER NOT NULL DEFAULT 0,
  ml INTEGER,                          -- solo el agua
  fuente TEXT NOT NULL,                -- de dónde salieron las calorías (src/comidas.ts)
  cocine TEXT,                         -- la receta, si la hizo entonces: eso también está en Vital
  creada_en TEXT NOT NULL
);
CREATE INDEX comidas_fecha ON comidas (fecha);

-- Productos por código de barras: los de Open Food Facts ya vistos y los que la persona dio de alta.
CREATE TABLE codigos (
  codigo TEXT PRIMARY KEY,
  datos TEXT NOT NULL,
  propio INTEGER NOT NULL DEFAULT 0,
  visto_en TEXT NOT NULL
);

-- A qué alimento de la tabla (src/alimentos.ts) equivale algo que no está, según la IA. NULL: a ninguno.
CREATE TABLE equivalencias (
  clave TEXT PRIMARY KEY,
  alimento TEXT,
  gramos REAL
);

-- Lo que falta decirle a Vital ("hice tal receta", o que se borró). Se vacía al mandarlo.
CREATE TABLE avisos_vital (
  ref TEXT PRIMARY KEY,
  datos TEXT NOT NULL
);
