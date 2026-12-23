import { createServer } from 'node:http'
import sirv from 'sirv'
import score from './api/score.ts'

const assets = sirv('dist')
const port = Number(process.env.PORT || 3001)
const host = process.env.SCORE_VIEWER_HOST || '127.0.0.1'
createServer((req, res) => {
  assets(req, res, () => score(req, res))
}).listen(port, host, () => console.log('Score viewer listening on port ' + port))
