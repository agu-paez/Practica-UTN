import sequelize from "../config/db.js";
import { DataTypes } from "sequelize";

const tareas = sequelize.define('Tarea', {
    id: { type: DataTypes.STRING, primaryKey: true },
    proyectoId: { type: DataTypes.STRING, allowNull: false },
    titulo: { type: DataTypes.STRING, allowNull: false },
    descripcion: { type: DataTypes.STRING, allowNull: false, defaultValue: '' },
    responsableId: { type: DataTypes.STRING, allowNull: false },
    prioridad: {
        type: DataTypes.ENUM('baja', 'media', 'alta', 'critica'),
        allowNull: false
    },
    estado: {
        type: DataTypes.ENUM('pendiente', 'en_progreso', 'bloqueada', 'finalizada', 'cancelada'),
        allowNull: false
    },
    fechaLimite: { type: DataTypes.DATEONLY, allowNull: false }
}, { tableName: "tareas", underscored: true });

export default tareas;
