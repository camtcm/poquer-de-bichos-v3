export const BICHOS = [
  { id: "arana",      nombre: "Araña",      plural: "arañas" },
  { id: "cucaracha",  nombre: "Cucaracha",  plural: "cucarachas" },
  { id: "sapo",       nombre: "Sapo",       plural: "sapos" },
  { id: "mosca",      nombre: "Mosca",      plural: "moscas" },
  { id: "rata",       nombre: "Rata",       plural: "ratas" },
  { id: "escorpion",  nombre: "Escorpión",  plural: "escorpiones" },
  { id: "murcielago", nombre: "Murciélago", plural: "murciélagos" },
  { id: "chinche",    nombre: "Chinche",    plural: "chinches" },
];

export function bicho(id) {
  return BICHOS.find((b) => b.id === id);
}

export function imagenDe(id) {
  return `img/bichos/${id}.svg`;
}
