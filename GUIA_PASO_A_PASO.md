# Guía paso a paso: login y autenticación

Esta guía explica el login y la autenticación paso a paso. Incluye registro, validación de credenciales, contraseña cifrada con bcrypt, JWT y rutas protegidas.

La idea principal es seguir el recorrido de una solicitud:

```text
Formulario → API del frontend → ruta → validación → controlador → servicio → base de datos
```

## 1. Qué hace el login

1. La persona envía email y contraseña.
2. El backend busca la cuenta por email.
3. Compara la contraseña enviada con el hash guardado usando bcrypt.
4. Si coincide y la cuenta está activa, genera un JWT.
5. El frontend guarda el token y lo envía en solicitudes protegidas como `Authorization: Bearer <token>`.
6. El middleware verifica el token y carga la identidad actual del usuario.

La contraseña nunca se guarda ni se devuelve en texto plano. Tampoco se envía `passwordHash` al frontend.

## 2. Preparar las dependencias

Separa frontend y backend. Si ya tienes la estructura creada, consérvala y agrega únicamente lo que falte.

En `backend`, instala las dependencias necesarias:

```bash
npm install express cors dotenv sequelize sqlite3 bcryptjs jsonwebtoken
```

Usa ES Modules en `backend/package.json`:

```json
{
  "type": "module",
  "scripts": {
    "dev": "node --watch src/server.js"
  }
}
```

Con ES Modules, incluye `.js` en los imports relativos y no mezcles `import` con `require()`.

## 3. Crear la tabla de usuarios

### Conexión: `backend/src/config/db.js`

```js
import { Sequelize } from 'sequelize';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: path.join(__dirname, '../../data/app.sqlite'),
  logging: false
});

export default sequelize;
```

Crea la carpeta `backend/data`. SQLite guardará la base en un archivo para conservarla al reiniciar.

### Modelo: `backend/src/models/Usuario.js`

```js
import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Usuario = sequelize.define('Usuario', {
  id: { type: DataTypes.STRING, primaryKey: true },
  nombre: { type: DataTypes.STRING, allowNull: false },
  email: { type: DataTypes.STRING, allowNull: false, unique: true },
  passwordHash: { type: DataTypes.STRING, allowNull: false },
  rol: {
    type: DataTypes.ENUM('colaborador', 'lider', 'admin'),
    allowNull: false,
    defaultValue: 'colaborador'
  },
  activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: 'usuarios', underscored: true });

export default Usuario;
```

### Registro del modelo: `backend/src/models/index.js`

```js
import sequelize from '../config/db.js';
import usuario from './Usuario.js';

export { sequelize, usuario };
```

`sequelize.sync()` crea la tabla a partir del modelo durante el desarrollo. No uses `sync({ force: true })` si quieres conservar los datos.

## 4. Configurar errores y validaciones

### Error HTTP: `backend/src/utils/httpError.js`

```js
export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
```

### Validaciones: `backend/src/middlewares/validate.js`

```js
import { httpError } from '../utils/httpError.js';

export function validateBody(validar) {
  return (req, res, next) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return next(httpError(400, 'El cuerpo debe ser un objeto JSON'));
    }
    const mensaje = validar(req.body);
    if (mensaje) return next(httpError(400, mensaje));
    return next();
  };
}

export function validarRegistro(body) {
  if (typeof body.nombre !== 'string' || body.nombre.trim().length < 2 || body.nombre.trim().length > 20) {
    return 'El nombre debe tener entre 2 y 20 caracteres';
  }
  if (typeof body.email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
    return 'El email no tiene un formato válido';
  }
  if (typeof body.password !== 'string' || body.password.length < 8 || Buffer.byteLength(body.password, 'utf8') > 72) {
    return 'La contraseña debe tener entre 8 y 72 bytes';
  }
  if (Object.hasOwn(body, 'rol')) return 'No se permite elegir el rol en el registro público';
  return null;
}

export function validarLogin(body) {
  if (typeof body.email !== 'string' || !body.email.trim()) return 'El email es obligatorio';
  if (typeof body.password !== 'string' || !body.password) return 'La contraseña es obligatoria';
  return null;
}
```

El cliente no puede elegir su rol durante el registro: el backend asigna `colaborador`.

