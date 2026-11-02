// Todo el contenido sale de docs/MANUAL.md. Los datos que faltan en el manual
// están aquí como placeholders visibles: complétalos en este archivo.
export const PENDIENTE = {
  whatsapp: '', // número en formato internacional, p. ej. '59170000000'
  nombre: '[Nombre por confirmar]',
};

export const pilares = [
  { cita: 'Jn 15,5', titulo: 'Centralidad de Jesucristo' },
  { cita: 'Hb 13,8-9 · Tt 2,1 · 1Tm 4,16', titulo: 'Fidelidad a la doctrina católica y comunión con la Iglesia' },
  { cita: 'Mt 25,40', titulo: 'Contacto con la realidad del país y del mundo' },
  { cita: '1Tm 4,12-13', titulo: 'Jóvenes protagonistas con espíritu fraterno' },
];

// El orden coincide con los cinco pétalos del vitral (ver models.ts PETAL_COLORS).
export const areas = [
  {
    nombre: 'Catequesis de iniciación cristiana',
    texto: 'Charlas, jornadas y un retiro espiritual para recibir los sacramentos de iniciación y fortalecer la amistad con Cristo en comunidad.',
    meta: 'Abril a noviembre · inscripciones en marzo · certificado de bautismo o de nacimiento',
  },
  {
    nombre: 'Misiones Universitarias',
    texto: 'Capacitación y expansión de la PU: experiencias misioneras de voluntariado y servicio para crecer en espiritualidad, liderazgo y compromiso social.',
    meta: '“Vayamos, pues, por el mundo exhortando y enseñando” (AP 18)',
  },
  {
    nombre: 'Arte y Espiritualidad',
    texto: 'Talleres de baile, teatro y música que unen destreza y fe, con voluntariado en centros de ayuda y en las periferias de Tarija.',
    meta: 'Evangelización del arte y la cultura',
  },
  {
    nombre: 'Coro universitario',
    texto: 'Anima con la música las celebraciones de la comunidad y es un espacio para crecer en el talento, la voz y los instrumentos.',
    meta: '“Cantad al Señor un cántico nuevo” (Sal 96)',
  },
  {
    nombre: 'Comunidades',
    texto: 'JUFRA, Hermandad de San Roque, Hermandad de la Virgen de Chaguaya y Adoradores del Santísimo Sacramento.',
    meta: 'Semestral y anual · para toda la comunidad UAJMS (Hch 2,42-47)',
  },
];

export const horarios = [
  { que: 'Eucaristía', cuando: 'Viernes, 17:30' },
  { que: 'Confesiones', cuando: 'Media hora antes y después de cada misa' },
  { que: 'Oratorio abierto', cuando: 'Lunes a viernes, 8:30 a 19:00' },
  { que: 'Oficina de escucha', cuando: 'Lunes a viernes, 9:00 a 19:00' },
  { que: 'Tardes de oración y diálogo', cuando: 'Jueves, 16:30 · Campus' },
];

export const lugares = [
  'Oratorio universitario · Facultad de Ciencias y Tecnología',
  'Capilla universitaria · junto a los talleres',
  'Oficinas de la PU · Facultad de Ciencias y Tecnología',
];

export const cantico = [
  'Loado seas, mi Señor, por el hermano sol,',
  'por la hermana luna y las estrellas,',
  'por el hermano viento y por el aire,',
  'por la hermana agua, humilde y preciosa,',
  'por el hermano fuego, que alumbra la noche,',
  'por nuestra hermana la madre tierra.',
];

export const equipo = [
  'Director de la Pastoral Universitaria',
  'Capellán universitario',
  'Coordinador general',
  'Administración · Comunicación',
  'Equipo de servicios · Red de articulaciones',
];

export const red = [
  { nombre: 'Red de coordinación', texto: 'Autoridades, docentes y grupos estudiantiles' },
  { nombre: 'Fraternidad Universitaria Tarija', texto: 'Universidades del Obispado de Tarija' },
  { nombre: 'Fraternidad Universitaria Bolivia', texto: 'Conferencia Episcopal Boliviana' },
];

// Álbum: deja las fotos en public/album/ y escribe aquí el nombre (p. ej. 'retiro.jpg'). Sin foto se ve un marco de reserva.
export const album = [
  { foto: '', pie: 'Eucaristía de los viernes' },
  { foto: '', pie: 'Retiro espiritual' },
  { foto: '', pie: 'Misiones Universitarias' },
  { foto: '', pie: 'Coro universitario' },
  { foto: '', pie: 'Arte y Espiritualidad' },
  { foto: '', pie: 'Comunidades de la PU' },
  { foto: '', pie: 'Oratorio universitario' },
  { foto: '', pie: 'Hermano Sol y hermana Luna' },
];
