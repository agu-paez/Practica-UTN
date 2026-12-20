# Guía paso a paso: proyectos y tareas

Esta guía reúne la implementación de proyectos y tareas: modelos y relaciones, permisos, API, reglas de negocio, historial, filtros, resumen, pruebas e interfaz. Se apoya en el login y autenticación explicados en [GUIA_PASO_A_PASO.md](./GUIA_PASO_A_PASO.md). La propuesta usa **Node.js + Express + Sequelize + SQLite** en el backend y **React + Vite + React Router + Axios** en el frontend.

> La regla clave es que el backend es la fuente de verdad. Los selects y botones del frontend ayudan al usuario, pero no reemplazan las validaciones, permisos ni transiciones del servicio.

## Cómo seguir esta guía

Primero estudia el login en `GUIA_PASO_A_PASO.md`. Después continúa aquí en orden: **entender el dominio → preparar la estructura → modelos y datos de prueba → proyectos → tareas y permisos → API → filtros y resumen → pruebas → frontend → documentar**.

En esta solución **no se crea `schema.sql`**. Los modelos Sequelize definen las tablas; `sequelize.sync()` las crea. `seed.js` solo agrega datos de ejemplo, no define el esquema.

---

## Fase 1 — Preparación

### Paso 1. Entender el dominio antes de programar

Una tarea no existe aislada: pertenece a un proyecto y tiene un responsable que debe formar parte de ese proyecto. El proyecto determina qué integrantes pueden recibir tareas y si se permite crear o modificar trabajo.

### Entidades y relaciones

```text
Usuario 1 ─── N Tarea (responsable)
Usuario N ─── N Proyecto (integrantes)
Proyecto 1 ─── N Tarea
Tarea 1 ─── N HistorialTarea
Usuario 1 ─── N HistorialTarea (autor del cambio)
```

| Entidad | Campos principales |
|---|---|
| Usuario | `id`, `nombre`, `email` único, `passwordHash`, `rol`, `activo` |
| Proyecto | `id`, `codigo` único, `nombre`, `descripcion`, `estado` |
| IntegranteProyecto | `proyectoId`, `usuarioId` (relación muchos a muchos) |
| Tarea | `id`, `proyectoId`, `titulo`, `descripcion`, `responsableId`, `prioridad`, `estado`, `fechaLimite`, `createdAt`, `updatedAt` |
| HistorialTarea | `id`, `tareaId`, `usuarioId`, `accion`, `fechaHora`, `valorAnterior`, `valorNuevo` |

Conviene representar `integrantes` con una tabla intermedia en vez de guardar un array dentro de proyectos. Así la base puede comprobar relaciones y consultar integrantes fácilmente.

### Valores permitidos

```js
const ROLES = ['colaborador', 'lider', 'admin'];
const ESTADOS_PROYECTO = ['activo', 'pausado', 'finalizado'];
const PRIORIDADES = ['baja', 'media', 'alta', 'critica'];
const ESTADOS_TAREA = [
  'pendiente', 'en_progreso', 'bloqueada', 'finalizada', 'cancelada'
];
```

### Transiciones de estado

```text
pendiente ──> en_progreso ──> bloqueada
                         └──> finalizada
pendiente / en_progreso / bloqueada ──> cancelada
```

Una tarea `finalizada` o `cancelada` es terminal: no se edita. La única excepción posible es una operación administrativa puntual y explícitamente documentada; esta guía no la implementa.

---

### Preparación previa (no numerada): carpetas y dependencias

Separa frontend y backend para que las responsabilidades sean visibles al explicar el código:

```text
seguimiento-proyectos/
├── backend/
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/db.js
│   │   ├── models/index.js
│   │   ├── models/Usuario.js
│   │   ├── models/Proyecto.js
│   │   ├── models/Tarea.js
│   │   ├── models/HistorialTarea.js
│   │   ├── db/seed.js
│   │   ├── routes/auth.routes.js
│   │   ├── routes/proyectos.routes.js
│   │   ├── routes/tareas.routes.js
│   │   ├── controllers/auth.controller.js
│   │   ├── controllers/tareas.controller.js
│   │   ├── services/auth.service.js
│   │   ├── services/tareas.service.js
│   │   ├── middlewares/auth.js
│   │   ├── middlewares/authorize.js
│   │   ├── middlewares/validate.js
│   │   └── middlewares/error-handler.js
│   └── tests/
├── frontend/
│   └── src/
│       ├── api/axios.js
│       ├── api/auth.api.js
│       ├── api/tareas.api.js
│       ├── context/AuthContext.jsx
│       ├── components/
│       ├── pages/
│       ├── routes/ProtectedRoute.jsx
│       └── App.jsx
└── README.md
```

Inicialización sugerida:

```bash
mkdir seguimiento-proyectos && cd seguimiento-proyectos
mkdir backend frontend
cd backend
npm init -y
npm install express cors dotenv sequelize sqlite3 bcryptjs jsonwebtoken
npm install --save-dev jest supertest
```

En `backend/package.json`, agrega scripts como:

```json
{
  "type": "module",
  "scripts": {
    "dev": "node --watch src/server.js",
    "start": "node src/server.js",
    "test": "node --experimental-vm-modules ./node_modules/jest/bin/jest.js --runInBand",
    "seed": "node src/db/seed.js"
  }
}
```

`"type": "module"` habilita ES Modules para usar `import`/`export` en archivos `.js`. Un script es un alias: `npm run dev` ejecuta exactamente `node --watch src/server.js`. Conserva la línea `dev` porque vas a usar `npm run dev`; `seed` es opcional si prefieres ejecutar `node src/db/seed.js` directamente. Ejecuta los comandos estando dentro de la carpeta `backend`.

Con ES Modules, escribe la extensión `.js` en las rutas relativas, por ejemplo `import app from './app.js'`.
En el backend usa `import`/`export` en todos los archivos; no mezcles con `require()` ni `module.exports`.

Para el frontend:

```bash
cd ../frontend
npm create vite@latest . -- --template react
npm install
npm install axios react-router-dom
```

**Punto de control:** al terminar esta preparación deben existir las carpetas `backend` y `frontend`, y sus respectivos `package.json`.

---

## Fase 2 — Backend y base de datos

### Paso 2. Configurar Sequelize y definir los modelos

**No crees `backend/src/db/schema.sql` ni copies instrucciones `CREATE TABLE`.** Esa definición se reemplaza por los modelos JavaScript de esta sección. Sequelize crea las tablas desde esos modelos al iniciar. `src/db/seed.js` sí se conserva para cargar los datos de prueba.

Sequelize traduce operaciones JavaScript a consultas SQL. Cada modelo representa una tabla y las asociaciones describen las relaciones del dominio. SQLite guarda los datos en un archivo para conservarlos después de reiniciar.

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

Crea la carpeta `data` antes de iniciar la app. No uses `storage: ':memory:'` para la entrega, porque la base se perdería al cerrar el proceso.

### Modelo `Usuario`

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

Cada modelo se guarda en su propio archivo. Repite en cada archivo el patrón del modelo `Usuario`: importar `DataTypes` y `sequelize`, llamar a `sequelize.define` y exportar el modelo. Ejemplos completos:

```js
// models/Proyecto.js
import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Proyecto = sequelize.define('Proyecto', {
  id: { type: DataTypes.STRING, primaryKey: true },
  codigo: { type: DataTypes.STRING, allowNull: false, unique: true },
  nombre: { type: DataTypes.STRING, allowNull: false },
  descripcion: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  estado: { type: DataTypes.ENUM('activo', 'pausado', 'finalizado'), allowNull: false }
}, { tableName: 'proyectos', underscored: true });

export default Proyecto;
```

```js
// models/Tarea.js
import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const Tarea = sequelize.define('Tarea', {
  id: { type: DataTypes.STRING, primaryKey: true },
  proyectoId: { type: DataTypes.STRING, allowNull: false },
  titulo: { type: DataTypes.STRING, allowNull: false },
  descripcion: { type: DataTypes.TEXT, allowNull: false, defaultValue: '' },
  responsableId: { type: DataTypes.STRING, allowNull: false },
  prioridad: { type: DataTypes.ENUM('baja', 'media', 'alta', 'critica'), allowNull: false },
  estado: { type: DataTypes.ENUM('pendiente', 'en_progreso', 'bloqueada', 'finalizada', 'cancelada'), allowNull: false },
  fechaLimite: { type: DataTypes.DATEONLY, allowNull: false }
}, { tableName: 'tareas', underscored: true });

export default Tarea;
```

```js
// models/HistorialTarea.js
import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';

const HistorialTarea = sequelize.define('HistorialTarea', {
  id: { type: DataTypes.STRING, primaryKey: true },
  tareaId: { type: DataTypes.STRING, allowNull: false },
  usuarioId: { type: DataTypes.STRING, allowNull: false },
  accion: { type: DataTypes.STRING, allowNull: false },
  fechaHora: { type: DataTypes.DATE, allowNull: false },
  valorAnterior: { type: DataTypes.TEXT, allowNull: true },
  valorNuevo: { type: DataTypes.TEXT, allowNull: true }
}, { tableName: 'historial_tareas', underscored: true, timestamps: false });

export default HistorialTarea;
```

Sequelize añade `createdAt` y `updatedAt` a los modelos por defecto. En historial usamos `timestamps: false` porque ya guardamos `fechaHora`.

### Asociaciones: `backend/src/models/index.js`

