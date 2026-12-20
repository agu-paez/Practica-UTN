
import { sequelize, usuario, tareas, proyectos } from '../models/index.js';
import bcrypt from 'bcryptjs';


const passwordDemo = 'admin123';
const usuarioDemo =[
  {id:'user-admin',nombre:'juan',email:'admin@g.com',rol:'admin'},
  { id: 'usr-ana', nombre: 'Ana Torres', email: 'ana@demo.local', rol: 'colaborador' },
  { id: 'usr-bruno', nombre: 'Bruno Díaz', email: 'bruno@demo.local', rol: 'colaborador' },
  { id: 'usr-carla', nombre: 'Carla Ruiz', email: 'carla@demo.local', rol: 'colaborador' },
  { id: 'usr-diego', nombre: 'Diego Luna', email: 'diego@demo.local', rol: 'colaborador' }
]

const proyectoDemo = [
  {codigo:'proy-web', nombre:'java',descripcion:'formacion en backend', estado:'activo'},
  { codigo: 'proy-app', nombre: 'App móvil', descripcion: 'Aplicación móvil para estudiantes.', estado: 'activo' },
  { codigo: 'proy-datos', nombre: 'Panel de datos', descripcion: 'Indicadores y reportes académicos.', estado: 'pausado' },
  { codigo: 'proy-aula', nombre: 'Aula virtual', descripcion: 'Mejoras del aula virtual.', estado: 'finalizado' }
]

const tareaDemo=[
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
]

function diasContados(dias) {
  const fechaActual = new Date();
  fechaActual.setUTCDate(fechaActual.getUTCDate() + dias);
  return fechaActual.toISOString().slice(0, 10);
}

async function sembrar() {
  await sequelize.authenticate();
  await sequelize.sync();

  const passwordHash = await bcrypt.hash(passwordDemo, 10);
  const usuariosCreados = [];
  for (const datosUsuario of usuarioDemo) {
    const [registro] = await usuario.findOrCreate({
      where: { id: datosUsuario.id },
      defaults: { ...datosUsuario, passwordHash, activo: true }
    });
    usuariosCreados.push(registro);
  }

  const proyectosCreados = [];
  for (const datos of proyectoDemo) {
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
      await proyecto.setIntegrantes(usuariosCreados.filter((item) => ids.includes(item.id)));
    }
  
  for (const [id, proyectoId, titulo, responsableId, prioridad, estado, dias] of tareaDemo) {
    await tareas.upsert({
      id,
      proyectoId,
      titulo,
      descripcion: `Tarea de ejemplo: ${titulo.toLowerCase()}.`,
      responsableId,
      prioridad,
      estado,
      fechaLimite: diasContados(dias)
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

