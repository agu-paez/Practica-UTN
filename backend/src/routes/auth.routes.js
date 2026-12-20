import {Router} from "express"
import * as controller from "../controllers/auth.controller.js"
import {validarCuerpo,validarLogin,validarRegistro } from "../middlewares/validate.js"
const router = Router()
router.post('/register',validarCuerpo(validarRegistro),controller.registrar)
router.post('/login',validarCuerpo(validarLogin),controller.iniciarSesion)
export default router