```js
import sequelize from '../config/db.js';
import Usuario from './Usuario.js';
import Proyecto from './Proyecto.js';
import Tarea from './Tarea.js';
import HistorialTarea from './HistorialTarea.js';

Proyecto.belongsToMany(Usuario, {
  through: 'IntegrantesProyecto', as: 'integrantes',
  foreignKey: 'proyectoId', otherKey: 'usuarioId'
});
Usuario.belongsToMany(Proyecto, {
  through: 'IntegrantesProyecto', as: 'proyectos',
  foreignKey: 'usuarioId', otherKey: 'proyectoId'
});
Proyecto.hasMany(Tarea, { foreignKey: 'proyectoId', as: 'tareas' });
Tarea.belongsTo(Proyecto, { foreignKey: 'proyectoId', as: 'proyecto' });
Usuario.hasMany(Tarea, { foreignKey: 'responsableId', as: 'tareasAsignadas' });
Tarea.belongsTo(Usuario, { foreignKey: 'responsableId', as: 'responsable' });
Tarea.hasMany(HistorialTarea, { foreignKey: 'tareaId', as: 'historial' });
HistorialTarea.belongsTo(Tarea, { foreignKey: 'tareaId', as: 'tarea' });
Usuario.hasMany(HistorialTarea, { foreignKey: 'usuarioId', as: 'acciones' });
HistorialTarea.belongsTo(Usuario, { foreignKey: 'usuarioId', as: 'usuario' });

export { sequelize, Usuario, Proyecto, Tarea, HistorialTarea };
```

Al iniciar la app, importa `models/index.js` para registrar modelos y asociaciones, luego ejecuta `sequelize.authenticate()` y `sequelize.sync()`. `sync()` sirve para desarrollo y un TP; en un proyecto real conviene usar migraciones para versionar cambios de esquema. No uses `sync({ force: true })` con datos: elimina y recrea las tablas.

El orden final de inicio en `src/server.js` debe ser: conectar con la base → sincronizar modelos → recién entonces escuchar solicitudes HTTP. Usa el ejemplo como referencia; vas a terminar `server.js` después de crear las rutas, al final del Paso 8:

```js
import app from './app.js';
import { sequelize } from './models/index.js';

async function iniciar() {
  await sequelize.authenticate();
  await sequelize.sync();
  const puerto = process.env.PORT || 3000;
  app.listen(puerto, () => console.log(`Backend en puerto ${puerto}`));
}

iniciar().catch((error) => {
  console.error('No se pudo iniciar el backend:', error);
  process.exit(1);
});
```

Las validaciones de modelo ayudan a detectar datos incompletos, pero reglas que dependen de varias entidades (como comprobar que el responsable integra el proyecto) deben estar en el servicio del backend.

---

### Paso 3. Sembrar datos de prueba

El seed debe ser repetible: usa `findOrCreate` o `upsert` de Sequelize para no duplicar datos al correrlo más de una vez.

Carga al menos:

- 5 usuarios: un admin o líder y al menos cuatro colaboradores.
- 4 proyectos con distintos estados, incluyendo uno pausado y uno finalizado.
- integrantes distintos en cada proyecto.
- 15 tareas repartidas entre los cinco estados y varias prioridades.
- algunos vencimientos anteriores a hoy para probar el resumen.

Hashea contraseñas también en el seed y guarda registros mediante los modelos Sequelize:

```js
import bcrypt from 'bcryptjs';
const passwordHash = await bcrypt.hash('ClaveDePrueba123!', 10);
```

El seed también debe importar `sequelize` y los modelos, ejecutar primero `await sequelize.sync()` y luego crear usuarios, proyectos, integrantes y tareas. Así funciona tanto si todavía no arrancaste el servidor como si la base ya existe.

No devuelvas `passwordHash` en las respuestas. Documenta en README las credenciales de demostración y aclara que son exclusivamente para desarrollo.

### Implementación completa del seed de este proyecto

Este ejemplo corresponde a la estructura de archivos que estamos usando (`usuario`, `proyectos` y `tareas` exportados desde `models/index.js`). Guárdalo como `backend/src/db/seed.js`:

```js
import bcrypt from 'bcryptjs';
import { sequelize, usuario, proyectos, tareas } from '../models/index.js';

const passwordDemo = 'admin123';

const usuariosDemo = [
  { id: 'user-admin', nombre: 'juan', email: 'admin@g.com', rol: 'admin' },
  { id: 'usr-ana', nombre: 'Ana Torres', email: 'ana@demo.local', rol: 'colaborador' },
  { id: 'usr-bruno', nombre: 'Bruno Díaz', email: 'bruno@demo.local', rol: 'colaborador' },
  { id: 'usr-carla', nombre: 'Carla Ruiz', email: 'carla@demo.local', rol: 'colaborador' },
  { id: 'usr-diego', nombre: 'Diego Luna', email: 'diego@demo.local', rol: 'colaborador' }
];

const proyectosDemo = [
  { codigo: 'proy-web', nombre: 'java', descripcion: 'formacion en backend', estado: 'activo' },
  { codigo: 'proy-app', nombre: 'App móvil', descripcion: 'Aplicación móvil para estudiantes.', estado: 'activo' },
  { codigo: 'proy-datos', nombre: 'Panel de datos', descripcion: 'Indicadores y reportes académicos.', estado: 'pausado' },
  { codigo: 'proy-aula', nombre: 'Aula virtual', descripcion: 'Mejoras del aula virtual.', estado: 'finalizado' }
];

// Cada fila: id, proyecto, título, responsable, prioridad, estado, días hasta el vencimiento.
const tareasDemo = [
  ['tarea-01', 'proy-web', 'Diseñar página de inicio', 'usr-ana', 'alta', 'en_progreso', -2],
  ['tarea-02', 'proy-web', 'Preparar guía de estilos', 'usr-bruno', 'media', 'pendiente', 5],
  ['tarea-03', 'proy-web', 'Revisar accesibilidad', 'usr-carla', 'critica', 'bloqueada', -1],
  ['tarea-04', 'proy-web', 'Publicar contenido institucional', 'usr-carla', 'baja', 'finalizada', -4],
  ['tarea-05', 'proy-web', 'Corregir enlaces del menú', 'usr-ana', 'media', 'cancelada', 2],
  ['tarea-06', 'proy-app', 'Crear pantalla de inicio', 'usr-bruno', 'alta', 'pendiente', 3],
  ['tarea-07', 'proy-app', 'Integrar inicio de sesión', 'usr-carla', 'critica', 'en_progreso', -3],
  ['tarea-08', 'proy-app', 'Probar navegación', 'usr-diego', 'media', 'bloqueada', 7],
  ['tarea-09', 'proy-app', 'Optimizar imágenes', 'usr-bruno', 'baja', 'finalizada', -5],
  ['tarea-10', 'proy-app', 'Actualizar dependencias', 'usr-bruno', 'alta', 'cancelada', 1],
  ['tarea-11', 'proy-datos', 'Definir métricas', 'usr-carla', 'media', 'pendiente', 8],
  ['tarea-12', 'proy-datos', 'Validar fuentes de datos', 'usr-diego', 'critica', 'en_progreso', -1],
  ['tarea-13', 'proy-datos', 'Diseñar gráficos', 'usr-ana', 'alta', 'bloqueada', 9],
  ['tarea-14', 'proy-aula', 'Migrar materiales', 'usr-bruno', 'media', 'finalizada', -10],
  ['tarea-15', 'proy-aula', 'Revisar permisos', 'usr-carla', 'baja', 'cancelada', -7]
];

function fechaRelativa(dias) {
  const fecha = new Date();
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
}

async function sembrar() {
  await sequelize.authenticate();
  await sequelize.sync();

  const passwordHash = await bcrypt.hash(passwordDemo, 10);
  const usuariosCreados = [];
  for (const datos of usuariosDemo) {
    const [registro] = await usuario.findOrCreate({
      where: { id: datos.id },
      defaults: { ...datos, passwordHash, activo: true }
    });
    usuariosCreados.push(registro);
  }

  const proyectosCreados = [];
  for (const datos of proyectosDemo) {
    const [registro] = await proyectos.findOrCreate({
      where: { codigo: datos.codigo },
      defaults: datos
    });
    proyectosCreados.push(registro);
  }

  const asignaciones = [
    ['proy-web', ['usr-ana', 'usr-bruno', 'usr-carla']],
    ['proy-app', ['usr-bruno', 'usr-carla', 'usr-diego']],
    ['proy-datos', ['usr-ana', 'usr-carla', 'usr-diego']],
    ['proy-aula', ['usr-ana', 'usr-bruno', 'usr-carla']]
  ];
  for (const [codigo, ids] of asignaciones) {
    const proyecto = proyectosCreados.find((item) => item.codigo === codigo);
    const integrantes = usuariosCreados.filter((item) => ids.includes(item.id));
    await proyecto.setIntegrantes(integrantes);
  }

  for (const [id, proyectoId, titulo, responsableId, prioridad, estado, dias] of tareasDemo) {
    await tareas.upsert({
      id,
      proyectoId,
      titulo,
      descripcion: `Tarea de ejemplo: ${titulo.toLowerCase()}.`,
      responsableId,
      prioridad,
      estado,
      fechaLimite: fechaRelativa(dias)
    });
  }

  console.log('Seed completado: 5 usuarios, 4 proyectos y 15 tareas.');
  console.log(`Credenciales de desarrollo: admin@g.com / ${passwordDemo}`);
}

sembrar()
  .catch((error) => {
    console.error('No se pudieron cargar los datos de prueba:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await sequelize.close();
  });
```

Ejecuta el seed desde `backend` con `npm run seed`. `findOrCreate` conserva los usuarios y proyectos existentes; `upsert` inserta o actualiza las tareas de ejemplo. Las asignaciones `setIntegrantes` dejan configurada la relación muchos-a-muchos de cada proyecto.

---

### Paso 4. Crear la base inicial de Express

Como estás empezando por `app.js`, crea primero solo la aplicación Express. **Todavía no importes routers**: los archivos de rutas aún no existen. Guarda esto como `backend/src/app.js`:

```js
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json());

app.get('/api/health', (req, res) => res.status(200).json({ estado: 'ok' }));

export default app;
```

