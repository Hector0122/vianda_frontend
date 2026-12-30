// Calorías por 100 g de lo que se come y cocina en casa. De aquí salen todas las cuentas; la IA
// solo dice a cuál de estos se parece algo que no está (src/calorias.ts).
//
// Fuente: USDA (dominio público). Listas de energía de "National Nutrient Database for Standard
// Reference" (SR Legacy 2018 y SR20) y el boletín "Nutritive Value of Foods" (HG-72), que también
// dan el peso de las medidas caseras. Queso Oaxaca, queso panela y Maruchan son de Open Food Facts.
// Chorizo, granola, cereal, pay, vainilla y polvo para hornear, y lo que pesan las piezas mexicanas
// (bolillo, lata de atún) y la palma, son valores típicos.
// También lo usa la PWA (../../web), para buscar sin señal: nada de Worker aquí.
import { normalizar } from './normalizar'

export interface Alimento {
  id: string
  nombre: string
  /** kcal por 100 g; en la carne, ya cocida. */
  kcal: number
  /** Gramos de cada medida. De `taza` salen cucharada y cucharadita si no vienen. */
  g: Partial<Record<Medida, number>>
  /** Otros nombres, ya normalizados. */
  alias: string[]
  /** Carne: 100 g crudos quedan en unos 75 g cocidos. */
  carne?: true
  /** Se toma: sus medidas se dicen en ml. */
  bebida?: true
}

export const MEDIDAS = ['pieza', 'rebanada', 'taza', 'cucharada', 'cucharadita', 'vaso', 'lata', 'botella', 'bolsa', 'palma', 'hoja', 'diente'] as const
export type Medida = (typeof MEDIDAS)[number]

type Extra = { carne?: true; bebida?: true }
const a = (id: string, nombre: string, kcal: number, g: Alimento['g'], alias = '', extra: Extra = {}): Alimento => ({
  id, nombre, kcal, g, alias: [normalizar(nombre), ...alias.split('|').filter(Boolean)], ...extra,
})
const c = (id: string, nombre: string, kcal: number, g: Alimento['g'], alias = '') => a(id, nombre, kcal, { palma: 100, ...g }, alias, { carne: true })
const b = (id: string, nombre: string, kcal: number, g: Alimento['g'], alias = '') => a(id, nombre, kcal, { vaso: 250, taza: 245, ...g }, alias, { bebida: true })

