import { createServer } from 'node:http'
import sirv from 'sirv'
import { fundraises } from './http.ts'

const files = sirv('dist', { etag: true })
const scores = fundraises()
const server = createServer((req, res) => {
  void scores.handle(req, res, () => files(req, res))
})
server.once('close', scores.close)
server.listen(Number(process.env.PORT || 3000), () => console.log('Return Offer is ready.'))