Por ahora `app.js` solo configura Express y expone una ruta de salud. La conexión de rutas y los manejadores de error se agregan en el Paso 8, cuando ya existan los routers. Si ya escribiste imports de rutas, no intentes iniciar el servidor hasta crear esos archivos.

#### 4.1. Crear el helper de errores

Crea la carpeta `src/utils` y el archivo `src/utils/httpError.js`:

```js
export function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
```

Usarás `httpError` desde servicios y middlewares. Los status principales son: `400` entrada/regla inválida, `401` sesión inválida, `403` sin permiso, `404` recurso inexistente, `409` dato duplicado y `500` error inesperado.

#### 4.2. Crear el middleware de errores

Crea `src/middlewares/error-handler.js`. Exporta `notFoundHandler` y `errorHandler` con esos nombres exactos. El manejador central tiene **cuatro argumentos**; para errores `500`, registra el detalle en la terminal pero no lo expone al cliente. Usa `error.message` (no `error.mensaje`) para leer el texto del error.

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

Por ahora no los conectes a `app.js`; lo harás junto con los routers en el Paso 8. Sigue directamente con el registro y login.

---

### Paso 5. Implementar registro, login y JWT

En este paso vas a dejar funcionando **registro y login**. Crea estos archivos en el orden indicado; no saltes a tareas todavía.

#### 5.1. `src/middlewares/validate.js`

El nombre exacto debe ser `validate.js` (con la segunda “a”); las rutas lo importarán con ese nombre. Si creaste un archivo llamado `validete.js`, renómbralo para que coincidan los imports.

Primero crea el middleware común y los dos validadores de autenticación. El registro acepta `nombre`, `email` y `password`; no acepta `rol` del cliente.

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

Más adelante, en el Paso 8, añade a este mismo archivo los validadores de creación y edición de tareas.

#### 5.2. `src/services/auth.service.js`

El servicio trabaja con Sequelize y bcrypt. La función de registro siempre crea un `colaborador`; la de login responde con un JWT y datos públicos.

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

La respuesta de login tendrá esta forma; nunca agregues `passwordHash`:

```json
{
  "token": "...",
  "usuario": { "id": "...", "nombre": "...", "rol": "colaborador" }
}
```

#### 5.3. `src/controllers/auth.controller.js`

El controlador solo conecta HTTP con el servicio:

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

#### 5.4. `src/routes/auth.routes.js`

Conecta las validaciones y los controladores:

```js
import { Router } from 'express';
import * as controller from '../controllers/auth.controller.js';
import { validateBody, validarLogin, validarRegistro } from '../middlewares/validate.js';

const router = Router();
router.post('/register', validateBody(validarRegistro), controller.registrar);
router.post('/login', validateBody(validarLogin), controller.iniciarSesion);

export default router;
```

#### 5.5. Dejar preparados los casos de registro y login

Todavía no pruebes esos endpoints por HTTP: `app.js` aún no monta el router de autenticación. Al finalizar el Paso 8, prueba `POST /api/auth/register` con `{ "nombre": "Sofía", "email": "sofia@demo.local", "password": "Clave123!" }`: debe responder `201`, sin hash. Luego prueba `POST /api/auth/login` con ese email y contraseña: debe responder `200` con token. Una contraseña incorrecta debe dar `401`; enviar `rol: "admin"` al registro debe dar `400`.

La cuenta admin de desarrollo ya viene del seed; según tu seed actual, usa `admin@g.com` y `admin123`. Son credenciales solo locales.

#### 5.6. `src/middlewares/auth.js`

Una vez que login devuelve tokens, crea el middleware que protegerá las demás rutas. Verifica JWT y vuelve a consultar el usuario para detectar cuentas inactivas o roles cambiados:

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

No pongas consultas Sequelize en el controlador. El flujo será: **ruta → validar → controlador → servicio → modelo**.

---

### Paso 6. Implementar permisos por rol y propiedad

Después de `auth.js`, crea `src/middlewares/authorize.js` y exporta `requireRole`. Este middleware comprueba roles generales; **no reemplaza** la comprobación contextual que harás en `tareas.service.js`.

En `authorize.js`, importa `httpError` desde `../utils/httpError.js` y crea este middleware para proteger operaciones generales:

```js
import { httpError } from '../utils/httpError.js';

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(httpError(401, 'Se requiere autenticación'));
    if (!roles.includes(req.user.rol)) return next(httpError(403, 'No tienes permiso'));
    return next();
  };
}
```

Pero para tareas también hay que verificar el proyecto y la propiedad. Reglas recomendadas:

| Acción | Admin/líder | Colaborador |
|---|---:|---:|
| Ver listado/detalle | Proyectos a los que tiene acceso; admin según política del grupo | Solo tareas asignadas o proyectos permitidos |
| Crear tarea | Sí, en proyecto activo y con responsable integrante | No |
| Reasignar/cambiar prioridad/finalizar/cancelar | Sí, dentro del proyecto autorizado | No |
| Editar descripción | Sí | Solo tarea asignada |
| Iniciar/bloquear | Sí, respetando transición | Solo tarea asignada y transición válida |
| Ver resumen administrativo | Sí | No |

La autorización debe ocurrir en backend antes de modificar datos. Ocultar un botón no protege un endpoint.

**Política que vas a implementar en esta guía:** `admin` puede consultar todos los proyectos y tareas; `lider` solo los proyectos donde figura como integrante; `colaborador` solo puede consultar tareas que tiene asignadas. La comprobarás en los servicios y complementarás con los middlewares de rol.

#### 6.1. Servicio, controlador y ruta de proyectos

Antes de programar tareas, completa el listado de proyectos. Crea `src/services/proyectos.service.js` con `listarVisibles(actor)`. Admin consulta todos; los demás solo sus proyectos integrantes. Incluye integrantes con atributos públicos (`id`, `nombre`), nunca el hash:

```js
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
```

Después crea `src/controllers/proyectos.controller.js`:

```js
import * as proyectosService from '../services/proyectos.service.js';

export async function listar(req, res) {
  const resultado = await proyectosService.listarVisibles(req.user);
  return res.status(200).json(resultado);
}
```

Y `src/routes/proyectos.routes.js`:

```js
import { Router } from 'express';
import * as controller from '../controllers/proyectos.controller.js';
import { authenticate } from '../middlewares/auth.js';

const router = Router();
router.get('/', authenticate, controller.listar);
export default router;
```

---

### Paso 7. Implementar las reglas en el servicio de tareas

El controlador traduce HTTP a llamadas del servicio. El servicio valida las reglas y persiste. Evita colocar toda la lógica en el router.

En este paso crea `src/services/tareas.service.js`. Sus funciones exportadas serán `listar`, `detalle`, `crear`, `editar`, `cambiarEstado`, `historial` y `resumen`. El servicio recibe el usuario autenticado como `actor`; nunca confíes en que el navegador haya validado permisos.

En este servicio también crea helpers privados para validar fechas/prioridades, comprobar visibilidad y guardar un evento de historial. Usa `sequelize.transaction(async (transaction) => { ... })` para que cada cambio de tarea y sus eventos se confirmen o deshagan juntos.

### Reglas para crear

1. Validar campos requeridos y tipos.
2. Comprobar que proyecto exista; si no, `404 Proyecto inexistente`.
3. Rechazar si el proyecto está `finalizado` (`400`).
4. Rechazar si está `pausado` para nuevas tareas (`400`).
5. Comprobar que el responsable exista, esté activo y pertenezca al proyecto (`400 Responsable inválido`).
6. Comprobar prioridad y estado permitidos (`400` con mensajes distintos).
7. El estado inicial normal de creación es `pendiente`; si aceptas otro estado, justifica y valida quién puede usarlo.
8. Insertar tarea y evento `Creación` en una transacción.

Una tarea debe crearse junto con su primer evento de auditoría. Si falla una de las inserciones, la transacción evita dejar una tarea sin historial.

Con Sequelize, agrupa ambas escrituras en una transacción:

```js
import crypto from 'node:crypto';
import { sequelize, tareas, HistorialTarea } from '../models/index.js';

return sequelize.transaction(async (transaction) => {
  const tarea = await tareas.create(datosTarea, { transaction });
  await HistorialTarea.create({
    id: crypto.randomUUID(),
    tareaId: tarea.id,
    usuarioId: actor.id,
    accion: 'Creación',
    fechaHora: new Date(),
    valorAnterior: null,
    valorNuevo: JSON.stringify({ estado: tarea.estado })
  }, { transaction });
  return tarea;
});
```

Si una operación dentro del callback falla, Sequelize hace rollback; si todo termina bien, confirma la transacción. En edición, aplica el mismo patrón al `save()` de la instancia `tareas` y a la creación de los eventos correspondientes.

### Reglas al editar

- Recuperar tarea y proyecto; responder `404` si falta la tarea.
- Si proyecto finalizado o tarea terminal: no modificar (`400`).
- Si proyecto pausado: permitir cambios a tareas existentes solo según permisos; prohibir crear.
- Si cambia `responsableId`, validar que sea integrante del proyecto.
- Si cambia prioridad/estado, validar las listas permitidas.
- Detectar qué campos realmente cambiaron y escribir una entrada de historial con valores anteriores/nuevos.
- Guardar tarea e historial dentro de una transacción.

### Transiciones centralizadas

```js
const transiciones = {
  pendiente: ['en_progreso', 'cancelada'],
  en_progreso: ['bloqueada', 'finalizada', 'cancelada'],
  bloqueada: ['cancelada'],
  finalizada: [],
  cancelada: []
};

function validarTransicion(actual, siguiente) {
  if (!ESTADOS_TAREA.includes(siguiente)) {
    throw httpError(400, 'Estado inválido');
  }
  if (!transiciones[actual]?.includes(siguiente)) {
    throw httpError(400, `No se permite pasar de ${actual} a ${siguiente}`);
  }
}
```

