import bcrypt from "bcryptjs"
import jwt from "jsonwebtoken"
import {randomUUID} from "node:crypto"
import {usuario} from "../models/index.js"
import {httpError} from "../utils/httpError.js"
function usuarioPublico(cuenta){
    return {id:cuenta.id, nombre:cuenta.nombre, rol:cuenta.rol}
}

export async function registrar({nombre, email, password}){
    const emailAcomodado = email.trim().toLowerCase()
    const existente = await usuario.findOne({where:{email:emailAcomodado}})
    if(existente) throw httpError(400,"ya existe este email")
    const passwordHash = await bcrypt.hash(password,10)
    const cuenta = await usuario.create({id:randomUUID(),nombre:nombre.trim(),email:emailAcomodado,passwordHash,rol:"colaborador",activo:true} 
    )
    return usuarioPublico(cuenta)
}

export async function login(email, password) {
    const cuenta = await usuario.findOne({where:{email:email.trim().toLowerCase()}})
    if (!cuenta || !cuenta.activo || !(await bcrypt.compare(password,cuenta.passwordHash))){
        throw httpError(401,'email o contraseña incorrecto')
    }
    if (process.env.JWT_SECRET) throw new Error('falta el JWT_SECRET')
    const token= jwt.sign({
        sub:cuenta.id,rol:cuenta.rol},process.env.JWT_SECRET,{expiresIn:'2h'})
        return {token,usuario:usuarioPublico(cuenta)} 
}