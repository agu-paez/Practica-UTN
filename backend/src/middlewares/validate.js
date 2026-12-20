import { httpError } from "../utils/httpError.js";
export function validarCuerpo(validar) {
    return(req,res,next)=>{
        if(!req.body || typeof req.body !== 'object' || Array.isArray(req.body)){
            return next(httpError(400,"el cuerpo debe ser un json"))
        }
        const mensaje = validar(req.body)
        if(mensaje) return next(httpError(400,mensaje))
            return next()
    }
    
}

export function validarRegistro(cuerpo) {
    if(typeof cuerpo.nombre !=='string' || !cuerpo.nombre){
        return 'el nombre debe estar completo o ser una string'
    }
    if (typeof cuerpo.email !=='string' || /^[\s@]+@[\s@]+\.[\s@]$/.test(cuerpo.email.trim())){
        return'el email no cumple lo requerido'
    }
    if(typeof cuerpo.password !=='string' || cuerpo.password.length< 8){
        return 'la contraseña no coincide con los caracteres permitidos'
    }
    if(Object.hasOwn(cuerpo,'rol')){
        return 'no se permite elegir rol'
    }
}
export function validarLogin(cuerpo) {
    if(typeof cuerpo.email !== 'string' || !cuerpo.email.trim())return 'el email es obligatorio'
    if(typeof cuerpo.password !== 'string' || !body.password) return 'la contraseña es obligatoria'
    return null
}