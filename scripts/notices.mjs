import { readFileSync, writeFileSync } from 'node:fs'
const bundled = [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/dm-sans',
  '@fontsource-variable/plus-jakarta-sans',
]
const contents = bundled
  .map((name) => {
    const dir = 'node_modules/' + name
    const version = JSON.parse(readFileSync(dir + '/package.json', 'utf8')).version
    return [name + ' ' + version, readFileSync(dir + '/LICENSE', 'utf8').trim()].join('\n\n')
  })
  .join('\n\n=======================================\n\n')
const data =
  'Food nutrient and portion data\nU.S. Department of Agriculture, Agricultural Research Service. FoodData Central, SR Legacy, April 2018. Public domain (CC0). https://fdc.nal.usda.gov/\nDaybloom computes recipe estimates from individual ingredients. Portions and aliases may differ from USDA entries.'
writeFileSync('dist/notices.txt', data + '\n\n' + contents + '\n')