Si el grupo decide que una tarea bloqueada puede volver a `en_progreso`, agréguenlo conscientemente a la matriz y documéntenlo. No permitan una transición accidental solo porque el cliente envió un estado válido.

### Historial

Registra como mínimo `Creación`, `edicion`, `reasignacion`, `cambio_prioridad`, `cambio_estado` y `cancelacion`, con actor, fecha UTC y valores anteriores/nuevos. Puede guardarse un objeto JSON serializado en las columnas de texto.

---

### Paso 8. Terminar tareas, conectar routers y arrancar

Ahora crea `src/controllers/tareas.controller.js`: una función por operación. Cada controlador extrae datos de `req`, llama al servicio y devuelve el status apropiado. Este archivo no debe consultar Sequelize ni volver a implementar permisos:

```js
import * as tareasService from '../services/tareas.service.js';

export async function listar(req, res) {
  return res.status(200).json(await tareasService.listar(req.user, req.query));
}

export async function detalle(req, res) {
  return res.status(200).json(await tareasService.detalle(req.params.id, req.user));
}

export async function crear(req, res) {
  return res.status(201).json(await tareasService.crear(req.body, req.user));
}

export async function editar(req, res) {
  return res.status(200).json(await tareasService.editar(req.params.id, req.body, req.user));
}

export async function iniciar(req, res) {
  return res.status(200).json(await tareasService.cambiarEstado(req.params.id, 'en_progreso', req.user));
}

export async function bloquear(req, res) {
  return res.status(200).json(await tareasService.cambiarEstado(req.params.id, 'bloqueada', req.user));
}

export async function cancelar(req, res) {
  return res.status(200).json(await tareasService.cambiarEstado(req.params.id, 'cancelada', req.user));
}

export async function finalizar(req, res) {
  return res.status(200).json(await tareasService.cambiarEstado(req.params.id, 'finalizada', req.user));
}

export async function historial(req, res) {
  return res.status(200).json(await tareasService.historial(req.params.id, req.user));
}

export async function resumen(req, res) {
  return res.status(200).json(await tareasService.resumen(req.user));
}
```

En el Paso 5 ya creaste `auth.controller.js` y `auth.routes.js`; el servicio/controlador/router de proyectos quedó en el Paso 6. Ahora completa solo tareas. El router conecta middleware y controlador; no debe contener consultas Sequelize ni reglas largas.

En `routes/tareas.routes.js`, usa `express.Router()` y agrupa middlewares por operación. Declara `/resumen` antes de `/:id`:

Antes de crear estas rutas, vuelve a `src/middlewares/validate.js` y agrega `validarCrearTarea` y `validarEditarTarea`. Los campos permitidos para crear son `proyectoId`, `titulo`, `descripcion`, `responsableId`, `prioridad`, `estado` y `fechaLimite`; para editar no permitas cambiar proyecto ni estado directamente.

```js
const prioridades = ['baja', 'media', 'alta', 'critica'];
const camposEdicion = ['titulo', 'descripcion', 'responsableId', 'prioridad', 'fechaLimite'];

export function validarCrearTarea(body) {
  for (const campo of ['proyectoId', 'titulo', 'responsableId', 'prioridad', 'fechaLimite']) {
    if (typeof body[campo] !== 'string' || !body[campo].trim()) return `El campo ${campo} es obligatorio`;
  }
  if (!prioridades.includes(body.prioridad)) return 'Prioridad inválida';
  if (body.estado !== undefined && body.estado !== 'pendiente') return 'Una tarea nueva debe comenzar pendiente';
  if (body.descripcion !== undefined && typeof body.descripcion !== 'string') return 'Descripción inválida';
  return null;
}

export function validarEditarTarea(body) {
  const campos = Object.keys(body);
  if (!campos.length) return 'Debes enviar algún campo para editar';
  if (campos.some((campo) => !camposEdicion.includes(campo))) return 'Incluiste un campo que no se puede editar aquí';
  if (body.prioridad !== undefined && !prioridades.includes(body.prioridad)) return 'Prioridad inválida';
  if (body.descripcion !== undefined && typeof body.descripcion !== 'string') return 'Descripción inválida';
  return null;
}
```

El servicio vuelve a validar fechas, longitudes, proyecto, pertenencia y permisos; nunca dependas exclusivamente del middleware.

```js
import { Router } from 'express';
import * as controller from '../controllers/tareas.controller.js';
import { authenticate } from '../middlewares/auth.js';
import { requireRole } from '../middlewares/authorize.js';
import { validateBody, validarCrearTarea, validarEditarTarea } from '../middlewares/validate.js';

const router = Router();
router.get('/resumen', authenticate, requireRole('admin', 'lider'), controller.resumen);
router.get('/', authenticate, controller.listar);
router.post('/', authenticate, requireRole('admin', 'lider'), validateBody(validarCrearTarea), controller.crear);
router.get('/:id/historial', authenticate, controller.historial);
router.get('/:id', authenticate, controller.detalle);
router.put('/:id', authenticate, controller.editar);
router.patch('/:id/iniciar', authenticate, controller.iniciar);
router.patch('/:id/bloquear', authenticate, controller.bloquear);
router.patch('/:id/cancelar', authenticate, requireRole('admin', 'lider'), controller.cancelar);
router.patch('/:id/finalizar', authenticate, requireRole('admin', 'lider'), controller.finalizar);

export default router;
```

Cuando los tres routers existan, vuelve a `app.js` y reemplaza la versión inicial del Paso 4 por esta versión final:

```js
import express from 'express';
import cors from 'cors';
import authRoutes from './routes/auth.routes.js';
import proyectosRoutes from './routes/proyectos.routes.js';
import tareasRoutes from './routes/tareas.routes.js';
import { errorHandler, notFoundHandler } from './middlewares/error-handler.js';

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json());
app.get('/api/health', (req, res) => res.status(200).json({ estado: 'ok' }));

app.use('/api/auth', authRoutes);
app.use('/api/proyectos', proyectosRoutes);
app.use('/api/tareas', tareasRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
```

Los prefijos deben ser `/api/auth`, `/api/proyectos` y `/api/tareas`, porque Axios usa `http://localhost:3000/api` como `baseURL`. No montes estos routers bajo `/app/...`.

Después reemplaza el contenido de `src/server.js` por este patrón:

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

El paquete `sequelize` no exporta tu instancia y `sequelize.async()` no existe. Crea `backend/.env` con `PORT=3000`, `FRONTEND_URL=http://localhost:5173` y un `JWT_SECRET` largo, aleatorio y privado. No subas `.env` al repositorio.

Pon `/resumen` antes de `/:id`, de modo que no se interprete `resumen` como identificador. En las rutas de escritura, combina rol con autorización contextual en el servicio.

### Contratos mínimos

| Método y ruta | Resultado |
|---|---|
| `POST /api/auth/register` | `201`, usuario sin hash |
| `POST /api/auth/login` | `200`, token y usuario público |
| `GET /api/proyectos` | Proyectos visibles para el usuario |
| `GET /api/tareas` | Lista filtrada, paginada y ordenada |
| `GET /api/tareas/:id` | Detalle o `404` |
| `GET /api/tareas/:id/historial` | Eventos de esa tarea |
| `POST /api/tareas` | `201`, tarea creada |
| `PUT /api/tareas/:id` | `200`, tarea actualizada |
| `PATCH /api/tareas/:id/{iniciar,bloquear,cancelar,finalizar}` | `200`, tarea y nuevo estado |
| `GET /api/tareas/resumen` | Resumen solo para admin/líder |

Errores claros y consistentes:

```json
{ "error": "El responsable no pertenece al proyecto" }
```

No respondas `200` con `{ error: ... }`; usa el status HTTP correspondiente.

---

### Paso 9. Agregar filtros, paginación y orden

`GET /api/tareas?proyectoId=proy-01&estado=pendiente&page=1&limit=10&sortBy=fechaLimite&order=asc`

El backend debe combinar filtros y calcular `total`, `page`, `limit` y páginas. Valida `page >= 1`, limita `limit` (por ejemplo máximo 100), y usa una lista blanca para `sortBy` y `order`.

```js
const columnasOrdenables = {
  createdAt: 'createdAt', fechaLimite: 'fechaLimite',
  prioridad: 'prioridad', estado: 'estado', titulo: 'titulo'
};
const campo = columnasOrdenables[sortBy] || 'createdAt';
const direccion = order?.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

const resultado = await tareas.findAndCountAll({
  where: filtros,
  limit,
  offset: (page - 1) * limit,
  order: [[campo, direccion]]
});
```

`filtros` se construye con el objeto `where` de Sequelize y `Op`; nunca formes SQL concatenando texto recibido del usuario. La consulta de tareas y el conteo deben usar los mismos filtros y restricciones de visibilidad. Usa `include` para traer proyecto o responsable relacionados, respetando los alias de las asociaciones.

Respuesta sugerida:

```json
{
  "items": [],
  "pagination": { "page": 1, "limit": 10, "total": 0, "pages": 0 }
}
```

---

### Paso 10. Crear el resumen administrativo

`GET /api/tareas/resumen` devuelve como mínimo:

```json
{
  "porEstado": { "pendiente": 3, "en_progreso": 2, "bloqueada": 1, "finalizada": 4, "cancelada": 1 },
  "vencidas": 2,
  "porResponsable": [{ "responsableId": "usr-02", "nombre": "...", "cantidad": 3 }],
  "criticas": 1
}
```

Una tarea está vencida si `fechaLimite < hoy` y su estado no es `finalizada` ni `cancelada`. Define una zona horaria coherente; almacenar timestamps en UTC y comparar fechas normalizadas evita errores de medianoche.

No marques la tarea como vencida en la base: es un cálculo derivado de fecha y estado, así no se desactualiza con el paso del tiempo.

---

### Paso 11. Probar el backend antes de construir la interfaz

