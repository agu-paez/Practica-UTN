import sequelize from "../config/db.js";
import tareas from "./Trabajos.js";
import proyectos from "./Proyectos.js";
import usuario from "./Usuario.js";
import HistorialTarea from "./historialTarea.js";

proyectos.belongsToMany(usuario, {
    through: "IntegrantesProyecto",
    as: "integrantes",
    foreignKey: "proyectoCodigo",
    otherKey: "usuarioId"
});
usuario.belongsToMany(proyectos, {
    through: "IntegrantesProyecto",
    as: "proyectos",
    foreignKey: "usuarioId",
    otherKey: "proyectoCodigo"
});

proyectos.hasMany(tareas, { foreignKey: "proyectoId", sourceKey: "codigo", as: "tareas" });
tareas.belongsTo(proyectos, { foreignKey: "proyectoId", targetKey: "codigo", as: "proyecto" });
usuario.hasMany(tareas, { foreignKey: "responsableId", as: "tareasAsignadas" });
tareas.belongsTo(usuario, { foreignKey: "responsableId", as: "responsable" });
HistorialTarea.belongsTo(tareas, { foreignKey: "tareaId", as: "tarea" });
tareas.hasMany(HistorialTarea, { foreignKey: "tareaId", as: "historialTareas" });
usuario.hasMany(HistorialTarea, { foreignKey: "usuarioId", as: "acciones" });
HistorialTarea.belongsTo(usuario, { foreignKey: "usuarioId", as: "usuario" });

export { sequelize, usuario, tareas, proyectos, HistorialTarea };
