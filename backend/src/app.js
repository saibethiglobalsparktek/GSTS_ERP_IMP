import cors from 'cors'
import express from 'express'
import { errorHandler } from './middleware/errorHandler.js'
import { router } from './routes/index.js'

const app = express()

app.use(cors())
app.use(express.json())

app.get('/', (_req, res) => {
  res.json({ name: 'ForgeERP API', database: 'mysql' })
})

app.use('/api', router)
app.use(errorHandler)

export { app }
