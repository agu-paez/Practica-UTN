import sequelize from "../config/db.js";
import { DataTypes } from "sequelize";

const usuario = sequelize.define('Usuario', {
    id: { type: DataTypes.STRING(120), allowNull: false, primaryKey: true },
    nombre: { type: DataTypes.STRING(20), allowNull: false },
    email: { type: DataTypes.STRING, allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING, allowNull: false },
    rol: {
        type: DataTypes.ENUM("colaborador", "lider", "admin"),
        allowNull: false,
        defaultValue: "colaborador"
    },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: "usuarios", underscored: true });

export default usuario;
