// The designs of components.mjs → synthetic Figma payload → FigmaToYaml, one page each.
import { loadContract } from '../../to-yaml/src/load.mjs'
import { componentDesigns } from './components.mjs'
import { syntheticFile } from './synthetic.mjs'
import { converter } from './pipeline.mjs'

export function convertComponents() {
  const contract = loadContract()
  const { designs, missing } = componentDesigns(contract)
  const results = designs.map((d) => {
    if (d.javaOnly) return { ...d, files: [], warnings: [] }
    const file = syntheticFile(contract, [d.screen])
    const canvas = file.document.children[0]
    // the Shell is a top-level instance in Figma, not something inside a screen frame
    if (d.top) canvas.children = canvas.children.map((n) => (n.type === 'FRAME' ? { ...n.children[0], name: n.name } : n))
    try {
      const { files, warnings } = converter().convert(file)
      return { ...d, files, warnings }
    } catch (e) {
      return { ...d, files: [], warnings: [`converter threw: ${e.message}`] }
    }
  })
  return { results, missing }
}
