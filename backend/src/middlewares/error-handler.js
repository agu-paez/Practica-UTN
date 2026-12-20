export function notFounderHandler(req, res, next){
    const error = new Error('ruta inexistente')
    error.status= 404
    next(error)
}

export function errorHandler(error,req,res,next){
    if(res.headersSent) return next(error)
    const status = error.status || 500
    if (status >= 500) console.log(error)
        const mensaje = status >=500 ? 'error interno del servidor' : error.mensaje
    return res.status(status).json({error:mensaje})

}
