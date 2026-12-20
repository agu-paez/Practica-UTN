import app from "../src/app.js"
import 'dotenv/config'
import { sequelize } from "./models/index.js"
async function iniciar() {
    if(!process.env.JWT_SECRET)throw new Error('CONFIGURA EL .ENV')
    await sequelize.authenticate()
    await sequelize.sync()
    const puerto = process.env.PORTO || 3000
    app.listen(puerto, ()=> console.log(`backend corriendo en el puerto ${puerto}`))
    
}
iniciar().catch((error)=>{console.error('No se pudo iniciar el backend:', error), process.exit(1)})
