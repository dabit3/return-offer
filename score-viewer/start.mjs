import { createServer } from 'node:http'
import sirv from 'sirv'
import score from './api/score.ts'

const assets = sirv('dist')
const port = Number(process.env.PORT || 3001)
createServer((req, res) => {
  assets(req, res, () => score(req, res))
}).listen(port, '127.0.0.1', () => console.log('Score viewer: http://127.0.0.1:' + port))