Usa Jest y Supertest. Crea una app exportable sin abrir el puerto para que Supertest la invoque directamente. Prepara una base temporal/limpia por prueba o un mecanismo de fixtures.

Como el backend usa ES Modules, importa Supertest en las pruebas (`import request from 'supertest'`) y ejecuta Jest con el script configurado arriba, que activa el soporte ESM de Node.

Casos mínimos, comprobando status y parte del JSON:

1. Login correcto y contraseña incorrecta.
2. Listado general y listado con combinación de filtros.
3. Paginación y orden válidos; parámetros fuera de rango.
4. Detalle existente e inexistente.
5. Crear tarea válida: `201` e historial de creación.
6. Responsable fuera del proyecto: `400` y mensaje específico.
7. Prioridad y estado inválidos: `400`.
8. Endpoint protegido sin token: `401`.
9. Colaborador en acción administrativa: `403`.
10. Proyecto pausado/finalizado al crear: rechazo.
11. Transición inválida, por ejemplo tarea finalizada a pendiente: `400`.
12. Historial registra actor, operación y valores modificados.
13. Resumen no accesible por colaborador.

Ejemplo de intención de prueba:

```js
it('rechaza un responsable que no integra el proyecto', async () => {
  const res = await request(app)
    .post('/api/tareas')
    .set('Authorization', `Bearer ${tokenLider}`)
    .send({ proyectoId, responsableId: usuarioAjeno, titulo: 'Prueba', /* ... */ });

  expect(res.status).toBe(400);
  expect(res.body.error).toMatch(/responsable/i);
});
```

Las pruebas deben verificar el resultado observable, no llamar directamente a funciones internas para reemplazar una prueba HTTP.

**Punto de control:** antes de empezar React, deberías poder probar login, listado, detalle y creación desde Supertest o una herramienta HTTP, incluyendo respuestas negativas como `401`, `403` y `400`.

---

## Fase 3 — Frontend

### Paso 12. Crear la capa Axios

`src/api/axios.js` centraliza URL, token y errores HTTP:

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

Mantén funciones por recurso (`auth.api.js`, `tareas.api.js`, `proyectos.api.js`), por ejemplo:

```js
export const listarTareas = (params) => api.get('/tareas', { params });
export const obtenerTarea = (id) => api.get(`/tareas/${id}`);
export const crearTarea = (body) => api.post('/tareas', body);
export const editarTarea = (id, body) => api.put(`/tareas/${id}`, body);
export const cancelarTarea = (id) => api.patch(`/tareas/${id}/cancelar`);
```

Los componentes no deben construir URLs ni repetir headers; llaman a estas funciones y muestran estados de carga, error y éxito.

---

### Paso 13. Implementar sesión, rutas y pantallas

### AuthContext

Un contexto conserva `usuario`, `token`, `login()` y `logout()`. Al iniciar sesión guarda el token y el usuario público; al cerrar sesión los elimina y redirige. Para un TP, `localStorage` es simple, aunque una aplicación de producción suele preferir cookies `HttpOnly`, `Secure`, `SameSite` para reducir exposición a XSS.

### Protección de rutas

```jsx
function ProtectedRoute({ children, roles }) {
  const { usuario } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(usuario.rol)) return <Navigate to="/sin-permiso" replace />;
  return children;
}
```

Esto mejora la experiencia, pero el backend vuelve a validar el token y el permiso.

### Rutas React Router

```jsx
<Routes>
  <Route path="/login" element={<LoginPage />} />
  <Route path="/registro" element={<RegistroPage />} />
  <Route path="/tareas" element={<ProtectedRoute><TareasPage /></ProtectedRoute>} />
  <Route path="/tareas/nueva" element={<ProtectedRoute roles={['admin', 'lider']}><TareaFormPage /></ProtectedRoute>} />
  <Route path="/tareas/:id" element={<ProtectedRoute><TareaDetallePage /></ProtectedRoute>} />
  <Route path="/tareas/:id/editar" element={<ProtectedRoute><TareaFormPage /></ProtectedRoute>} />
  <Route path="/admin/resumen" element={<ProtectedRoute roles={['admin', 'lider']}><ResumenPage /></ProtectedRoute>} />
  <Route path="*" element={<NotFoundPage />} />
</Routes>
```

En la página dinámica, `useParams()` obtiene `id`. Al cargar detalle, maneja por separado carga, error `404`, error de red y datos exitosos.

### Componentes recomendados

- `LoginForm`, `RegisterForm`
- `TaskFilters`, `TaskTable`, `PaginationControls`
- `TaskForm` reutilizable para alta/edición
- `TaskDetail`, `TaskHistory`, `TaskActions`
- `AdminSummary`
- `ErrorMessage`, `Loading`, `EmptyState`

Las validaciones visibles pueden comprobar título requerido, fecha válida y selects con opciones existentes. El backend repite todas las validaciones de negocio.

### Manejo visible de errores

Extrae el mensaje de Axios con `error.response?.data?.error`. Presenta texto próximo al formulario o acción. Distingue al menos: credenciales incorrectas, sesión vencida/401, sin permiso/403, recurso inexistente/404 y validación/400. No muestres mensajes crudos de stack o errores SQL.

**Punto de control:** inicia backend y frontend en dos terminales. Comprueba el recorrido completo: registrarse o iniciar sesión → ver tareas → abrir detalle e historial → realizar una acción permitida → ver un error comprensible al intentar una acción no permitida.

---

## Fase 4 — Entrega y preparación del parcial

### Resumen del orden de construcción

Este es el mismo recorrido explicado arriba, resumido para usarlo como mapa:

Después del Paso 1 y antes del Paso 2, prepara las carpetas e instala las dependencias (sección “Preparación previa”). Luego:

1. **Dominio**: entidades, relaciones, roles y reglas.
2. **Sequelize**: conexión, modelos y asociaciones; `sync()` crea las tablas.
3. **Seed**: usuarios, proyectos, integrantes y tareas de ejemplo.
4. **Express**: app, servidor, rutas y errores.
5. **Autenticación**: registro, login, bcrypt y JWT.
6. **Permisos**: rol y propiedad del recurso.
7. **Servicio de tareas**: validaciones, transiciones e historial.
8. **Endpoints**: controladores y rutas REST.
9. **Listado**: filtros, paginación y orden en backend.
10. **Resumen**: vencidas, estados, responsables y críticas.
11. **Pruebas backend**: Jest y Supertest.
12. **Axios y sesión frontend**.
13. **Pantallas**: login, listado, detalle, formulario y resumen.
14. **README, revisión y práctica para el parcial**.

Después de cada etapa, ejecuta las pruebas y verifica manualmente un caso permitido y uno rechazado.

---

### Lista de comprobación para la entrega

- [ ] Persistencia conserva datos al reiniciar.
- [ ] Existen cuatro entidades obligatorias y la relación proyecto-integrantes.
- [ ] Hay al menos cuatro proyectos, cinco usuarios y quince tareas semilla.
- [ ] Registro real asigna rol seguro; login compara hash y entrega JWT.
- [ ] Hash y datos sensibles no aparecen en respuestas ni payload JWT.
- [ ] Crear y reasignar validan proyecto, integrante, estado y prioridad en servicio.
- [ ] Proyecto pausado permite editar existentes según permiso, pero no crear.
- [ ] Proyecto finalizado no permite modificar tareas.
- [ ] Se aplican transiciones coherentes y estados terminales.
- [ ] Filtros, orden y paginación se resuelven en backend.
- [ ] Historial se persiste y se muestra en el detalle.
- [ ] El resumen contiene estados, vencidas, responsables y críticas; solo admin/líder.
- [ ] Hay respuestas `401` y `403` probadas en rutas reales.
- [ ] Frontend tiene login, registro, listado, detalle, formulario, resumen y `*`.
- [ ] Axios está separado de componentes y errores se ven en pantalla.
- [ ] Jest/Supertest cubren los diez casos pedidos y verifican JSON/status.
- [ ] README explica ejecución, credenciales demo, endpoints, rutas, permisos, pruebas y límites.

---

### Qué explicar en el parcial

Practica explicar cada tema señalando archivos reales de tu implementación:

1. **Ruta → controlador → servicio → base**: qué recibe cada capa y qué devuelve.
2. **Por qué las reglas están en el servicio**: también aplican a cualquier cliente HTTP, no solo al formulario.
3. **JWT**: login verifica bcrypt; el token firma `sub` y rol; middleware lo valida; no contiene secretos.
4. **401 vs 403**: 401 significa que no hay autenticación válida; 403 que sí hay identidad pero falta autorización.
5. **Responsable válido**: consulta de pertenencia a `integrantes_proyecto` para el proyecto de la tarea.
6. **Estado**: lista de transiciones explícita; no basta con validar que el string exista.
7. **Historial/transacción**: qué evento se guarda y por qué tarea e historial deben confirmarse juntos.
8. **Paginación/orden**: qué parámetros acepta el backend y cómo se evita inyección con lista blanca/consultas parametrizadas.
9. **Pruebas**: qué status y mensaje espera cada escenario y cómo se prepara el estado inicial.
10. **Decisiones y límites**: por qué SQLite, cómo se guarda el token en el TP y qué se mejoraría para producción.

Una respuesta sólida describe un caso de punta a punta. Por ejemplo: “Al crear una tarea, la ruta exige JWT y rol; el controlador extrae los datos; el servicio verifica proyecto activo, integrante, prioridad y estado; una transacción inserta tarea e historial; la API responde `201`; Axios devuelve la tarea y la interfaz actualiza la lista”.

---

### README que debe acompañar la entrega

Además de esta guía, el README del producto debe incluir:

