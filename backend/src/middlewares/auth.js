import { httpError } from "../utils/httpError.js";
import { usuario } from "../models/index.js";
import jwt from "jsonwebtoken"

export async function autenticar(req,res,next) {
    const [propietario,token] = (req.headers.authorization || '').split(' ')
    if (propietario !== 'Bearer' || !token)
        return next(httpError(401,'se requiere autenticacion'))
    let playload
    try{
        playload = jwt.verify(token,process.env.JWT_SECRET)
    }catch{
        return next(httpError(401,'token invalido'))
    }
    const cuenta = await usuario.findByPk(playload.sub)
    if(!cuenta || !cuenta.activo)
        return next(httpError(401,'falta la sesion no es valida'))
    req.user = {id:cuenta.id,nombre:cuenta.nombre,rol:cuenta.rol}
    return next()
}
