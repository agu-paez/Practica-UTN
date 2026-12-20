export function httpError(status, mensaje){
    const error = new Error(message)
    error.status = status
    return error

}