### Manejador central: `backend/src/middlewares/error-handler.js`

```js
export function notFoundHandler(req, res, next) {
  const error = new Error('Ruta inexistente');
  error.status = 404;
  next(error);
}

export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  const message = status >= 500 ? 'Error interno del servidor' : error.message;
  return res.status(status).json({ error: message });
}
```

## 5. Programar el servicio de autenticación

Crea `backend/src/services/auth.service.js`. El servicio contiene la lógica y las consultas; el controlador no debe consultar Sequelize directamente.

```js
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { usuario } from '../models/index.js';
import { httpError } from '../utils/httpError.js';

function usuarioPublico(cuenta) {
  return { id: cuenta.id, nombre: cuenta.nombre, rol: cuenta.rol };
}

export async function registrar({ nombre, email, password }) {
  const emailNormalizado = email.trim().toLowerCase();
  const existente = await usuario.findOne({ where: { email: emailNormalizado } });
  if (existente) throw httpError(409, 'Ya existe una cuenta con ese email');

  const passwordHash = await bcrypt.hash(password, 10);
  const cuenta = await usuario.create({
    id: randomUUID(), nombre: nombre.trim(), email: emailNormalizado,
    passwordHash, rol: 'colaborador', activo: true
  });
  return usuarioPublico(cuenta);
}

export async function iniciarSesion({ email, password }) {
  const cuenta = await usuario.findOne({ where: { email: email.trim().toLowerCase() } });
  if (!cuenta || !cuenta.activo || !(await bcrypt.compare(password, cuenta.passwordHash))) {
    throw httpError(401, 'Email o contraseña incorrectos');
  }
  if (!process.env.JWT_SECRET) throw new Error('Falta configurar JWT_SECRET');

  const token = jwt.sign(
    { sub: cuenta.id, rol: cuenta.rol },
    process.env.JWT_SECRET,
    { expiresIn: '2h' }
  );
  return { token, usuario: usuarioPublico(cuenta) };
}
```

El hash no se puede descifrar para recuperar la contraseña. En cada login, `bcrypt.compare()` verifica la contraseña contra el hash.

Respuesta de login:

```json
{
  "token": "...",
  "usuario": { "id": "...", "nombre": "...", "rol": "colaborador" }
}
```

## 6. Conectar controlador y rutas

### Controlador: `backend/src/controllers/auth.controller.js`

```js
import * as authService from '../services/auth.service.js';

export async function registrar(req, res) {
  const cuenta = await authService.registrar(req.body);
  return res.status(201).json(cuenta);
}

export async function iniciarSesion(req, res) {
  const resultado = await authService.iniciarSesion(req.body);
  return res.status(200).json(resultado);
}
```

### Rutas: `backend/src/routes/auth.routes.js`

```js
import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { validateBody, validarLogin, validarRegistro } from '../middlewares/validate.js';

const router = Router();
router.post('/register', validateBody(validarRegistro), controller.registrar);
router.post('/login', validateBody(validarLogin), controller.iniciarSesion);

export default router;
```

### App: `backend/src/app.js`

```js
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
```

### Secreto y arranque: `backend/.env` y `backend/src/server.js`

```env
PORT=3000
FRONTEND_URL=http://localhost:5173
JWT_SECRET=reemplaza-esto-por-un-secreto-largo-y-privado
```

No subas `.env` al repositorio ni uses un secreto débil en una aplicación real.

```js
import 'dotenv/config';
import app from './app.js';
import { sequelize } from './models/index.js';

async function iniciar() {
  if (!process.env.JWT_SECRET) throw new Error('Configura JWT_SECRET en backend/.env');
  await sequelize.authenticate();
  await sequelize.sync();
  const puerto = Number(process.env.PORT) || 3000;
  app.listen(puerto, () => console.log(`Backend en puerto ${puerto}`));
}

iniciar().catch(async (error) => {
  console.error('No se pudo iniciar el backend:', error);
  await sequelize.close();
  process.exitCode = 1;
});
```

## 7. Proteger las rutas con JWT

Crea `backend/src/middlewares/auth.js`. El token prueba la identidad, pero el middleware consulta también la cuenta actual para detectar usuarios desactivados o roles modificados.

