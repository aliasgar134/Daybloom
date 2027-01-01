import { Resvg } from '@resvg/resvg-js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
const flower = readFileSync('public/bloom.svg', 'utf8')
for (const size of [192, 512]) {
  const logo = flower
    .replace('0 0 48 48', '-7 -7 62 62')
    .replace('<g fill', '<rect x="-7" y="-7" width="62" height="62" fill="#fff6db"/><g fill')
  writeFileSync(
    `public/icon-${size}.png`,
    new Resvg(logo, { fitTo: { mode: 'width', value: size } }).render().asPng(),
  )
}
mkdirSync('android/res/drawable-nodpi', { recursive: true })
writeFileSync(
  'android/res/drawable-nodpi/bloom.png',
  new Resvg(flower, { fitTo: { mode: 'width', value: 384 } }).render().asPng(),
)
