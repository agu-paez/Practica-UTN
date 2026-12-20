import {Sequelize} from "sequelize"
import path, { dirname } from "node:path"
import {fileURLToPath} from "node:url"
const archivo = fileURLToPath(import.meta.url)
const carpeta = path.dirname(archivo)
const sequelize = new Sequelize(
    {
        dialect:"sqlite",
        storage:path.join(carpeta,"../../database.sqlite"),
        logging:false
    }
)
export default sequelize
