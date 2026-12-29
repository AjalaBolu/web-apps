import type { Topic } from '../types/rows'

// Flatten in tree order so the same paths can label buttons and filing choices.
export function topicPaths(topics: Topic[]) {
  const result: { topic: Topic; path: string; ancestors: string[] }[] = []
  function visit(parent: string | null, prefix: string[], ancestors: string[]) {
    for (const topic of topics.filter(t => t.parent_id === parent)) {
      const names = [...prefix, topic.title]
      result.push({ topic, path: names.join(' / '), ancestors })
      visit(topic.id, names, [...ancestors, topic.id])
    }
  }
  visit(null, [], [])
  return result
}
