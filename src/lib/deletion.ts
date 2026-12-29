import type { Note, Topic } from '../types/rows'

export function topicContents(root: Topic, topics: Topic[], notes: Note[]) {
  const ordered = [root]
  const ids = new Set([root.id])
  // Breadth first, then reverse: every deeper level is removed first.
  for (const parent of ordered) {
    for (const child of topics.filter(t => t.parent_id === parent.id && !ids.has(t.id))) {
      ordered.push(child)
      ids.add(child.id)
    }
  }
  return { topics: ordered.reverse(), notes: notes.filter(n => n.topic_id && ids.has(n.topic_id)) }
}

export interface DeleteAction {
  label: string
  remove: () => Promise<void>
}

export async function executeDeletion(actions: DeleteAction[]) {
  for (const [i, action] of actions.entries()) {
    try {
      await action.remove()
    } catch (error) {
      const message = error && typeof error === 'object' && 'message' in error ? error.message : String(error)
      const labels = (items: DeleteAction[]) => items.map(item => item.label).join(', ') || 'none'
      throw new Error('Deletion stopped at ' + action.label + ': ' + message
        + '. Confirmed deleted: ' + labels(actions.slice(0, i))
        + '. Not attempted: ' + labels(actions.slice(i + 1)) + '.')
    }
  }
}

export function countLabel(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's')
}
