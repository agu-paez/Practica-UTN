import { useState } from "react";
import {Link, useNavigate} from "react-router-dom"
import { useAuth } from "../context/AuthContext.jsx";
import "../pages/register.css"
export default function registerPage(){
    const {register} = useAuth()
    const navegar = useNavigate()
    const [formulario, setformulario] = useState({nombre:'',email:'',password:''})
    const [error, setError] = useState('')
    const [cargando, setCargando] = useState(false)
    function actualizar(evento){
        setformulario({...formulario,[evento.target.name]:evento.target.value})
    }
    async function enviar(evento) {
        evento.preventDefault()
        setError('')
        setCargando(true)
        try{
            await register(formulario)
            navegar('/login',{state:{mensaje:'cuenta creada inicia sesion gil'}})
        }catch(errorSolicitud){
            setError(errorSolicitud.response?.data?.error) || 'no se pudo crear la cuenta'
        }
        finally{
            setCargando(false)
        }
    }


return(
    <main className="bg-secondary cajon container min-vh-100 d-flex justify-content-center align-items-center">
        <h1 className="fondo">hola mundo</h1>
            <div className="card w-100 p-4 shadow fondo" style={{ maxWidth: '480px' }}>
                <h1 className="h1 titulo">Crear Cuenta</h1>
                <form onSubmit={enviar}>
                <label classname="text-primary">nombre</label>
                <input name="nombre" value={formulario.nombre} onChange={actualizar} required
                className="form-control form-control-sm rounded-4 w-75" />
                <label>
            Email
            <input name="email" type="email" value={formulario.email} onChange={actualizar} required 
            className="form-control form-control-sm rounded-5 w-75"/>
                </label>
                <label>
                Contraseña (mínimo 8 caracteres)
                <input name="password" type="password" value={formulario.password} onChange={actualizar} minLength={8} required
                className="form-control form-control-sm rounded-4 w-75" />
                </label>
                {error && <p role="alert">{error}</p>}
                <button className="btn btn-danger rounded-pill" type="submit" disabled={cargando}>
                {cargando ? 'Creando cuenta…' : 'Registrarme'}
                </button>
                </form>
                <p>¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></p>
            </div>
        
        
    </main>
)
}
