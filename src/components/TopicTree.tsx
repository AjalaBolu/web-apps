import type { Topic } from '../types/rows'
import { topicPaths } from '../lib/topicPaths'

export function TopicTree({ topics, selected, choose }: {
  topics: Topic[]; selected: string | null; choose: (id: string | null) => void
}) {
  return <nav aria-label="Topics" className="index">
    <h3>Topic index</h3><div className="tabs">
    <button aria-pressed={selected === null} onClick={() => choose(null)}>unfiled</button>
    {topicPaths(topics).map(({ topic, path, ancestors }) =>
      <button key={topic.id} aria-pressed={selected === topic.id} onClick={() => choose(topic.id)}
        style={{ marginInlineStart: Math.min(ancestors.length, 4) * 12 }} title={path}>{path}</button>)}
  </div></nav>
}
