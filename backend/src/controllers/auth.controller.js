import * as authservice from '../services/auth.service.js'
export async function registrar(req, res) {
    const cuenta = await authservice.registrar(req.body)
    return res.status(201).json(cuenta)
}

export async function iniciarSesion(req,res) {
    const resultado = await authservice.iniciarSesion(req.body)
    return res.status(201).json(resultado)
    
}