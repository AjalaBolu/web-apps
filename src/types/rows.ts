export interface Notebook {
  id: string
  title: string
}

export interface Topic extends Notebook {
  notebook_id: string
  parent_id: string | null
  position: number
}

export interface Note extends Notebook {
  notebook_id: string
  topic_id: string | null
  position: number
  body_text: string
}