- requisitos y pasos exactos para instalar y arrancar frontend/backend;
- variables `.env` necesarias, con `.env.example` sin secretos;
- usuario admin/líder y colaborador semilla, con contraseñas de desarrollo;
- endpoints y rutas frontend principales;
- explicación de responsable, prioridades, estados y transiciones;
- JWT, roles, permisos y diferencia entre 401/403;
- comando de pruebas y cobertura de casos;
- decisión sobre persistencia y estructura de carpetas;
- limitaciones conocidas y cualquier variación importante frente al enunciado.

No documentes como “limitación” una regla central que no funciona: prioriza implementar las reglas obligatorias y usa esa sección para decisiones menores y mejoras futuras.

---

## Anexo práctico — Frontend visual mínimo, archivo por archivo

La Fase 3 anterior explica la arquitectura. Este anexo convierte esa parte en una interfaz concreta: inicio de sesión, listado con filtros, detalle e historial, formulario de tarea y resumen administrativo. El frontend espera que el backend exponga los endpoints de la tabla de contratos del Paso 8. Si todavía no implementaste esos endpoints, la interfaz puede compilar, pero las pantallas mostrarán errores de conexión hasta que el backend esté listo.

### A. Preparar las carpetas

Desde la raíz de `frontend`, instala React Router y Axios si aún no están instalados:

```bash
npm install axios react-router-dom
```

Crea esta estructura dentro de `frontend/src`:

```text
src/
├── api/
│   ├── axios.js
│   ├── auth.api.js
│   ├── proyectos.api.js
│   └── tareas.api.js
├── context/AuthContext.jsx
├── pages/
│   ├── LoginPage.jsx
│   ├── RegistroPage.jsx
│   ├── TareasPage.jsx
│   ├── TareaDetallePage.jsx
│   ├── TareaFormPage.jsx
│   ├── ResumenPage.jsx
│   └── NoEncontradoPage.jsx
├── routes/ProtectedRoute.jsx
├── App.jsx
├── App.css
├── index.css
└── main.jsx
```

### B. URL y funciones para hablar con la API

#### `src/api/axios.js`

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

El interceptor añade el token a cada petición. Así no hace falta repetir el encabezado `Authorization` en cada componente.

#### `src/api/auth.api.js`

```js
import { api } from './axios.js';

export async function iniciarSesion(datos) {
  const respuesta = await api.post('/auth/login', datos);
  return respuesta.data;
}

export async function registrarUsuario(datos) {
  const respuesta = await api.post('/auth/register', datos);
  return respuesta.data;
}
```

#### `src/api/tareas.api.js`

```js
import { api } from './axios.js';

export async function listarTareas(params = {}) {
  const respuesta = await api.get('/tareas', { params });
  return respuesta.data;
}

export async function obtenerTarea(id) {
  const respuesta = await api.get(`/tareas/${id}`);
  return respuesta.data;
}

export async function obtenerHistorial(id) {
  const respuesta = await api.get(`/tareas/${id}/historial`);
  return respuesta.data;
}

export async function crearTarea(datos) {
  const respuesta = await api.post('/tareas', datos);
  return respuesta.data;
}

export async function editarTarea(id, datos) {
  const respuesta = await api.put(`/tareas/${id}`, datos);
  return respuesta.data;
}

export async function ejecutarAccion(id, accion) {
  const respuesta = await api.patch(`/tareas/${id}/${accion}`);
  return respuesta.data;
}

export async function obtenerResumen() {
  const respuesta = await api.get('/tareas/resumen');
  return respuesta.data;
}
```

#### `src/api/proyectos.api.js`

```js
import { api } from './axios.js';

export async function listarProyectos() {
  const respuesta = await api.get('/proyectos');
  return respuesta.data;
}
```

### C. Guardar la sesión y proteger pantallas

#### `src/context/AuthContext.jsx`

```jsx
import { createContext, useContext, useState } from 'react';
import { iniciarSesion } from '../api/auth.api.js';

const AuthContext = createContext(null);

function leerUsuarioGuardado() {
  try {
    return JSON.parse(localStorage.getItem('usuario'));
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(leerUsuarioGuardado);

  async function login(email, password) {
    const resultado = await iniciarSesion({ email, password });
    localStorage.setItem('token', resultado.token);
    localStorage.setItem('usuario', JSON.stringify(resultado.usuario));
    setUsuario(resultado.usuario);
  }

  function logout() {
    localStorage.removeItem('token');
    localStorage.removeItem('usuario');
    setUsuario(null);
  }

  return (
    <AuthContext.Provider value={{ usuario, login, logout }}>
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

`login()` espera que el backend responda `{ token, usuario }`, como se define en el Paso 5. El token se guarda para Axios; el usuario se guarda para mostrar el nombre y comprobar el rol en la interfaz.

#### `src/routes/ProtectedRoute.jsx`

```jsx
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function ProtectedRoute({ children, roles }) {
  const { usuario } = useAuth();
  if (!usuario) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(usuario.rol)) {
    return <Navigate to="/sin-permiso" replace />;
  }
  return children;
}
```

Esta protección es para la navegación y la experiencia visual. Los permisos reales siempre deben validarse también en el backend.

### D. Pantallas

#### `src/pages/LoginPage.jsx`

```jsx
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { usuario, login } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  if (usuario) return <Navigate to="/tareas" replace />;

  async function enviar(evento) {
    evento.preventDefault();
    setError('');
    setCargando(true);
    try {
      await login(email, password);
      navigate('/tareas', { replace: true });
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo iniciar sesión. Revisa el backend.');
    } finally {
      setCargando(false);
    }
  }

  return (
    <main className="login-wrap">
      <form className="panel login-card" onSubmit={enviar}>
        <p className="eyebrow">SEGUIMIENTO DE PROYECTOS</p>
        <h1>Bienvenido</h1>
        <p className="muted">Inicia sesión para ver tus tareas.</p>
        {location.state?.mensaje && <p className="message">{location.state.mensaje}</p>}
        <label>Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>Contraseña
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="message error">{error}</p>}
        <button className="button primary full" disabled={cargando}>
          {cargando ? 'Ingresando…' : 'Iniciar sesión'}
        </button>
        <p className="hint">¿No tienes cuenta? <Link to="/registro">Crear cuenta</Link></p>
        <p className="hint">Demo: admin@g.com / admin123</p>
      </form>
    </main>
  );
}
```

#### `src/pages/RegistroPage.jsx`

```jsx
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { registrarUsuario } from '../api/auth.api.js';

export default function RegistroPage() {
  const navegar = useNavigate();
  const [form, setForm] = useState({ nombre: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(false);

  function cambiar(evento) {
    setForm({ ...form, [evento.target.name]: evento.target.value });
  }

  async function enviar(evento) {
    evento.preventDefault();
    setError('');
    setCargando(true);
    try {
      await registrarUsuario(form);
      navegar('/login', { replace: true, state: { mensaje: 'Cuenta creada. Ya puedes iniciar sesión.' } });
    } catch (err) {
      setError(err.response?.data?.error || 'No se pudo crear la cuenta.');
    } finally { setCargando(false); }
  }

  return <main className="login-wrap">
    <form className="panel login-card" onSubmit={enviar}>
      <p className="eyebrow">SEGUIMIENTO DE PROYECTOS</p><h1>Crear cuenta</h1>
      <p className="muted">El registro crea una cuenta de colaborador.</p>
      <label>Nombre<input name="nombre" value={form.nombre} onChange={cambiar} required maxLength="80" /></label>
      <label>Email<input name="email" type="email" value={form.email} onChange={cambiar} required /></label>
      <label>Contraseña<input name="password" type="password" value={form.password} onChange={cambiar} required minLength="8" /></label>
      {error && <p className="message error">{error}</p>}
      <button className="button primary full" disabled={cargando}>{cargando ? 'Creando cuenta…' : 'Registrarme'}</button>
      <p className="hint">¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link></p>
    </form>
  </main>;
}
```

El registro público no envía ni permite seleccionar el rol: el backend debe asignar siempre `colaborador`.

#### `src/pages/TareasPage.jsx`

```jsx
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { listarTareas } from '../api/tareas.api.js';

export default function TareasPage() {
  const [items, setItems] = useState([]);
  const [estado, setEstado] = useState('');
  const [busqueda, setBusqueda] = useState('');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError('');
    listarTareas({ estado: estado || undefined, page: 1, limit: 100 })
      .then((resultado) => {
        if (vigente) setItems(Array.isArray(resultado) ? resultado : resultado.items || []);
      })
      .catch((err) => {
        if (vigente) setError(err.response?.data?.error || 'No se pudieron cargar las tareas.');
      })
      .finally(() => { if (vigente) setCargando(false); });
    return () => { vigente = false; };
  }, [estado]);

  const visibles = items.filter((tarea) =>
    `${tarea.titulo} ${tarea.proyecto?.nombre || ''}`.toLowerCase().includes(busqueda.toLowerCase())
  );

  return (
    <section className="page">
      <div className="page-heading">
        <div><p className="eyebrow">ESPACIO DE TRABAJO</p><h1>Tareas</h1>
          <p className="muted">Consulta el avance y las próximas entregas.</p></div>
        <Link className="button primary" to="/tareas/nueva">＋ Nueva tarea</Link>
      </div>
      <div className="panel filters">
        <input aria-label="Buscar tareas" placeholder="Buscar por tarea o proyecto…"
          value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        <select aria-label="Filtrar por estado" value={estado} onChange={(e) => setEstado(e.target.value)}>
          <option value="">Todos los estados</option>
          <option value="pendiente">Pendiente</option><option value="en_progreso">En progreso</option>
          <option value="bloqueada">Bloqueada</option><option value="finalizada">Finalizada</option>
          <option value="cancelada">Cancelada</option>
        </select>
      </div>
      {cargando && <p className="message">Cargando tareas…</p>}
      {error && <p className="message error">{error}</p>}
      {!cargando && !error && visibles.length === 0 && <div className="panel empty">No hay tareas para mostrar.</div>}
      <div className="task-grid">
        {visibles.map((tarea) => (
          <article className="panel task-card" key={tarea.id}>
            <div className="task-top"><span className={`badge ${tarea.estado}`}>{tarea.estado?.replace('_', ' ')}</span>
              <span className={`priority ${tarea.prioridad}`}>{tarea.prioridad}</span></div>
            <h2>{tarea.titulo}</h2>
            <p className="muted">{tarea.proyecto?.nombre || tarea.proyectoId}</p>
            <p className="task-description">{tarea.descripcion || 'Sin descripción.'}</p>
            <div className="task-bottom"><span>Vence: {tarea.fechaLimite || 'Sin fecha'}</span>
              <Link to={`/tareas/${tarea.id}`}>Ver detalle →</Link></div>
          </article>
        ))}
      </div>
    </section>
  );
}
```

El endpoint de listado debe aceptar los parámetros enviados y devolver un arreglo o el formato `{ items, pagination }` documentado en el Paso 9.

#### `src/pages/TareaDetallePage.jsx`

```jsx
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ejecutarAccion, obtenerHistorial, obtenerTarea } from '../api/tareas.api.js';

