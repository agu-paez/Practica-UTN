import { Op } from 'sequelize';
import { usuario, proyectos } from '../models/index.js';

export async function listarVisibles(actor) {
  let where = {};
  if (actor.rol !== 'admin') {
    const cuenta = await usuario.findByPk(actor.id);
    const membresias = cuenta
      ? await cuenta.getProyectos({ attributes: ['codigo'], joinTableAttributes: [] })
      : [];
    where = { codigo: { [Op.in]: membresias.map((proyecto) => proyecto.codigo) } };
  }
  return proyectos.findAll({
    where,
    attributes: ['codigo', 'nombre', 'descripcion', 'estado'],
    include: [{ model: usuario, as: 'integrantes', attributes: ['id', 'nombre'], through: { attributes: [] } }]
  });
}