export const ALIMENTOS: Alimento[] = [
  // Huevo, carne y pescado
  a('huevo', 'Huevo', 144, { pieza: 50 }, 'huevos|huevo duro|huevo cocido'),
  a('clara', 'Clara de huevo', 52, { pieza: 33, taza: 243 }, 'claras|clara'),
  a('huevo-frito', 'Huevo frito', 196, { pieza: 46 }, 'huevos estrellados|huevo estrellado|huevos fritos'),
  a('huevo-revuelto', 'Huevo revuelto', 166, { pieza: 61, taza: 220 }, 'huevos revueltos|omelet'),
  c('pechuga', 'Pechuga de pollo', 165, { pieza: 172, taza: 140 }, 'pollo|pechuga|pollo asado|pollo cocido|milanesa pollo|filete pollo'),
  c('muslo', 'Muslo o pierna de pollo', 209, { pieza: 52, taza: 140 }, 'muslo|muslos|pierna pollo|piernas pollo|muslo pollo'),
  c('pollo-frito', 'Pollo frito', 260, { pieza: 85 }, 'pollo empanizado|pollo empanizado frito|nuggets|kfc'),
  c('alitas', 'Alitas de pollo', 324, { pieza: 49 }, 'alita|alitas'),
  c('molida', 'Carne molida de res', 271, { taza: 135 }, 'carne molida|molida|molida res|albondigas'),
  c('bistec', 'Bistec o carne asada', 224, {}, 'bistec|bistec res|res|carne|carne asada|arrachera|carne res|milanesa|milanesa res|filete res'),
  c('res-guisada', 'Carne de res guisada o deshebrada', 247, { taza: 135 }, 'deshebrada|carne deshebrada|barbacoa|birria|falda'),
  c('puerco', 'Carne de puerco', 209, { taza: 135, pieza: 85 }, 'cerdo|puerco|chuleta|chuletas|chuleta puerco|lomo cerdo|carne puerco|carne cerdo|pastor|carne pastor'),
  c('carnitas', 'Carnitas', 269, { taza: 135 }, ''),
  c('costilla', 'Costilla de puerco', 396, {}, 'costilla|costillas|costillas cerdo'),
  a('jamon', 'Jamón', 162, { rebanada: 28, pieza: 28 }, 'jamon pierna'),
  a('jamon-pavo', 'Jamón de pavo o pechuga de pavo', 110, { rebanada: 28, pieza: 28 }, 'jamon pavo|pechuga pavo'),
  a('salchicha', 'Salchicha', 304, { pieza: 45 }, 'salchichas|salchicha asar'),
  a('tocino', 'Tocino', 542, { rebanada: 6.3, pieza: 6.3 }, ''),
  a('chorizo', 'Chorizo', 455, { pieza: 60, taza: 135 }, ''),
  a('atun', 'Atún en agua', 116, { lata: 100, taza: 154, palma: 100 }, 'atun|lata atun|atun lata'),
  a('atun-aceite', 'Atún en aceite', 198, { lata: 100, taza: 146, palma: 100 }, ''),
  a('sardina', 'Sardina', 208, { lata: 120, pieza: 25, palma: 100 }, 'sardinas'),
  c('pescado', 'Filete de pescado', 105, { pieza: 100 }, 'pescado|filete|tilapia|filete tilapia|bacalao|mojarra'),
  c('pescado-frito', 'Pescado empanizado', 232, { pieza: 91 }, 'pescado frito|filete empanizado'),
  c('salmon', 'Salmón', 216, { pieza: 155 }, ''),
  c('camaron', 'Camarón', 99, { taza: 145, pieza: 7 }, 'camarones'),
  // Lácteos
  b('leche', 'Leche entera', 61, {}, 'leche'),
  b('leche-light', 'Leche light o descremada', 42, {}, 'leche light|leche descremada|leche deslactosada light'),
  b('leche-chocolate', 'Leche con chocolate', 83, {}, 'chocomilk|chocolate leche|choco milk'),
  a('yogur', 'Yogur natural', 61, { taza: 227, pieza: 125, vaso: 227 }, 'yogurt|yogur|yogurt natural|yogurt griego'),
  a('yogur-fruta', 'Yogur con fruta', 102, { taza: 227, pieza: 125, vaso: 227 }, 'yogurt fruta|yogurt fresa|yoghurt bebible'),
  a('crema', 'Crema', 198, { taza: 230, cucharada: 15 }, 'crema acida|media crema'),
  a('mantequilla', 'Mantequilla', 717, { cucharada: 14, taza: 227 }, 'margarina'),
  a('queso-fundir', 'Queso para quesadillas', 374, { rebanada: 28, taza: 113, pieza: 28, palma: 100 }, 'queso quesadillas|queso chihuahua|queso monterrey|queso monterey|queso manchego|queso gouda|queso|queso rallado'),
  a('queso-oaxaca', 'Queso Oaxaca', 275, { taza: 113, rebanada: 28, palma: 100 }, 'queso oaxaca|quesillo|queso mozzarella|mozzarella'),
  a('queso-panela', 'Queso panela', 256, { taza: 130, rebanada: 28, palma: 100 }, 'queso panela|panela'),
  a('queso-fresco', 'Queso fresco', 265, { taza: 150, cucharada: 9, rebanada: 28, palma: 100 }, 'queso cotija|queso feta|queso ranchero'),
  a('queso-amarillo', 'Queso amarillo', 366, { rebanada: 21, pieza: 21 }, 'queso americano|queso cheddar|cheddar'),
  a('queso-crema', 'Queso crema', 350, { cucharada: 14.5, taza: 232 }, 'philadelphia'),
  a('requeson', 'Requesón o queso cottage', 98, { taza: 225 }, 'queso cottage|cottage|requeson'),
  a('parmesano', 'Queso parmesano', 420, { cucharada: 5, taza: 100 }, 'parmesano'),
  a('helado', 'Helado', 207, { taza: 132, pieza: 66 }, 'nieve|helado vainilla|paleta helada crema'),
  // Tortillas, pan, arroz, pasta
  a('tortilla-maiz', 'Tortilla de maíz', 218, { pieza: 26 }, 'tortilla|tortillas|tortillas maiz'),
  a('tortilla-harina', 'Tortilla de harina', 312, { pieza: 32 }, 'tortillas harina'),
  a('tostada', 'Tostada', 466, { pieza: 13.3 }, 'tostadas|tostadas maiz'),
  a('totopos', 'Totopos o nachos', 495, { taza: 30, bolsa: 60, pieza: 2, cucharada: 4 }, 'totopos|nachos|doritos|tostitos|tortilla chips'),
  a('bolillo', 'Bolillo', 276, { pieza: 65 }, 'telera|birote|baguette|pan torta'),
  a('pan-blanco', 'Pan de caja', 268, { rebanada: 26, pieza: 26 }, 'pan bimbo|pan|pan blanco|pan molde|pan caja|pan tostado'),
  a('pan-integral', 'Pan integral', 253, { rebanada: 32, pieza: 32 }, 'pan integral|pan multigrano'),
  a('pan-hamburguesa', 'Pan de hamburguesa o de hot dog', 279, { pieza: 43 }, 'medias noches|media noche|bollo'),
  a('pan-molido', 'Pan molido', 395, { taza: 108 }, ''),
  a('crutones', 'Crutones', 465, { taza: 40, cucharada: 2.5 }, 'croutons'),
  a('pan-dulce', 'Pan dulce', 367, { pieza: 63 }, 'concha|conchas|cuernito|pan dulce concha'),
  a('dona', 'Dona', 398, { pieza: 60 }, 'donas'),
  a('hotcakes', 'Hot cakes', 227, { pieza: 38 }, 'hot cake|hotcake|panqueques'),
  a('arroz', 'Arroz cocido', 130, { taza: 158, palma: 100 }, 'arroz|arroz precocido|arroz blanco|arroz rojo'),
  a('arroz-crudo', 'Arroz crudo', 365, { taza: 185 }, ''),
  a('pasta', 'Pasta cocida', 158, { taza: 140 }, 'pasta|espagueti|macarrones|fideo|fideos'),
  a('pasta-cruda', 'Pasta cruda', 371, { taza: 100, bolsa: 200 }, 'sopa coditos|coditos|sopa pasta|sopa fideo cruda'),
  a('maruchan', 'Sopa instantánea (Maruchan)', 434, { pieza: 64, vaso: 64, bolsa: 85 }, 'maruchan|sopa instantanea|ramen|cup noodles|nissin'),
  a('avena', 'Avena (hojuelas)', 379, { taza: 81 }, 'avena|hojuelas avena'),
  a('avena-cocida', 'Avena cocida', 62, { taza: 234 }, ''),
  a('cereal', 'Cereal de caja', 380, { taza: 30 }, 'corn flakes|zucaritas|cereal|choco krispis|froot loops'),
  a('granola', 'Granola', 450, { taza: 110 }, ''),
  a('harina', 'Harina de trigo', 364, { taza: 125 }, 'harina|harina hot cakes'),
  a('masa', 'Harina de maíz', 363, { taza: 114 }, 'maseca|harina maiz|masa'),
  a('elote', 'Elote', 108, { pieza: 77, taza: 164, lata: 220 }, 'elotes|granos elote|maiz|elote grano|lata elote'),
  a('papa', 'Papa cocida', 86, { pieza: 135, taza: 156 }, 'papa|papas|papa horno|papas horno'),
  a('pure-papa', 'Puré de papa', 97, { taza: 210 }, 'pure papa|pure'),
  a('papas-francesa', 'Papas a la francesa', 319, { pieza: 5, taza: 60, bolsa: 134 }, 'papas fritas|papas francesa'),
  a('camote', 'Camote', 90, { pieza: 146, taza: 200 }, ''),
  // Frijoles y semillas
  a('frijoles', 'Frijoles cocidos', 143, { taza: 171, lata: 250, palma: 100 }, 'frijoles|frijol|frijoles negros|frijoles olla'),
  a('frijoles-refritos', 'Frijoles refritos', 94, { taza: 252, lata: 430 }, 'refritos|frijoles refritos lata'),
  a('lentejas', 'Lentejas cocidas', 116, { taza: 198 }, 'lentejas|lenteja'),
  a('garbanzo', 'Garbanzos cocidos', 164, { taza: 164 }, 'garbanzo|garbanzos'),
  a('crema-cacahuate', 'Crema de cacahuate', 588, { cucharada: 16, taza: 258 }, 'mantequilla cacahuate'),
  a('cacahuates', 'Cacahuates', 587, { taza: 146, bolsa: 40, cucharada: 9 }, 'cacahuate'),
  a('almendras', 'Almendras', 575, { taza: 138, pieza: 1.2 }, 'almendra'),
  a('nuez', 'Nuez', 672, { taza: 100, pieza: 3 }, 'nueces|nuez nogal'),
  a('pepitas', 'Pepitas de calabaza', 574, { taza: 118, cucharada: 8 }, 'pepitas'),
  a('semillas-girasol', 'Semillas de girasol', 582, { taza: 134, cucharada: 9 }, 'semillas'),
  // Grasas, salsas y dulces de cocina
  a('aceite', 'Aceite', 884, { cucharada: 14, taza: 218 }, 'aceite oliva|aceite vegetal|aceite spray'),
  a('manteca', 'Manteca', 902, { cucharada: 13, taza: 205 }, ''),
  a('mayonesa', 'Mayonesa', 680, { cucharada: 13.8, taza: 220 }, ''),
  a('ranch', 'Aderezo ranch o cremoso', 430, { cucharada: 15, taza: 240 }, 'aderezo|aderezo ranch|aderezo cesar|aderezo mil islas'),
  a('salsa-queso', 'Queso para nachos', 174, { cucharada: 16, taza: 252 }, 'aderezo nachos|aderezo para nachos|queso nachos|queso liquido'),
  a('catsup', 'Catsup', 101, { cucharada: 15, taza: 240 }, 'ketchup'),
  a('mostaza', 'Mostaza', 60, { cucharada: 15, cucharadita: 5 }, ''),
  a('salsa', 'Salsa roja o verde', 29, { cucharada: 16, taza: 259 }, 'salsa verde|salsa roja|salsa tatemada|salsa|salsa mexicana|pico gallo'),
  a('salsa-picante', 'Salsa picante', 12, { cucharadita: 4.7, cucharada: 15 }, 'salsa valentina|valentina|salsa botella|tabasco|salsa bufalo|salsa huichol'),
  a('soya', 'Salsa de soya', 53, { cucharada: 16 }, 'salsa soya'),
  a('salsa-tomate', 'Puré o salsa de tomate', 24, { taza: 245, lata: 210 }, 'pure tomate|salsa tomate|pasta tomate'),
  a('bbq', 'Salsa BBQ', 150, { cucharada: 16 }, 'salsa bbq|barbecue|salsa barbecue'),
  a('azucar', 'Azúcar', 387, { cucharada: 12.6, cucharadita: 4.2, taza: 200 }, ''),
  a('miel', 'Miel', 304, { cucharada: 21, taza: 339 }, 'miel abeja|jarabe maple|miel maple'),
  a('mermelada', 'Mermelada', 278, { cucharada: 20 }, ''),
  a('lechera', 'Leche condensada', 321, { cucharada: 19, taza: 306 }, 'lechera|leche condensada'),
  a('leche-evaporada', 'Leche evaporada', 135, { taza: 252, lata: 360, cucharada: 16 }, 'leche evaporada|leche clavel'),
  a('cajeta', 'Cajeta o jarabe de chocolate', 315, { cucharada: 19 }, 'cajeta|jarabe chocolate|chocolate liquido'),
  a('nutella', 'Crema de avellana', 538, { cucharada: 18.5 }, 'nutella'),
  a('cocoa', 'Cocoa en polvo', 228, { cucharada: 5.4 }, 'cacao|cocoa'),
  a('chocolate-polvo', 'Chocolate en polvo', 400, { cucharada: 11 }, 'choco milk polvo|nesquik|chocolate polvo'),
  a('polvo-hornear', 'Polvo para hornear', 53, { cucharadita: 4.6, cucharada: 14 }, 'royal|levadura'),
  a('vainilla', 'Vainilla', 288, { cucharadita: 4.2, cucharada: 13 }, 'extracto vainilla'),
  a('gelatina', 'Gelatina', 62, { taza: 270, pieza: 135, vaso: 270 }, 'gelatina|gelatina agua'),
  a('gelatina-polvo', 'Gelatina en polvo', 381, { bolsa: 140, cucharada: 12 }, 'polvo gelatina'),
  a('especias', 'Sal y especias', 0, { cucharadita: 5, cucharada: 15 }, 'sal|pimienta|tajin|especias|oregano|comino|canela|ajo polvo|cebolla polvo|chile polvo|paprika|consome|consome pollo|knorr|vinagre|laurel|perejil|cilantro|epazote|bicarbonato|hierbas|sazonador'),
  // Verdura
  a('verduras-lata', 'Verduras mixtas', 49, { taza: 163, lata: 225 }, 'lata verduras|verduras|verdura|verduras lata|ensalada campesina|verduras congeladas'),
  a('ensalada', 'Ensalada verde', 17, { taza: 55 }, 'ensalada'),
  a('lechuga', 'Lechuga', 15, { taza: 55, hoja: 10, pieza: 500 }, ''),
  a('jitomate', 'Jitomate', 18, { pieza: 123, taza: 180, rebanada: 20 }, 'tomate|jitomates|tomates|tomate cherry'),
  a('tomatillo', 'Tomate verde', 32, { pieza: 34, taza: 132 }, 'tomatillo|tomates verdes'),
  a('cebolla', 'Cebolla', 40, { pieza: 110, taza: 160, rebanada: 14 }, 'cebollas|cebolla morada'),
  a('ajo', 'Ajo', 149, { diente: 3, pieza: 3, cucharadita: 2.8 }, 'dientes ajo|diente ajo'),
  a('zanahoria', 'Zanahoria', 41, { pieza: 61, taza: 128 }, 'zanahorias'),
  a('pepino', 'Pepino', 15, { pieza: 301, taza: 104, rebanada: 7 }, 'pepinos'),
  a('calabacita', 'Calabacita', 16, { pieza: 196, taza: 113 }, 'calabacitas|calabaza'),
  a('brocoli', 'Brócoli', 34, { taza: 88, pieza: 151 }, ''),
  a('coliflor', 'Coliflor', 25, { taza: 100 }, ''),
  a('espinaca', 'Espinaca', 23, { taza: 30, hoja: 10 }, 'espinacas|acelga|acelgas|kale'),
  a('nopal', 'Nopal', 16, { taza: 86, pieza: 90 }, 'nopales|nopalitos'),
  a('repollo', 'Repollo', 25, { taza: 70 }, 'col'),
  a('ejote', 'Ejotes', 31, { taza: 125, lata: 225 }, 'ejotes'),
  a('chicharo', 'Chícharos', 78, { taza: 160, lata: 225, cucharada: 10 }, 'chicharos'),
  a('champinon', 'Champiñones', 22, { taza: 70, pieza: 18, lata: 130 }, 'champinones|hongos'),
  a('pimiento', 'Pimiento', 26, { pieza: 119, taza: 149 }, 'pimientos|pimiento morron|morron'),
  a('chile', 'Chile fresco', 40, { pieza: 14, taza: 90 }, 'chiles|chile serrano|chile jalapeno|jalapeno|jalapenos|rajas'),
  a('chile-poblano', 'Chile poblano', 20, { pieza: 119 }, 'poblano|chiles poblanos'),
  a('apio', 'Apio', 16, { pieza: 40, taza: 101 }, ''),
  a('betabel', 'Betabel', 43, { taza: 136, pieza: 82 }, ''),
  a('jicama', 'Jícama', 38, { taza: 120 }, ''),
  a('chayote', 'Chayote', 19, { pieza: 203, taza: 132 }, ''),
  a('aguacate', 'Aguacate', 166, { pieza: 136, taza: 150, rebanada: 15, cucharada: 15 }, 'aguacates|guacamole'),
  a('aceitunas', 'Aceitunas', 115, { pieza: 4.4, cucharada: 8.4 }, 'aceituna'),
  // Fruta
  a('manzana', 'Manzana', 57, { pieza: 138, taza: 110 }, 'manzanas'),
  a('platano', 'Plátano', 92, { pieza: 118, taza: 150 }, 'platanos|banana'),
  a('platano-macho', 'Plátano macho', 122, { pieza: 179, taza: 154 }, 'platanos machos'),
  a('naranja', 'Naranja', 47, { pieza: 131, taza: 180 }, 'naranjas|toronja'),
  a('mandarina', 'Mandarina', 53, { pieza: 84, taza: 195 }, 'mandarinas'),
  a('limon', 'Limón', 26, { pieza: 38, cucharada: 15, taza: 244 }, 'limones|jugo limon'),
  a('fresa', 'Fresas', 32, { pieza: 12, taza: 166 }, 'fresas|frutos rojos|moras|zarzamora|frambuesa'),
  a('uva', 'Uvas', 71, { pieza: 5, taza: 160 }, 'uvas'),
  a('mango', 'Mango', 60, { pieza: 207, taza: 165 }, 'mangos'),
  a('papaya', 'Papaya', 43, { taza: 145, rebanada: 150 }, ''),
  a('pina', 'Piña', 50, { taza: 155, rebanada: 84 }, ''),
  a('sandia', 'Sandía', 32, { taza: 152, rebanada: 286 }, ''),
  a('melon', 'Melón', 35, { taza: 160, rebanada: 69 }, ''),
  a('pera', 'Pera', 57, { pieza: 166, taza: 140 }, 'peras'),
  a('durazno', 'Durazno', 43, { pieza: 98, taza: 170 }, 'duraznos'),
  a('guayaba', 'Guayaba', 68, { pieza: 55, taza: 165 }, 'guayabas'),
  a('kiwi', 'Kiwi', 61, { pieza: 76, taza: 180 }, 'kiwis'),
  a('pasas', 'Pasas', 300, { taza: 145, cucharada: 9 }, ''),
  // Antojos
  a('papitas', 'Papitas de bolsa', 547, { bolsa: 45, taza: 25 }, 'sabritas|papas bolsa|ruffles|pringles'),
  a('churritos', 'Frituras de maíz o queso', 557, { bolsa: 45, taza: 30 }, 'cheetos|fritos|takis|churritos|chicharrones|frituras'),
  a('palomitas', 'Palomitas', 450, { taza: 9, bolsa: 80 }, 'palomitas maiz'),
  a('galletas-dulces', 'Galletas dulces', 480, { pieza: 12 }, 'galleta|galletas|oreo|galletas chocolate|galletas marias|emperador'),
  a('galletas-saladas', 'Galletas saladas', 425, { pieza: 3 }, 'saladitas|galletas soda|ritz'),
  a('pastel', 'Pastel', 370, { rebanada: 95, pieza: 64 }, 'rebanada pastel|gansito|pinguinos|panque|cupcake|panquecito'),
  a('brownie', 'Brownie', 405, { pieza: 56 }, ''),
  a('pay', 'Pay', 290, { rebanada: 120, pieza: 120 }, 'pay queso|pay manzana|cheesecake'),
  a('flan', 'Flan o pudín', 142, { taza: 270, pieza: 113 }, 'pudin|arroz leche'),
  a('chocolate', 'Chocolate', 534, { pieza: 44, rebanada: 10 }, 'barra chocolate|carlos v|hersheys|chocolates'),
  a('chocolate-relleno', 'Chocolate relleno (Snickers, Milky Way)', 475, { pieza: 57 }, 'snickers|milky way|kit kat|bubulubu'),
  a('dulces', 'Dulces o gomitas', 396, { pieza: 6, bolsa: 50 }, 'dulce|gomitas|caramelo|paleta'),
  a('barra-granola', 'Barra de granola', 420, { pieza: 28 }, 'barrita|barra cereal|barritas'),
  // Comida hecha
  a('hamburguesa', 'Hamburguesa', 235, { pieza: 218 }, ''),
  a('hamburguesa-queso', 'Hamburguesa con queso', 206, { pieza: 219 }, 'cheeseburger'),
  a('hotdog', 'Hot dog', 247, { pieza: 98 }, 'hot dog|hotdog|jocho'),
  a('pizza', 'Pizza', 276, { rebanada: 106, pieza: 106 }, 'pizza pepperoni|rebanada pizza'),
  a('burrito', 'Burrito de carne con frijoles', 220, { pieza: 115 }, 'burrito|burritos|burrito carne'),
  a('burrito-frijol', 'Burrito de frijoles con queso', 203, { pieza: 93 }, 'burrito frijoles'),
  a('nachos-queso', 'Nachos con queso', 306, { pieza: 16, taza: 113 }, ''),
  a('sopa-pollo', 'Caldo o sopa de pollo', 30, { taza: 241 }, 'caldo pollo|sopa pollo|sopa verduras|caldo'),
  a('ensalada-papa', 'Ensalada de papa', 143, { taza: 250 }, 'ensalada rusa'),
  // Bebidas
  a('agua', 'Agua', 0, { vaso: 250, taza: 240, botella: 500 }, 'agua natural|hielo|agua mineral', { bebida: true }),
  b('refresco', 'Refresco', 41, { lata: 355, botella: 600 }, 'soda|coca|coca cola|pepsi|sprite|fanta|refrescos|sodas|squirt|soda lata|jarritos'),
  b('refresco-light', 'Refresco sin azúcar', 1, { lata: 355, botella: 600 }, 'coca light|coca zero|coca cola zero|refresco light|soda light|refresco dieta|coca sin azucar'),
  b('jugo', 'Jugo de naranja', 45, { botella: 500 }, 'jugo|jugo naranja|jugo fruta'),
  b('agua-sabor', 'Agua de sabor o limonada', 42, { botella: 600 }, 'limonada|agua fresca|agua jamaica|horchata|te helado|agua sabor|naranjada'),
  b('cafe', 'Café solo', 2, {}, 'cafe|cafe negro|americano|cafe americano|espresso'),
  b('te', 'Té sin azúcar', 1, {}, 'te|te limon|te manzanilla|te verde'),
  b('cerveza', 'Cerveza', 41, { lata: 355, botella: 355 }, 'chela|cheve|caguama'),
  b('cerveza-light', 'Cerveza light', 28, { lata: 355, botella: 355 }, ''),
  b('vino', 'Vino', 72, { vaso: 150 }, 'vino tinto|vino blanco|copa vino'),
  a('tequila', 'Tequila, ron o whisky', 231, { pieza: 42, vaso: 42 }, 'tequila|ron|whisky|vodka|mezcal|caballito|shot', { bebida: true }),
  b('energetica', 'Bebida energética', 44, { lata: 473 }, 'monster|red bull|energizante'),
  b('malteada', 'Malteada', 119, { vaso: 300 }, 'licuado chocolate|frappe'),
]