export default function TareaDetallePage() {
  const { id } = useParams();
  const [tarea, setTarea] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [error, setError] = useState('');
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError('');
    try {
      const [datos, eventos] = await Promise.all([obtenerTarea(id), obtenerHistorial(id)]);
      setTarea(datos);
      setHistorial(Array.isArray(eventos) ? eventos : eventos.items || []);
    } catch (err) {
      setError(err.response?.status === 404 ? 'No se encontró esta tarea.' :
        err.response?.data?.error || 'No se pudo cargar la tarea.');
    } finally { setCargando(false); }
  }, [id]);

  useEffect(() => { cargar(); }, [cargar]);

  async function actuar(accion) {
    try { await ejecutarAccion(id, accion); await cargar(); }
    catch (err) { setError(err.response?.data?.error || 'No se pudo realizar la acción.'); }
  }

  if (cargando) return <main className="page"><p>Cargando detalle…</p></main>;
  if (error && !tarea) return <main className="page"><p className="message error">{error}</p><Link to="/tareas">Volver</Link></main>;

  return (
    <section className="page">
      <Link className="back-link" to="/tareas">← Volver a tareas</Link>
      {error && <p className="message error">{error}</p>}
      <article className="panel detail-card">
        <div className="task-top"><span className={`badge ${tarea.estado}`}>{tarea.estado?.replace('_', ' ')}</span>
          <span className={`priority ${tarea.prioridad}`}>{tarea.prioridad}</span></div>
        <h1>{tarea.titulo}</h1><p className="muted">Proyecto: {tarea.proyecto?.nombre || tarea.proyectoId}</p>
        <p>{tarea.descripcion || 'Sin descripción.'}</p>
        <dl className="detail-list"><div><dt>Responsable</dt><dd>{tarea.responsable?.nombre || tarea.responsableId}</dd></div>
          <div><dt>Fecha límite</dt><dd>{tarea.fechaLimite}</dd></div></dl>
        <div className="actions">
          {tarea.estado === 'pendiente' && <button className="button primary" onClick={() => actuar('iniciar')}>Iniciar</button>}
          {tarea.estado === 'en_progreso' && <button className="button" onClick={() => actuar('bloquear')}>Bloquear</button>}
          <Link className="button" to={`/tareas/${id}/editar`}>Editar</Link>
        </div>
      </article>
      <section className="panel history"><h2>Historial</h2>
        {historial.length === 0 ? <p className="muted">Todavía no hay eventos.</p> :
          <ul>{historial.map((evento) => <li key={evento.id}>
            <strong>{evento.accion}</strong><span>{evento.usuario?.nombre || evento.usuarioId}</span>
            <time>{new Date(evento.fechaHora).toLocaleString()}</time>
          </li>)}</ul>}
      </section>
    </section>
  );
}
```

El backend debe volver a comprobar permisos y transiciones para `iniciar` y `bloquear`; que aparezca un botón no es una medida de seguridad.

#### `src/pages/TareaFormPage.jsx`

```jsx
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { crearTarea, editarTarea, obtenerTarea } from '../api/tareas.api.js';
import { listarProyectos } from '../api/proyectos.api.js';

const inicial = { proyectoId: '', titulo: '', descripcion: '', responsableId: '', prioridad: 'media', fechaLimite: '' };

export default function TareaFormPage() {
  const { id } = useParams();
  const navegar = useNavigate();
  const [form, setForm] = useState(inicial);
  const [proyectos, setProyectos] = useState([]);
  const [error, setError] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    async function cargar() {
      try {
        const [lista, tarea] = await Promise.all([
          listarProyectos(), id ? obtenerTarea(id) : Promise.resolve(null)
        ]);
        setProyectos(Array.isArray(lista) ? lista : lista.items || []);
        if (tarea) setForm({ ...inicial, ...tarea, proyectoId: tarea.proyectoId || tarea.proyecto?.codigo,
          responsableId: tarea.responsableId || tarea.responsable?.id });
      } catch (err) { setError(err.response?.data?.error || 'No se pudieron cargar los datos del formulario.'); }
    }
    cargar();
  }, [id]);

  function cambiar(evento) {
    setForm({ ...form, [evento.target.name]: evento.target.value });
  }

  async function enviar(evento) {
    evento.preventDefault();
    setError('');
    setGuardando(true);
    try {
      const tarea = id ? await editarTarea(id, form) : await crearTarea(form);
      navegar(`/tareas/${tarea.id}`, { replace: true });
    } catch (err) { setError(err.response?.data?.error || 'No se pudo guardar la tarea.'); }
    finally { setGuardando(false); }
  }

  return <section className="page narrow">
    <Link className="back-link" to="/tareas">← Cancelar</Link>
    <form className="panel form-card" onSubmit={enviar}>
      <p className="eyebrow">GESTIÓN DE TAREAS</p><h1>{id ? 'Editar tarea' : 'Nueva tarea'}</h1>
      <label>Proyecto<select name="proyectoId" value={form.proyectoId} onChange={cambiar} required>
        <option value="">Selecciona un proyecto</option>
        {proyectos.map((p) => <option key={p.codigo || p.id} value={p.codigo || p.id}>{p.nombre}</option>)}
      </select></label>
      <label>Título<input name="titulo" value={form.titulo} onChange={cambiar} required maxLength="120" /></label>
      <label>Descripción<textarea name="descripcion" value={form.descripcion} onChange={cambiar} rows="4" /></label>
      <label>ID del responsable<input name="responsableId" value={form.responsableId} onChange={cambiar} required /></label>
      <label>Prioridad<select name="prioridad" value={form.prioridad} onChange={cambiar}>
        <option value="baja">Baja</option><option value="media">Media</option>
        <option value="alta">Alta</option><option value="critica">Crítica</option>
      </select></label>
      <label>Fecha límite<input type="date" name="fechaLimite" value={form.fechaLimite} onChange={cambiar} required /></label>
      {error && <p className="message error">{error}</p>}
      <button className="button primary" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar tarea'}</button>
    </form>
  </section>;
}
```

Este formulario usa el ID del responsable como campo de texto para mantener el ejemplo pequeño. Como mejora, trae los integrantes del proyecto y los muestra en un `<select>`; de todos modos, el backend debe rechazar responsables que no pertenezcan al proyecto.

#### `src/pages/ResumenPage.jsx`

```jsx
import { useEffect, useState } from 'react';
import { obtenerResumen } from '../api/tareas.api.js';

export default function ResumenPage() {
  const [resumen, setResumen] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    obtenerResumen().then(setResumen)
      .catch((err) => setError(err.response?.data?.error || 'No se pudo cargar el resumen.'));
  }, []);

  if (error) return <section className="page"><p className="message error">{error}</p></section>;
  if (!resumen) return <section className="page"><p>Cargando resumen…</p></section>;
  return <section className="page">
    <p className="eyebrow">ADMINISTRACIÓN</p><h1>Resumen del proyecto</h1>
    <div className="stats-grid">
      {Object.entries(resumen.porEstado || {}).map(([estado, cantidad]) =>
        <article className="panel stat" key={estado}><span>{estado.replace('_', ' ')}</span><strong>{cantidad}</strong></article>)}
      <article className="panel stat warning"><span>Tareas vencidas</span><strong>{resumen.vencidas}</strong></article>
      <article className="panel stat warning"><span>Prioridad crítica</span><strong>{resumen.criticas}</strong></article>
    </div>
    <section className="panel history"><h2>Tareas por responsable</h2>
      {(resumen.porResponsable || []).length === 0 ? <p className="muted">Sin datos.</p> :
        <ul>{resumen.porResponsable.map((r) => <li key={r.responsableId}>
          <strong>{r.nombre}</strong><span>{r.cantidad} tareas</span>
        </li>)}</ul>}
    </section>
  </section>;
}
```

#### `src/pages/NoEncontradoPage.jsx`

```jsx
import { Link } from 'react-router-dom';

export default function NoEncontradoPage() {
  return <main className="page"><div className="panel empty">
    <p className="eyebrow">ERROR 404</p><h1>Página no encontrada</h1>
    <Link className="button primary" to="/tareas">Volver a tareas</Link>
  </div></main>;
}
```

### E. Rutas y navegación

#### `src/App.jsx`

```jsx
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import ProtectedRoute from './routes/ProtectedRoute.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegistroPage from './pages/RegistroPage.jsx';
import TareasPage from './pages/TareasPage.jsx';
import TareaDetallePage from './pages/TareaDetallePage.jsx';
import TareaFormPage from './pages/TareaFormPage.jsx';
import ResumenPage from './pages/ResumenPage.jsx';
import NoEncontradoPage from './pages/NoEncontradoPage.jsx';
import './App.css';

