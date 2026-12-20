import express from "express"
import cors from "cors"
import {notFounderHandler, errorHandler} from "./middlewares/error-handler.js"
import proyectosRoutes from './routes/proyectos.routes.js'
// import tareasRoutes from './routes/tareas.routes.js' // Descomentar cuando exista esta ruta.
import authRoutes from './routes/auth.routes.js'
const app = express()
app.use(express.json())
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173'
}));
app.use('/api/auth',authRoutes)
// app.use('/app/tareas', tareasRoutes) // Descomentar cuando exista esta ruta.
app.use('/app/proyectos',proyectosRoutes)
app.use(notFounderHandler)
app.use(errorHandler)

export default app
