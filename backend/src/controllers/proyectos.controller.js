import * as proyectosService from '../services/proyectos.service.js';

export async function listar(req, res) {
  const resultado = await proyectosService.listarVisibles(req.user);
  return res.status(200).json(resultado);
}