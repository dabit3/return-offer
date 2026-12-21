import { copyFileSync, mkdirSync } from 'node:fs'

mkdirSync('dist', { recursive: true })
for (const file of ['index.html', 'score.css', 'finish.jpg']) copyFileSync(file, 'dist/' + file)

for (const name of ['barlow-condensed', 'ibm-plex-mono', 'inter']) {
  const style = name === 'barlow-condensed' ? '800-italic' : '500-normal'
  const font = '@fontsource/' + name
  const file = font + '/files/' + name + '-latin-' + style + '.woff2'
  copyFileSync(new URL(import.meta.resolve(file)), 'dist/' + name + '.woff2')
  copyFileSync(new URL(import.meta.resolve(font + '/LICENSE')), 'dist/' + name + '-LICENSE.txt')
}