// Platillos de la calle y de la casa: la suma de lo que suelen llevar, con lo de arriba. [id, gramos]
const armar = (id: string, nombre: string, partes: [string, number][], alias: string): Alimento => {
  const peso = partes.reduce((n, [, g]) => n + g, 0)
  const kcal = partes.reduce((n, [parte, g]) => n + (ALIMENTOS.find((x) => x.id === parte)!.kcal * g) / 100, 0)
  return a(id, nombre, Math.round((kcal / peso) * 100), { pieza: peso }, alias)
}
ALIMENTOS.push(
  armar('taco', 'Taco de carne', [['tortilla-maiz', 26], ['bistec', 45], ['cebolla', 10], ['salsa', 10], ['aguacate', 10]], 'taco|tacos|taco asada|tacos asada|taco adobada|tacos adobada|taco pastor|tacos pastor|taco birria|tacos birria'),
  armar('taco-pescado', 'Taco de pescado o camarón', [['tortilla-maiz', 26], ['pescado-frito', 60], ['repollo', 20], ['crema', 10], ['salsa', 10]], 'tacos pescado|taco pescado|taco camaron|tacos camaron'),
  armar('quesadilla', 'Quesadilla', [['tortilla-harina', 32], ['queso-fundir', 30]], 'quesadillas|quesadilla harina'),
  armar('torta', 'Torta de jamón y queso', [['bolillo', 65], ['jamon', 56], ['queso-fresco', 28], ['mayonesa', 10], ['aguacate', 25], ['jitomate', 30]], 'torta|tortas|torta jamon'),
  armar('sandwich', 'Sándwich de jamón y queso', [['pan-blanco', 52], ['jamon', 28], ['queso-amarillo', 21], ['mayonesa', 7], ['jitomate', 20]], 'sandwich|sandwiches|sandwich jamon|emparedado'),
  armar('chilaquiles', 'Plato de chilaquiles', [['totopos', 60], ['salsa', 120], ['queso-fresco', 25], ['crema', 25]], 'chilaquiles'),
  armar('mollete', 'Mollete', [['bolillo', 33], ['frijoles-refritos', 50], ['queso-fundir', 25], ['salsa', 15]], 'molletes'),
  armar('burrito-mediano', 'Burrito grande de carne', [['tortilla-harina', 70], ['bistec', 90], ['frijoles-refritos', 60], ['queso-fundir', 20], ['salsa', 20]], 'burrito grande|burrito asada'),
)

