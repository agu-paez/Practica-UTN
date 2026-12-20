import { Router } from 'express';
import * as controller from '../controllers/proyectos.controller.js';
import { autenticar } from '../middlewares/auth.js';

const router = Router();
router.get('/', autenticar, controller.listar);
export default router;