```js
import jwt from 'jsonwebtoken';
import { usuario } from '../models/index.js';
import { httpError } from '../utils/httpError.js';

export async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) return next(httpError(401, 'Se requiere autenticación'));

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return next(httpError(401, 'Token inválido o vencido'));
  }

  const cuenta = await usuario.findByPk(payload.sub);
  if (!cuenta || !cuenta.activo) return next(httpError(401, 'La sesión ya no es válida'));
  req.user = { id: cuenta.id, rol: cuenta.rol, nombre: cuenta.nombre };
  return next();
}
```

Una ruta protegida aplica `authenticate` antes del controlador:

```js
router.get('/perfil', authenticate, controladorPerfil);
```

Diferencia importante: `401` significa que falta una autenticación válida; `403` significa que el usuario está autenticado, pero no tiene permiso para esa operación.

## 8. Conectar el frontend

### 8.1. Crear la aplicación React

Si todavía no existe el frontend, crea la aplicación Vite. Ejecuta los comandos desde la carpeta raíz del proyecto:

```bash
cd frontend
npm create vite@latest . -- --template react
npm install
npm install axios react-router-dom
```

Si `frontend` ya tiene una aplicación Vite, no repitas el comando `npm create`; instala solamente las dependencias que falten desde esa carpeta:

```bash
npm install axios react-router-dom
```

Organiza los archivos de autenticación así:

```text
frontend/src/
├── api/
│   ├── axios.js
│   └── auth.api.js
├── context/
│   └── AuthContext.jsx
├── pages/
│   ├── LoginPage.jsx
│   └── RegisterPage.jsx
├── App.jsx
└── main.jsx
```

### Axios: `frontend/src/api/axios.js`

```js
import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000/api'
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});
```

### API de autenticación: `frontend/src/api/auth.api.js`

```js
import { api } from './axios.js';

export const iniciarSesion = (datos) => api.post('/auth/login', datos);
export const registrar = (datos) => api.post('/auth/register', datos);
```

### Contexto de sesión: `frontend/src/context/AuthContext.jsx`

El contexto comparte las funciones de autenticación con las páginas. El registro crea la cuenta y luego la persona inicia sesión; no inicia una sesión automáticamente.

```jsx
import { createContext, useContext, useState } from 'react';
import * as authApi from '../api/auth.api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token'));
  const [usuario, setUsuario] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('usuario'));
    } catch {
      return null;
    }
  });

  async function login(datos) {
    const respuesta = await authApi.iniciarSesion(datos);
    const nuevaSesion = respuesta.data;
    localStorage.setItem('token', nuevaSesion.token);
    localStorage.setItem('usuario', JSON.stringify(nuevaSesion.usuario));
    setToken(nuevaSesion.token);
    setUsuario(nuevaSesion.usuario);
    return nuevaSesion.usuario;
  }

  async function register(datos) {
    const respuesta = await authApi.registrar(datos);
    return respuesta.data;
  }

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    setToken(null);
    setUsuario(null);
  }

  return (
    <AuthContext.Provider value={{ usuario, token, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const contexto = useContext(AuthContext);
  if (!contexto) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return contexto;
}
```

### Pantalla de registro: `frontend/src/pages/RegisterPage.jsx`

El formulario envía `nombre`, `email` y `password`. No agregues un campo para elegir el rol: el backend asigna un rol seguro.

```jsx
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [formulario, setFormulario] = useState({ nombre: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  function actualizar(evento) {
    setFormulario({ ...formulario, [evento.target.name]: evento.target.value });
  }

  async function enviar(evento) {
    evento.preventDefault();
    setError('');
    setCargando(true);
    try {
      await register(formulario);
      navigate('/login', { state: { mensaje: 'Cuenta creada. Ahora puedes iniciar sesión.' } });
    } catch (errorSolicitud) {
      setError(errorSolicitud.response?.data?.error || 'No se pudo crear la cuenta. Revisa tu conexión.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main>
      <h1>Crear cuenta</h1>
      <form onSubmit={enviar}>
        <label>
          Nombre
          <input name="nombre" value={formulario.nombre} onChange={actualizar} minLength={2} maxLength={20} required />
        </label>
        <label>
          Email
          <input name="email" type="email" value={formulario.email} onChange={actualizar} required />
        </label>
        <label>
          Contraseña (mínimo 8 caracteres)
          <input name="password" type="password" value={formulario.password} onChange={actualizar} minLength={8} required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={cargando}>
          {cargando ? 'Creando cuenta…' : 'Registrarme'}
        </button>
      </form>
      <p>¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></p>
    </main>
  );
}
```