const porId = new Map(ALIMENTOS.map((x) => [x.id, x]))
export const alimento = (id: string) => porId.get(id)

const porAlias = new Map<string, Alimento>()
for (const x of ALIMENTOS) for (const n of x.alias) if (!porAlias.has(n)) porAlias.set(n, x)

const singular = (p: string) => (p.length > 4 ? p.replace(/(?<=[^aeiou])es$|s$/, '') : p)
const sencillo = (s: string) => s.split(' ').map(singular).join(' ')
const porAliasSencillo = new Map<string, Alimento>()
for (const [n, x] of porAlias) if (!porAliasSencillo.has(sencillo(n))) porAliasSencillo.set(sencillo(n), x)

// Palabras que no cambian qué es: "zanahorias ralladas", "huevo grande".
const DE_MAS = /\b(fresc[oa]s?|grandes?|chic[oa]s?|median[oa]s?|picad[oa]s?|rallad[oa]s?|cocid[oa]s?|crud[oa]s?|asad[oa]s?|madur[oa]s?|natural(es)?|enter[oa]s?|molid[oa]s?|precocid[oa]s?|congelad[oa]s?|en|al|la|el|con|sin|horno|lata)\b/g

/** El alimento de la tabla que se llama así, o null. Solo nombres completos: "queso crema" no es "crema". */
export function reconocer(nombre: string): Alimento | null {
  const n = normalizar(nombre)
  const corto = n.replace(DE_MAS, ' ').replace(/\s+/g, ' ').trim()
  return porAlias.get(n) ?? porAliasSencillo.get(sencillo(n)) ?? (corto ? (porAliasSencillo.get(sencillo(corto)) ?? null) : null)
}

