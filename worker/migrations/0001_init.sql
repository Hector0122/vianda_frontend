-- Una sola persona: sin usuarios.
CREATE TABLE productos (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL,
  clave TEXT NOT NULL UNIQUE, -- nombre normalizado (src/productos.ts): evita "Jamon" y "Jamón"
  grupo TEXT NOT NULL CHECK (grupo IN ('proteina', 'verdura', 'energia', 'extra', 'ocasional', 'hogar')),
  hay INTEGER NOT NULL CHECK (hay IN (0, 1)) -- 0 = lista del mandado
);

CREATE TABLE recetas (
  id TEXT PRIMARY KEY,
  datos TEXT NOT NULL, -- JSON de Receta (src/recetas.ts)
  creada_en TEXT NOT NULL
);

CREATE TABLE perfil (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  datos TEXT NOT NULL -- JSON de Perfil (src/porciones.ts)
);
