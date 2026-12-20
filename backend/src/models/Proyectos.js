import sequelize from "../config/db.js";
import { DataTypes } from "sequelize";

const proyectos = sequelize.define('Proyecto', {
    codigo: { type: DataTypes.STRING, allowNull: false, primaryKey: true },
    nombre: { type: DataTypes.STRING(30), allowNull: false },
    descripcion: { type: DataTypes.STRING(140), defaultValue: '' },
    estado: {
        type: DataTypes.ENUM('activo', 'pausado', 'finalizado'),
        allowNull: false
    }
}, { tableName: "proyectos", underscored: true });

export default proyectos;
