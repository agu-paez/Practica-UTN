import { DataTypes } from 'sequelize';
import sequelize from '../config/db.js';
const HistorialTarea = sequelize.define('HistorialTarea', {
  id: { type: DataTypes.STRING, primaryKey: true, allowNull: false },
  tareaId: { type: DataTypes.STRING, allowNull: false },
  usuarioId: { type: DataTypes.STRING, allowNull: false },
  accion: { type: DataTypes.STRING, allowNull: false },
  fechaHora: { type: DataTypes.DATE, allowNull: false },
  valorAnterior: { type: DataTypes.TEXT, allowNull: true },
  valorNuevo: { type: DataTypes.TEXT, allowNull: true }
}, { tableName: 'historial_tareas', underscored: true, timestamps: false });
export default HistorialTarea