### Pantalla de login: `frontend/src/pages/LoginPage.jsx`

El formulario llama a `login({ email, password })`. Si la solicitud responde correctamente, guarda el token y el usuario público; si falla, muestra el mensaje del backend.

```jsx
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [formulario, setFormulario] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  function actualizar(evento) {
    setFormulario({ ...formulario, [evento.target.name]: evento.target.value });
  }

  async function enviar(evento) {
    evento.preventDefault();
    setError('');
    setCargando(true);
    try {
      await login(formulario);
      navigate('/inicio', { replace: true });
    } catch (errorSolicitud) {
      setError(errorSolicitud.response?.data?.error || 'No se pudo iniciar sesión. Revisa tu conexión.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main>
      <h1>Iniciar sesión</h1>
      {location.state?.mensaje && <p role="status">{location.state.mensaje}</p>}
      <form onSubmit={enviar}>
        <label>
          Email
          <input name="email" type="email" value={formulario.email} onChange={actualizar} autoComplete="email" required />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" value={formulario.password} onChange={actualizar} autoComplete="current-password" required />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={cargando}>
          {cargando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
      <p>¿Todavía no tienes cuenta? <Link to="/registro">Crear una cuenta</Link></p>
    </main>
  );
}
```

### Inicio y rutas: `frontend/src/App.jsx`

Esta pantalla inicial confirma que la sesión funciona y permite cerrar sesión. Más adelante puedes reemplazar su contenido por la página principal de tu aplicación.

```jsx
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import { useAuth } from './context/AuthContext.jsx';

function ProtectedRoute({ children }) {
  const { usuario } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  return children;
}

function InicioPage() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();

  function cerrarSesion() {
    logout();
    navigate('/login', { replace: true });
  }

  return (
    <main>
      <h1>Bienvenido/a, {usuario.nombre}</h1>
      <p>Tu sesión está iniciada.</p>
      <button onClick={cerrarSesion}>Cerrar sesión</button>
    </main>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/registro" element={<RegisterPage />} />
      <Route path="/inicio" element={<ProtectedRoute><InicioPage /></ProtectedRoute>} />
      <Route path="*" element={<p>Página no encontrada. <Link to="/login">Volver al login</Link></p>} />
    </Routes>
  );
}
```

### Punto de entrada: `frontend/src/main.jsx`

Envuelve la aplicación con el router y el proveedor de sesión:

```jsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
```

La protección del frontend mejora la navegación, pero no reemplaza `authenticate` en el backend. El backend siempre debe comprobar el token.

> Para un trabajo práctico, `localStorage` es simple. En producción suele preferirse una cookie `HttpOnly`, `Secure` y `SameSite`, junto con protecciones contra CSRF.

## 9. Probar y entender el recorrido

Prueba estos casos desde una herramienta HTTP:

1. Registro válido: `POST /api/auth/register` con `{ "nombre": "Sofía", "email": "sofia@demo.local", "password": "Clave123!" }` → `201`, sin hash.
2. Email duplicado al registrarse → `409`.
3. Enviar `rol: "admin"` en el registro → `400`.
4. Login correcto en `POST /api/auth/login` → `200`, token y usuario público.
5. Contraseña incorrecta → `401`.
6. Solicitar una ruta protegida sin token o con token vencido → `401`.
7. Solicitarla con `Authorization: Bearer <token>` válido → el middleware carga `req.user`.

Si usas el seed de demostración de la otra guía, las credenciales locales son `admin@g.com` y `admin123`.

### Resumen para explicarlo

- **bcrypt**: guarda un hash, no la contraseña original.
- **Servicio**: busca la cuenta, verifica contraseña y construye el JWT.
- **JWT**: lleva una identidad (`sub`) firmada y expira; no debe contener secretos.
- **Middleware**: valida el JWT y prepara `req.user` para la siguiente capa.
- **Controlador**: traduce la solicitud HTTP a una llamada al servicio.
- **Ruta**: conecta endpoint, validaciones y controlador.