function Navegacion() {
  const { usuario, logout } = useAuth();
  const navegar = useNavigate();
  if (!usuario) return null;
  function salir() { logout(); navegar('/login', { replace: true }); }
  return <header className="topbar"><Link className="brand" to="/tareas"><span className="brand-mark">P</span> Proyectos</Link>
    <nav><Link to="/tareas">Tareas</Link>
      {['admin', 'lider'].includes(usuario.rol) && <Link to="/admin/resumen">Resumen</Link>}
    </nav>
    <div className="user-menu"><span>{usuario.nombre}</span><button className="button small" onClick={salir}>Salir</button></div>
  </header>;
}

export default function App() {
  return <><Navegacion /><Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/registro" element={<RegistroPage />} />
    <Route path="/" element={<Navigate to="/tareas" replace />} />
    <Route path="/tareas" element={<ProtectedRoute><TareasPage /></ProtectedRoute>} />
    <Route path="/tareas/nueva" element={<ProtectedRoute roles={['admin', 'lider']}><TareaFormPage /></ProtectedRoute>} />
    <Route path="/tareas/:id" element={<ProtectedRoute><TareaDetallePage /></ProtectedRoute>} />
    <Route path="/tareas/:id/editar" element={<ProtectedRoute><TareaFormPage /></ProtectedRoute>} />
    <Route path="/admin/resumen" element={<ProtectedRoute roles={['admin', 'lider']}><ResumenPage /></ProtectedRoute>} />
    <Route path="/sin-permiso" element={<main className="page"><h1>Sin permiso</h1><p>No tienes acceso a esta sección.</p></main>} />
    <Route path="*" element={<NoEncontradoPage />} />
  </Routes></>;
}
```

#### `src/main.jsx`

```jsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext.jsx';
import App from './App.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider><App /></AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
```

### F. Estilos para la interfaz

Reemplaza el contenido de `src/index.css` por:

```css
@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@500;600;700;800&display=swap');

:root { font-family: 'DM Sans', sans-serif; color: #17211f; background: #f5f7f5; font-synthesis: none; }
* { box-sizing: border-box; }
body { margin: 0; min-width: 320px; min-height: 100vh; }
button, input, select, textarea { font: inherit; }
button, a { -webkit-tap-highlight-color: transparent; }
a { color: inherit; }
```

Reemplaza el contenido de `src/App.css` por:

```css
:root { --green: #15745d; --green-dark: #105b49; --ink: #17211f; --muted: #6f7d78; --line: #e4eae6; --paper: #fff; }
.topbar { height: 72px; padding: 0 max(24px, calc((100% - 1120px) / 2)); background: #fff; border-bottom: 1px solid var(--line); display:flex; align-items:center; gap:40px; }
.brand { display:flex; align-items:center; gap:10px; text-decoration:none; font:800 18px Manrope,sans-serif; }
.brand-mark { width:32px; height:32px; display:grid; place-items:center; border-radius:10px; color:#fff; background:var(--green); }
.topbar nav { display:flex; gap:24px; flex:1; }
.topbar nav a { text-decoration:none; color:var(--muted); font-weight:600; }
.topbar nav a:hover, .back-link:hover { color:var(--green); }
.user-menu { display:flex; align-items:center; gap:14px; font-size:14px; }
.page { width:min(1120px, calc(100% - 40px)); margin:44px auto 80px; }
.page.narrow { width:min(680px, calc(100% - 40px)); }
.page-heading { display:flex; align-items:flex-end; justify-content:space-between; gap:20px; margin-bottom:28px; }
h1,h2 { font-family:Manrope,sans-serif; letter-spacing:-.04em; }
h1 { margin:4px 0 8px; font-size:clamp(30px,5vw,42px); }
h2 { font-size:20px; }
.eyebrow { margin:0; color:var(--green); font-size:11px; font-weight:700; letter-spacing:.14em; }
.muted { color:var(--muted); }
.panel { background:var(--paper); border:1px solid var(--line); border-radius:16px; box-shadow:0 6px 24px #17211f08; }
.button { display:inline-flex; justify-content:center; align-items:center; min-height:42px; padding:0 16px; border:1px solid var(--line); border-radius:10px; background:#fff; color:var(--ink); text-decoration:none; font-weight:700; cursor:pointer; }
.button:hover { border-color:#a9c8bd; }
.button.primary { border-color:var(--green); background:var(--green); color:#fff; }
.button.primary:hover { background:var(--green-dark); }
.button.small { min-height:34px; padding:0 12px; font-size:13px; }
.button.full { width:100%; }
.filters { display:flex; gap:12px; padding:14px; margin-bottom:20px; }
input,select,textarea { width:100%; min-height:44px; padding:10px 12px; border:1px solid var(--line); border-radius:9px; background:#fff; color:var(--ink); outline:none; }
input:focus,select:focus,textarea:focus { border-color:var(--green); box-shadow:0 0 0 3px #15745d18; }
.filters input { flex:1; }.filters select { max-width:220px; }
.task-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; }
.task-card { padding:20px; min-height:220px; display:flex; flex-direction:column; }
.task-card h2 { margin:16px 0 4px; }.task-card .muted { margin:0; font-size:14px; }
.task-description { color:#43504b; font-size:14px; line-height:1.55; }
.task-top,.task-bottom { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.task-bottom { margin-top:auto; padding-top:16px; border-top:1px solid var(--line); font-size:12px; color:var(--muted); }
.task-bottom a { color:var(--green); text-decoration:none; font-weight:700; }
.badge,.priority { padding:6px 9px; border-radius:20px; font-size:11px; font-weight:700; text-transform:capitalize; }
.badge.pendiente { background:#f0f2f1; color:#59635f; }.badge.en_progreso { background:#e9f2ff; color:#3266a0; }
.badge.bloqueada { background:#fff2dc; color:#996317; }.badge.finalizada { background:#e5f5ee; color:#19704e; }.badge.cancelada { background:#fcebea; color:#a74640; }
.priority { background:#f4f6f5; color:#69746f; }.priority.alta,.priority.critica { color:#a74640; background:#fcebea; }
.message { padding:14px 16px; border-radius:10px; background:#edf4f1; color:var(--green-dark); }
.message.error { background:#fff0ee; color:#9e3f38; }
.empty { padding:40px; text-align:center; color:var(--muted); }
.back-link { display:inline-block; margin-bottom:18px; color:var(--muted); text-decoration:none; font-weight:600; }
.detail-card,.form-card,.history { padding:26px; margin-bottom:20px; }
.detail-card h1 { margin-top:20px; }.detail-list { display:flex; gap:50px; padding:18px 0; border-top:1px solid var(--line); border-bottom:1px solid var(--line); }
.detail-list div { min-width:120px; }.detail-list dt { color:var(--muted); font-size:12px; }.detail-list dd { margin:6px 0 0; font-weight:700; }
.actions { display:flex; gap:10px; margin-top:20px; }.history ul { padding:0; list-style:none; }.history li { display:flex; gap:18px; align-items:center; padding:14px 0; border-top:1px solid var(--line); }.history li span { color:var(--muted); }.history time { margin-left:auto; color:var(--muted); font-size:12px; }
.form-card { display:grid; gap:16px; }.form-card h1 { margin:0; }.form-card label { display:grid; gap:7px; font-size:13px; font-weight:700; }.form-card textarea { resize:vertical; }
.login-wrap { min-height:calc(100vh - 72px); display:grid; place-items:center; padding:24px; background:radial-gradient(circle at 50% 30%,#e0efe8,transparent 55%); }
.login-card { width:min(430px,100%); padding:34px; display:grid; gap:16px; }.login-card h1 { font-size:34px; margin:0; }.login-card label { display:grid; gap:7px; font-size:13px; font-weight:700; }.login-card .muted,.login-card .hint { margin:0; }.hint { color:var(--muted); font-size:12px; text-align:center; }
.stats-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:16px; margin:24px 0; }.stat { padding:22px; display:grid; gap:12px; color:var(--muted); text-transform:capitalize; }.stat strong { color:var(--ink); font:800 32px Manrope,sans-serif; }.stat.warning strong { color:#b25c30; }
@media (max-width:800px) { .task-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }.stats-grid { grid-template-columns:repeat(2,minmax(0,1fr)); }.topbar { gap:18px; padding:0 20px; }.topbar nav { gap:12px; } }
@media (max-width:560px) { .topbar { height:auto; min-height:64px; flex-wrap:wrap; padding:12px 16px; }.topbar nav { order:3; width:100%; }.user-menu { margin-left:auto; }.page { margin-top:28px; }.page-heading { align-items:flex-start; flex-direction:column; }.filters { flex-direction:column; }.filters select { max-width:none; }.task-grid,.stats-grid { grid-template-columns:1fr; }.detail-list { gap:20px; flex-wrap:wrap; }.history li { align-items:flex-start; flex-direction:column; gap:5px; }.history time { margin-left:0; }.login-card { padding:24px; } }
```

### G. Probar el frontend

1. Implementa y arranca primero el backend; confirma que `POST /api/auth/login` y `GET /api/tareas` respondan desde una herramienta HTTP.
2. En una terminal, desde `frontend`, ejecuta `npm run dev`.
3. Abre la URL que informa Vite e inicia sesión con `admin@g.com` y `admin123` si ejecutaste el seed.
4. Comprueba listado, filtro, detalle, historial y resumen. Prueba también un usuario colaborador: el backend debe impedir el resumen aunque alguien intente llamar directamente al endpoint.
5. Si frontend y backend usan otros puertos o dominios, configura `VITE_API_URL` en `frontend/.env` y `FRONTEND_URL` en el backend. Reinicia Vite luego de cambiar variables de entorno.

**Importante:** este anexo completa la parte visual y las llamadas desde React, pero no reemplaza los Pasos 4–11 del backend. Los datos y permisos deben venir de la API; no los simules como si fueran definitivos en el navegador.


