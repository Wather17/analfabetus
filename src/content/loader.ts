import { ModuleSchema, type LearningModule } from './schema'

const moduleFiles = import.meta.glob<LearningModule>(
  '../../content/modules/*.json',
  {
    eager: true,
    import: 'default',
  },
)

export function loadPublishedModules(): LearningModule[] {
  return Object.entries(moduleFiles)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, module]) => ModuleSchema.parse(module))
    .filter((module) => module.status === 'published')
}