/** Para la búsqueda mientras se escribe: primero lo que empieza igual, luego lo que lo contiene. */
export function sugerir(texto: string, max = 6): Alimento[] {
  const n = sencillo(normalizar(texto))
  if (n.length < 2) return []
  const puntos = (x: Alimento) => {
    const nombres = x.alias.map(sencillo)
    if (nombres.includes(n)) return 4
    if (sencillo(normalizar(x.nombre)).startsWith(n)) return 3
    if (nombres.some((s) => s.startsWith(n))) return 2
    return nombres.some((s) => ` ${s}`.includes(` ${n}`)) ? 1 : 0
  }
  return ALIMENTOS.map((x) => ({ x, p: puntos(x) }))
    .filter((r) => r.p && r.x.id !== 'especias')
    .sort((p, q) => q.p - p.p)
    .slice(0, max)
    .map((r) => r.x)
}

/** A qué se parece un producto por su nombre completo: "Sauce Valentina" → salsa picante. Primero lo más específico. */
export function parecidos(nombre: string, max = 4): Alimento[] {
  const n = ` ${sencillo(normalizar(nombre))} `
  const largo = (x: Alimento) => Math.max(0, ...x.alias.map(sencillo).filter((s) => n.includes(` ${s} `)).map((s) => s.length))
  return ALIMENTOS.map((x) => ({ x, l: largo(x) }))
    .filter((r) => r.l && r.x.id !== 'especias')
    .sort((p, q) => q.l - p.l)
    .slice(0, max)
    .map((r) => r.x)
}

/** Gramos de una medida, o null si no se sabe para ese alimento. */
export function gramosDe(x: Alimento, m: Medida): number | null {
  if (x.g[m] !== undefined) return x.g[m]!
  if (m === 'cucharada') return x.g.taza ? x.g.taza / 16 : null
  if (m === 'cucharadita') return x.g.cucharada ? x.g.cucharada / 3 : x.g.taza ? x.g.taza / 48 : null
  if (m === 'vaso') return x.g.taza ?? null
  return null
}
