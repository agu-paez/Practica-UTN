import { api } from './axios.js';

export const iniciarSesion = (datos) => api.post('/auth/login', datos);
export const registrar = (datos) => api.post('/auth/register', datos);
